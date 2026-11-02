/**
 * Flow-encoding format ("GKE1"): a JSON-tagged, recursive encoding for the
 * signatures and transactions a flow needs, with anti-phishing placeholder
 * rules. Co-designed with qrly (docs/plans/0002+); this package is the
 * utils-side home.
 *
 * Node shapes:
 *   { "$abi": "transfer(address,uint256)", "args": [expr, …] }
 *   { "$712": { domain, types, primaryType?, message } }   — message values
 *     may be placeholders or nested $bytes/$concat terminals
 *   { "$bytes": "0x…" }   — terminal; placeholders FORBIDDEN inside
 *   { "$concat": [expr, …] } — bytecode composition (args evaluate to bytes)
 *
 * Placeholders (complete-token only, never embedded in a longer string):
 *   "<me>"             — the connected account's address
 *   "<amount>"         — a viewer-supplied amount (uint256)
 *   "<amount:label>"   — labeled viewer-supplied amount
 *   "<sig:N>"          — the signature produced by step N (0-based)
 *   "<deadline:SECONDS>" — timestamp N seconds after signing (permit legs)
 *   "<nonce:bytes32>"   — a fresh random bytes32 per resolution (sign once,
 *     reference twice via <sig:N> if the same nonce must repeat)
 *   "<step:N.tx>"       — the transaction hash produced by step N
 *
 * A string that looks like a placeholder but is embedded in other text, or
 * appears inside a $bytes blob, is a HARD ERROR — silent substitution into
 * pre-encoded bytes is a phishing vector.
 */
export type FlowExpr = {
    $abi: string;
    args: FlowExpr[];
} | {
    $712: {
        domain: unknown;
        types: unknown;
        primaryType?: string;
        message: Record<string, FlowExpr>;
    };
} | {
    $bytes: string;
} | {
    $concat: FlowExpr[];
} | {
    $uint: FlowExpr;
} | readonly FlowExpr[] | string | number | bigint | boolean;
export type Placeholder = {
    kind: "me";
} | {
    kind: "amount";
    label?: string;
} | {
    kind: "sig";
    step: number;
} | {
    kind: "deadline";
    seconds: number;
} | {
    kind: "nonce";
    format: "bytes32";
} | {
    kind: "step";
    step: number;
    field: "tx";
};
/**
 * Parse a placeholder token. Throws on unknown placeholder kinds, malformed
 * parameters, and negative step indexes.
 */
export declare function parsePlaceholder(token: string): Placeholder;
/** True when the string is EXACTLY one placeholder token. */
export declare function isPlaceholder(s: string): boolean;
/**
 * Structural validation (the anti-phishing gate): walk the tree and reject
 *  - placeholders embedded in longer strings ("send to <me> now"),
 *  - placeholders inside $bytes blobs,
 *  - unknown/malformed placeholders,
 *  - unknown node shapes.
 */
export declare function validateFlowExpr(expr: FlowExpr, path?: string): void;
/**
 * One executable step. `send` transfers native value; `call` invokes a
 * contract; `sign` produces a signature other steps consume via <sig:N>.
 */
/**
 * The await event subscription: emitter contract, topic0 (event sighash),
 * and indexed topic1..3 match values (placeholders allowed, e.g.
 * "<step:1.tx>"). Cross-chain flows block here until the destination
 * chain confirms.
 */
export interface AwaitEvent {
    emitter: FlowExpr;
    topic0: string;
    match?: Record<string, FlowExpr>;
}
export type FlowStep = {
    kind: "send";
    chain?: number;
    to: FlowExpr;
    value: FlowExpr;
} | {
    kind: "call";
    chain?: number;
    to: FlowExpr;
    data: FlowExpr;
    value?: FlowExpr;
} | {
    kind: "sign";
    chain?: number;
    data: FlowExpr;
} | {
    kind: "await";
    chain?: number;
    event: AwaitEvent;
    timeout?: number;
};
export type Flow = FlowStep[];
/** Validate every step's expressions (anti-phishing gate, flow level). */
export declare function validateFlow(flow: Flow): void;
/**
 * Signature-reference integrity: every <sig:N> in step i must reference an
 * EARLIER sign step (N < i, flow[N].kind === "sign"). Forward references
 * and cycles are impossible under this rule; a reference to a non-sign
 * step would silently bind a tx hash where a signature is expected.
 */
export declare function validateSigRefs(flow: Flow): void;
