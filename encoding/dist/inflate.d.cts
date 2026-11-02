import { type Flow, type FlowExpr } from "./index.cjs";
/** A typed argument: the declared ABI type plus the (possibly placeholder) value. */
export interface InflatedArg {
    type: string;
    value: FlowExpr;
}
/** An inflated contract call: target, method, and fully typed args. */
export interface InflatedCall {
    kind: "call";
    to: FlowExpr;
    /** Canonical method signature, e.g. "transfer(address,uint256)". */
    method: string;
    /** Function selector (re-derived by the deflator — never trusted blindly). */
    selector: string;
    args: InflatedArg[];
    value?: FlowExpr;
}
export interface InflatedSend {
    kind: "send";
    to: FlowExpr;
    value: FlowExpr;
}
export interface InflatedSign {
    kind: "sign";
    typedData: {
        domain: unknown;
        types: unknown;
        primaryType?: string;
        message: Record<string, FlowExpr>;
    };
}
/** An inflated cross-chain wait: the subscription, as typed strings. */
export interface InflatedAwait {
    kind: "await";
    emitter: FlowExpr;
    topic0: string;
    /** topic1..3 match entries. */
    args: InflatedArg[];
    timeout?: number | undefined;
}
export type InflatedStep = (InflatedCall | InflatedSend | InflatedSign | InflatedAwait) & {
    /** Chain this step executes on (absent = flow default chain). */
    chainId?: number;
};
/** GKE1-I: one typed-data-document-shaped flow; signable as EIP-712. */
export interface InflatedFlow {
    format: "GKE1-I";
    version: 1;
    steps: InflatedStep[];
    /** keccak256 of the canonical JSON of the SOURCE flow (binding). */
    sourceHash: string;
}
/** Look up a selector in the curated registry. */
export declare function registryLookup(selector: string): {
    method: string;
} | undefined;
export declare function canonicalJson(value: unknown): string;
/** Inflate a validated flow to its GKE1-I typed-data-only form. */
export declare function inflateFlow(flow: Flow): InflatedFlow;
/**
 * The EIP-712 envelope a user signs to authorize an inflated flow:
 * the whole inflated flow as one typed-data document.
 */
export declare const INFLATED_FLOW_TYPES: Record<string, {
    name: string;
    type: string;
}[]>;
/**
 * The signable EIP-712 message for an inflated flow. Every value is a
 * string (placeholders stay as their token text; the deflator resolves
 * them at execution time against the declared bindings — see
 * resolveBindings). `sign` steps are summarized as their typed-data hash
 * so the signed document commits to them without nesting full 712 trees.
 */
export declare function inflatedFlowMessage(inflated: InflatedFlow): {
    sourceHash: string;
    steps: {
        kind: string;
        to: string;
        method: string;
        value: string;
        chainId: number;
        args: {
            abiType: string;
            value: string;
        }[];
    }[];
};
/**
 * Per-chain sub-envelopes: the chains an inflated flow touches, for
 * per-chain signing (712 domains bind chainId, so each chain's deflator
 * verifies its own signature over the SAME message — the full step list,
 * each step chainId-tagged, all committed to the global sourceHash). The
 * deflator on chain X executes only steps with chainId == X.
 *
 * Mixing rule (enforced by inflateFlow): if ANY executable step declares
 * a chain, every executable step must — chainless steps (chainId 0) are
 * only safe in single-chain envelopes, where 0 means "this chain".
 */
export declare function subEnvelopeChains(inflated: InflatedFlow): number[];
