/**
 * GKE1 flow interpreter: substitutes placeholders and executes the resolved
 * steps through a host (wallet / account / test mock). The anti-phishing
 * validator gates input; resolution re-checks that no placeholder survives
 * substitution.
 */
import { Interface, concat, isHexString, hexlify, randomBytes, toBeHex, zeroPadValue } from "ethers";
import {
  validateFlow,
  validateSigRefs,
  parsePlaceholder,
  isPlaceholder,
  type Flow,
  type FlowExpr,
} from "@mythdao/flow-encoding";
import {
  subEnvelopeChains,
  inflatedFlowMessage,
  INFLATED_FLOW_TYPES,
  type InflatedFlow,
} from "@mythdao/flow-encoding/inflate";
import type { Address, Hex } from "./types.js";

export interface FlowSubstitution {
  /** The executing account — what `<me>` resolves to. */
  me: Address;
  /** Viewer-supplied amounts by label (`<amount:tip>` → amounts.tip). */
  amounts?: Record<string, bigint>;
  /** Clock for `<deadline:SECONDS>`; defaults to wall time. */
  now?: () => bigint;
}

export interface FlowHost {
  sendTransaction(tx: { to: Address; data?: Hex; value: bigint }): Promise<Hex>;
  signTypedData(
    domain: Record<string, unknown>,
    types: Record<string, unknown>,
    message: Record<string, unknown>,
  ): Promise<Hex>;
  /** personal_sign; receives text or 0x-hex. */
  signMessage?(message: string): Promise<Hex>;
  /** eth_getLogs — required only when the flow has await steps. */
  getLogs?(filter: { address: Address; topics: (Hex | null)[] }): Promise<{ transactionHash: Hex }[]>;
}

/** Single host (single-chain flows) or a chainId → host map (multi-chain). */
export type FlowHosts = FlowHost | Record<number, FlowHost>;

export interface ExecuteOptions {
  /** Chain for steps without an explicit chain field (segment start). */
  defaultChain?: number;
  /** Await polling cadence (default 3000). */
  pollIntervalMs?: number;
}

/** A step after substitution — concrete, reviewable, executable. */
export type ResolvedStep =
  | { kind: "send"; to: Address; value: bigint; chain?: number }
  | { kind: "call"; to: Address; data: Hex; value: bigint; chain?: number }
  | { kind: "await"; chain?: number; emitter: Address; topics: (Hex | null)[]; timeout: number }
  | {
      kind: "sign712";
      domain: Record<string, unknown>;
      types: Record<string, unknown>;
      primaryType?: string;
      message: Record<string, unknown>;
    }
  | { kind: "signMessage"; message: string };

export type FlowEvent =
  | { type: "executed"; index: number; step: ResolvedStep & { kind: "send" | "call" }; txHash: Hex }
  | { type: "signed"; index: number; signature: Hex }
  | { type: "awaiting"; index: number; chain: number; timeout: number }
  | { type: "awaited"; index: number; chain: number; txHash: Hex };

/** Await timeout / mid-flow failure carries the results collected so far. */
export class FlowExecutionError extends Error {
  constructor(
    message: string,
    public readonly index: number,
    public readonly results: Hex[],
  ) {
    super(message);
    this.name = "FlowExecutionError";
  }
}

interface EvalCtx {
  sub: FlowSubstitution;
  /** Signature (or other result) already produced by step N. */
  result: (step: number) => Hex | undefined;
}

const PLACEHOLDERISH = /<[a-z]+(:[^>]*)?>/;

/** Hard-fail if any string in a resolved value still looks like a placeholder. */
function assertResolved(value: unknown, path: string): void {
  if (typeof value === "string") {
    if (PLACEHOLDERISH.test(value)) throw new Error(`${path}: placeholder survived substitution`);
    return;
  }
  if (Array.isArray(value)) value.forEach((v, i) => assertResolved(v, `${path}[${i}]`));
  else if (typeof value === "object" && value !== null)
    for (const [k, v] of Object.entries(value)) assertResolved(v, `${path}.${k}`);
}

function evalValue(expr: FlowExpr, ctx: EvalCtx, path: string): unknown {
  if (typeof expr === "string") {
    if (isPlaceholder(expr)) {
      const ph = parsePlaceholder(expr);
      switch (ph.kind) {
        case "me":
          return ctx.sub.me;
        case "amount": {
          const key = ph.label ?? "";
          const v = ctx.sub.amounts?.[key];
          if (v === undefined)
            throw new Error(`${path}: no amount supplied for <amount${ph.label ? `:${ph.label}` : ""}>`);
          return v;
        }
        case "sig": {
          const sig = ctx.result(ph.step);
          if (sig === undefined) throw new Error(`${path}: step ${ph.step} has not produced a signature`);
          return sig;
        }
        case "deadline": {
          const now = ctx.sub.now ? ctx.sub.now() : BigInt(Math.floor(Date.now() / 1000));
          return now + BigInt(ph.seconds);
        }
        case "nonce":
          return hexlify(randomBytes(32));
        case "step": {
          const r = ctx.result(ph.step);
          if (r === undefined) throw new Error(`${path}: step ${ph.step} has not produced a transaction`);
          return r;
        }
      }
    }
    return expr;
  }
  if (typeof expr === "number" || typeof expr === "bigint" || typeof expr === "boolean") return expr;
  if (Array.isArray(expr)) return expr.map((item, i) => evalValue(item, ctx, `${path}[${i}]`));
  if ("$bytes" in expr) return expr.$bytes;
  if ("$concat" in expr) {
    const parts = expr.$concat.map((p, i) => {
      const v = evalValue(p, ctx, `${path}.$concat[${i}]`);
      if (typeof v !== "string" || !isHexString(v))
        throw new Error(`${path}.$concat[${i}]: part did not evaluate to bytes`);
      return v as Hex;
    });
    return concat(parts);
  }
  if ("$uint" in expr) {
    const v = evalValue(expr.$uint, ctx, `${path}.$uint`);
    return zeroPadValue(toBeHex(BigInt(v as string | number | bigint)), 32);
  }
  if ("$abi" in expr) {
    // NOTE: the format validator rejects parentheses inside the signature,
    // so tuple-typed args are not expressible in GKE1 v1.
    const args = expr.args.map((a, i) => evalValue(a, ctx, `${path}.$abi.args[${i}]`));
    const iface = new Interface([`function ${expr.$abi}`]);
    return iface.encodeFunctionData(expr.$abi.slice(0, expr.$abi.indexOf("(")), args as unknown[]);
  }
  if ("$712" in expr) {
    const td = expr.$712;
    const message: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(td.message)) message[k] = evalValue(v, ctx, `${path}.$712.message.${k}`);
    const domain = evalDeep(td.domain, ctx, `${path}.$712.domain`) as Record<string, unknown>;
    return { domain, types: td.types, primaryType: td.primaryType, message };
  }
  throw new Error(`${path}: unknown node shape`);
}

/** Resolve placeholders inside a plain JSON structure (712 domains). */
function evalDeep(value: unknown, ctx: EvalCtx, path: string): unknown {
  if (typeof value === "string" || typeof value === "object") {
    if (typeof value === "string") return evalValue(value, ctx, path);
    if (value === null) return value;
    if (Array.isArray(value)) return value.map((v, i) => evalDeep(v, ctx, `${path}[${i}]`));
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = evalDeep(v, ctx, `${path}.${k}`);
    return out;
  }
  return value;
}

function toBigInt(v: unknown, path: string): bigint {
  if (typeof v === "bigint") return v;
  if (typeof v === "number" && Number.isInteger(v)) return BigInt(v);
  if (typeof v === "string" && /^[0-9]+$/.test(v)) return BigInt(v);
  throw new Error(`${path}: expected an integer, got ${String(v)}`);
}

function resolveStep(step: Flow[number], ctx: EvalCtx, path: string): ResolvedStep {
  switch (step.kind) {
    case "send": {
      const to = evalValue(step.to, ctx, `${path}.to`);
      const value = toBigInt(evalValue(step.value, ctx, `${path}.value`), `${path}.value`);
      if (typeof to !== "string") throw new Error(`${path}.to: expected an address`);
      return { kind: "send", to: to as Address, value, ...(step.chain !== undefined ? { chain: step.chain } : {}) };
    }
    case "call": {
      const to = evalValue(step.to, ctx, `${path}.to`);
      const data = evalValue(step.data, ctx, `${path}.data`);
      const value = step.value !== undefined ? toBigInt(evalValue(step.value, ctx, `${path}.value`), `${path}.value`) : 0n;
      if (typeof to !== "string") throw new Error(`${path}.to: expected an address`);
      if (typeof data !== "string" || !isHexString(data)) throw new Error(`${path}.data: expected 0x-hex`);
      return { kind: "call", to: to as Address, data: data as Hex, value, ...(step.chain !== undefined ? { chain: step.chain } : {}) };
    }
    case "await": {
      const emitter = evalValue(step.event.emitter, ctx, `${path}.event.emitter`);
      if (typeof emitter !== "string") throw new Error(`${path}.event.emitter: expected an address`);
      const topics: (Hex | null)[] = [step.event.topic0 as Hex];
      const match = step.event.match ?? {};
      for (const slot of ["topic1", "topic2", "topic3"]) {
        const v = match[slot];
        if (v === undefined) {
          topics.push(null);
          continue;
        }
        const rv = evalValue(v, ctx, `${path}.event.match.${slot}`);
        if (typeof rv !== "string" || !isHexString(rv))
          throw new Error(`${path}.event.match.${slot}: must resolve to 0x-hex`);
        topics.push(zeroPadValue(rv, 32) as Hex);
      }
      return {
        kind: "await",
        emitter: emitter as Address,
        topics,
        timeout: step.timeout ?? 300,
        ...(step.chain !== undefined ? { chain: step.chain } : {}),
      };
    }
    case "sign": {
      const d = evalValue(step.data, ctx, `${path}.data`);
      if (typeof d === "object" && d !== null && "message" in d) {
        const td = d as { domain: Record<string, unknown>; types: Record<string, unknown>; primaryType?: string; message: Record<string, unknown> };
        return { kind: "sign712", domain: td.domain, types: td.types, primaryType: td.primaryType, message: td.message };
      }
      if (typeof d === "string") return { kind: "signMessage", message: d };
      throw new Error(`${path}.data: sign step needs a $712 node or a message`);
    }
  }
}

/**
 * Substitute a whole flow without executing it — the concrete, reviewable
 * form (this is what the wallet display renders). `prior` carries
 * signatures already collected for `<sig:N>` references (empty when
 * previewing an unsigned flow; unresolved refs then throw, which is the
 * desired "cannot fully resolve before signing" signal).
 */
export function resolveFlow(flow: Flow, sub: FlowSubstitution, prior: Hex[] = []): ResolvedStep[] {
  validateFlow(flow);
  validateSigRefs(flow);
  return flow.map((step, i) => {
    const ctx: EvalCtx = { sub, result: (n) => prior[n] };
    const resolved = resolveStep(step, ctx, `steps[${i}]`);
    assertResolved(resolved, `steps[${i}]`);
    return resolved;
  });
}

/**
 * Execute a flow in order, yielding an event per step and returning every
 * step's result (tx hash for send/call, signature for sign). `<sig:N>`
 * ordering is guaranteed by validateSigRefs (N < current step) plus
 * in-order execution.
 */
export async function* executeFlow(
  flow: Flow,
  sub: FlowSubstitution,
  hosts: FlowHosts,
  opts: ExecuteOptions = {},
): AsyncGenerator<FlowEvent, Hex[]> {
  validateFlow(flow);
  validateSigRefs(flow);
  const isMap = typeof (hosts as FlowHost).sendTransaction !== "function";
  const results: Hex[] = [];
  let currentChain: number | undefined;
  const chainFor = (i: number, explicit: number | undefined): number | undefined => {
    const c = explicit ?? currentChain ?? opts.defaultChain;
    if (c === undefined && isMap)
      throw new FlowExecutionError(`steps[${i}]: no chain (and no defaultChain)`, i, results);
    return c;
  };
  const hostFor = (chain: number | undefined, i: number): FlowHost => {
    if (!isMap) return hosts as FlowHost;
    const h = (hosts as Record<number, FlowHost>)[chain!];
    if (!h) throw new FlowExecutionError(`steps[${i}]: no host for chain ${chain}`, i, results);
    return h;
  };
  for (let i = 0; i < flow.length; i++) {
    const ctx: EvalCtx = { sub, result: (n) => results[n] };
    const resolved = resolveStep(flow[i]!, ctx, `steps[${i}]`);
    assertResolved(resolved, `steps[${i}]`);
    const chain = chainFor(i, resolved.kind === "sign712" || resolved.kind === "signMessage" ? flow[i]!.chain : resolved.chain);
    if (chain !== undefined && resolved.kind !== "sign712" && resolved.kind !== "signMessage") currentChain = chain;
    const host = hostFor(chain, i);
    switch (resolved.kind) {
      case "await": {
        if (!host.getLogs) throw new FlowExecutionError(`steps[${i}]: host for chain ${chain} cannot getLogs`, i, results);
        yield { type: "awaiting", index: i, chain: chain ?? 0, timeout: resolved.timeout };
        const deadline = Date.now() + resolved.timeout * 1000;
        const poll = opts.pollIntervalMs ?? 3000;
        for (;;) {
          const logs = await host.getLogs({ address: resolved.emitter, topics: resolved.topics });
          if (logs.length > 0) {
            const txHash = logs[0]!.transactionHash;
            results.push(txHash);
            yield { type: "awaited", index: i, chain: chain ?? 0, txHash };
            break;
          }
          if (Date.now() > deadline)
            throw new FlowExecutionError(`steps[${i}]: await timed out after ${resolved.timeout}s on chain ${chain}`, i, results);
          await new Promise((r) => setTimeout(r, poll));
        }
        break;
      }
      case "send": {
        const txHash = await host.sendTransaction({ to: resolved.to, value: resolved.value });
        results.push(txHash);
        yield { type: "executed", index: i, step: resolved, txHash };
        break;
      }
      case "call": {
        const txHash = await host.sendTransaction({ to: resolved.to, data: resolved.data, value: resolved.value });
        results.push(txHash);
        yield { type: "executed", index: i, step: resolved, txHash };
        break;
      }
      case "sign712": {
        const signature = await host.signTypedData(resolved.domain, resolved.types, resolved.message);
        results.push(signature);
        yield { type: "signed", index: i, signature };
        break;
      }
      case "signMessage": {
        if (!host.signMessage) throw new Error(`steps[${i}]: host cannot personal_sign`);
        const signature = await host.signMessage(resolved.message);
        results.push(signature);
        yield { type: "signed", index: i, signature };
        break;
      }
    }
  }
  return results;
}

/** One per-chain signing envelope: same message, per-chain domain. */
export interface SubEnvelope {
  chainId: number;
  domain: { name: string; version: string; chainId: number; verifyingContract: Address };
  types: typeof INFLATED_FLOW_TYPES;
  message: ReturnType<typeof inflatedFlowMessage>;
}

/**
 * The per-chain sub-envelopes for an inflated flow (712 domains bind
 * chainId, so each chain's deflator verifies its own signature over the
 * SAME full-document message — reviewed once, bound everywhere).
 * `deflators` maps chain → that chain's FlowDeflator address (a single
 * address covers the common CREATE2-same-address-everywhere deployment).
 */
export function subEnvelopes(
  inflated: InflatedFlow,
  deflators: Record<number, Address> | Address,
): SubEnvelope[] {
  const message = inflatedFlowMessage(inflated);
  return subEnvelopeChains(inflated).map((chainId) => {
    const verifyingContract = typeof deflators === "string" ? deflators : deflators[chainId];
    if (!verifyingContract) throw new Error(`no deflator address for chain ${chainId}`);
    return {
      chainId,
      domain: { name: "GKE1-I InflatedFlow", version: "1", chainId, verifyingContract },
      types: INFLATED_FLOW_TYPES,
      message,
    };
  });
}
