import { type Flow } from "@mythdao/flow-encoding";
import { inflatedFlowMessage, INFLATED_FLOW_TYPES, type InflatedFlow } from "@mythdao/flow-encoding/inflate";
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
    sendTransaction(tx: {
        to: Address;
        data?: Hex;
        value: bigint;
    }): Promise<Hex>;
    signTypedData(domain: Record<string, unknown>, types: Record<string, unknown>, message: Record<string, unknown>): Promise<Hex>;
    /** personal_sign; receives text or 0x-hex. */
    signMessage?(message: string): Promise<Hex>;
    /** eth_getLogs — required only when the flow has await steps. */
    getLogs?(filter: {
        address: Address;
        topics: (Hex | null)[];
    }): Promise<{
        transactionHash: Hex;
    }[]>;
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
export type ResolvedStep = {
    kind: "send";
    to: Address;
    value: bigint;
    chain?: number;
} | {
    kind: "call";
    to: Address;
    data: Hex;
    value: bigint;
    chain?: number;
} | {
    kind: "await";
    chain?: number;
    emitter: Address;
    topics: (Hex | null)[];
    timeout: number;
} | {
    kind: "sign712";
    domain: Record<string, unknown>;
    types: Record<string, unknown>;
    primaryType?: string;
    message: Record<string, unknown>;
} | {
    kind: "signMessage";
    message: string;
};
export type FlowEvent = {
    type: "executed";
    index: number;
    step: ResolvedStep & {
        kind: "send" | "call";
    };
    txHash: Hex;
} | {
    type: "signed";
    index: number;
    signature: Hex;
} | {
    type: "awaiting";
    index: number;
    chain: number;
    timeout: number;
} | {
    type: "awaited";
    index: number;
    chain: number;
    txHash: Hex;
};
/** Await timeout / mid-flow failure carries the results collected so far. */
export declare class FlowExecutionError extends Error {
    readonly index: number;
    readonly results: Hex[];
    constructor(message: string, index: number, results: Hex[]);
}
/**
 * Substitute a whole flow without executing it — the concrete, reviewable
 * form (this is what the wallet display renders). `prior` carries
 * signatures already collected for `<sig:N>` references (empty when
 * previewing an unsigned flow; unresolved refs then throw, which is the
 * desired "cannot fully resolve before signing" signal).
 */
export declare function resolveFlow(flow: Flow, sub: FlowSubstitution, prior?: Hex[]): ResolvedStep[];
/**
 * Execute a flow in order, yielding an event per step and returning every
 * step's result (tx hash for send/call, signature for sign). `<sig:N>`
 * ordering is guaranteed by validateSigRefs (N < current step) plus
 * in-order execution.
 */
export declare function executeFlow(flow: Flow, sub: FlowSubstitution, hosts: FlowHosts, opts?: ExecuteOptions): AsyncGenerator<FlowEvent, Hex[]>;
/** One per-chain signing envelope: same message, per-chain domain. */
export interface SubEnvelope {
    chainId: number;
    domain: {
        name: string;
        version: string;
        chainId: number;
        verifyingContract: Address;
    };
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
export declare function subEnvelopes(inflated: InflatedFlow, deflators: Record<number, Address> | Address): SubEnvelope[];
