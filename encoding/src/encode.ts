/**
 * GKE1 encoder — the encode side of the format, ported from qrly's
 * reference implementation (lib/wallet/encoding.ts, commit 57c9ecd) and
 * adapted to sit behind this package's validator and placeholder parser
 * (the single source of truth for placeholder semantics).
 *
 * Differences from the qrly reference, by design:
 *  - validation runs first (validateFlowExpr) — malformed trees never encode;
 *  - $712 messages may contain STRUCTURAL plain objects (struct-typed
 *    fields) — the reference's parser accepted them but its resolver threw;
 *  - amounts accept bigint as well as decimal strings.
 *
 * Byte-identity with the reference is pinned by tests/encode.test.mjs
 * (vendored copy, shared battery).
 */
import {
  Interface,
  TypedDataEncoder,
  concat,
  getBytes,
  hexlify,
  randomBytes,
  toBeHex,
  zeroPadValue,
} from "ethers";
import { isPlaceholder, parsePlaceholder, validateFlowExpr, type FlowExpr } from "./index.js";

export interface EncodingContext {
  me: string;
  amounts?: Record<string, string | number | bigint>;
  signatures?: Map<number, string> | ((step: number) => string | undefined);
  now?: () => bigint;
}

type Resolved = string | number | boolean | Resolved[] | { [k: string]: Resolved };

function sigAt(ctx: EncodingContext, step: number): string | undefined {
  const s = ctx.signatures;
  if (!s) return undefined;
  return typeof s === "function" ? s(step) : s.get(step);
}

function resolveLeaf(v: string | number | boolean, ctx: EncodingContext, where: string): string | number | boolean {
  if (typeof v !== "string" || !isPlaceholder(v)) return v;
  const ph = parsePlaceholder(v);
  switch (ph.kind) {
    case "me":
      return ctx.me;
    case "amount": {
      const amount = ctx.amounts?.[ph.label ?? ""];
      if (amount === undefined) throw new Error(`${where}: no amount supplied for ${v}`);
      return typeof amount === "bigint" ? amount.toString() : amount;
    }
    case "sig": {
      const sig = sigAt(ctx, ph.step);
      if (sig === undefined) throw new Error(`${where}: no signature from step ${ph.step} yet`);
      return sig;
    }
    case "deadline": {
      const base = ctx.now ? ctx.now() : BigInt(Math.floor(Date.now() / 1000));
      return (base + BigInt(ph.seconds)).toString();
    }
    case "nonce":
      return hexlify(randomBytes(32));
    case "step":
      throw new Error(`${where}: <step:N.tx> is runtime-only — not resolvable at encode time`);
  }
}

function resolveValue(v: unknown, ctx: EncodingContext, where: string): Resolved {
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean")
    return resolveLeaf(v, ctx, where);
  if (Array.isArray(v)) return v.map((item, i) => resolveValue(item, ctx, `${where}[${i}]`));
  if (v !== null && typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (Object.keys(o).some((k) => k.startsWith("$")))
      return encodeNode(o as FlowExpr & Record<string, unknown>, ctx, where);
    // structural object (712 struct-typed field)
    const out: Record<string, Resolved> = {};
    for (const [k, sub] of Object.entries(o)) out[k] = resolveValue(sub, ctx, `${where}.${k}`);
    return out;
  }
  throw new Error(`${where}: unsupported leaf type ${typeof v}`);
}

/**
 * Encode a validated node to its byte form (0x-hex). $bytes → itself,
 * $concat → concatenation, $uint → zero-padded 32-byte word, $712 → the
 * EIP-712 digest (bytes32), $abi → calldata.
 */
export function encodeNode(node: FlowExpr, ctx: EncodingContext, where = "$"): string {
  if (typeof node !== "object" || node === null || Array.isArray(node))
    throw new Error(`${where}: expected a tagged node object`);
  validateFlowExpr(node, where);
  const o = node as Record<string, unknown>;
  if ("$bytes" in o) return o.$bytes as string;
  if ("$concat" in o)
    return concat((o.$concat as FlowExpr[]).map((n, i) => encodeNode(n, ctx, `${where}.$concat[${i}]`)));
  if ("$uint" in o) {
    const v = resolveValue(o.$uint, ctx, `${where}.$uint`);
    return zeroPadValue(toBeHex(BigInt(v as string | number)), 32);
  }
  if ("$712" in o) {
    const td = o.$712 as {
      domain: Record<string, unknown>;
      types: Record<string, { name: string; type: string }[]>;
      message: Record<string, unknown>;
    };
    const message = resolveValue(td.message, ctx, `${where}.$712.message`);
    return TypedDataEncoder.hash(td.domain, td.types, message as Record<string, unknown>);
  }
  // $abi
  const method = o.$abi as string;
  const iface = new Interface([`function ${method}`]);
  const args = (o.args as unknown[]).map((a, i) => resolveValue(a, ctx, `${where}.$abi.args[${i}]`));
  return iface.encodeFunctionData(method.slice(0, method.indexOf("(")), args as unknown[]);
}

export function encodeNodeBytes(node: FlowExpr, ctx: EncodingContext): Uint8Array {
  return getBytes(encodeNode(node, ctx));
}

/**
 * Wallet-side re-verification: re-encode template+substitutions and compare
 * against the to-be-signed/to-be-submitted bytes. Never throws.
 */
export function verifyEncoding(node: FlowExpr, ctx: EncodingContext, expected: string): boolean {
  try {
    return encodeNode(node, ctx) === expected;
  } catch {
    return false;
  }
}
