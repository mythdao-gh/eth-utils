"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.INFLATED_FLOW_TYPES = void 0;
exports.registryLookup = registryLookup;
exports.canonicalJson = canonicalJson;
exports.inflateFlow = inflateFlow;
exports.inflatedFlowMessage = inflatedFlowMessage;
exports.subEnvelopeChains = subEnvelopeChains;
/**
 * GKE1-I inflation: derive the typed-data-only ("inflated") form of a flow.
 *
 * Every executable step becomes fully typed data — no $bytes, no $concat,
 * no opaquely encoded blobs. $abi nodes become typed Call entries; $bytes
 * nodes are DECODED against the curated interface registry (an undecodable
 * blob fails inflation — a must-review flow cannot contain opaque
 * bytecode). The inflated form is what a user signs when they MUST know
 * exactly what executes; a deflator (Solidity or Steel guest) reconstructs
 * the executable program from it and proves correspondence.
 *
 * The interface registry is curated and in-repo (auditable); unknown
 * selectors are an inflation failure, by design. Scope can be expanded.
 */
const ethers_1 = require("ethers");
const index_js_1 = require("./index.cjs");
/* ------------------------------------------------------------------ */
/* Curated interface registry                                          */
/* ------------------------------------------------------------------ */
const REGISTRY_FRAGMENTS = [
    // ERC-20
    "function transfer(address to, uint256 value)",
    "function transferFrom(address from, address to, uint256 value)",
    "function approve(address spender, uint256 value)",
    // EIP-3009 auth surface (utils/auth)
    "function transferWithAuthorization(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, bytes signature)",
    "function receiveWithAuthorization(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, bytes signature)",
    "function approveWithAuthorization(address owner, address spender, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, bytes signature)",
    "function cancelAuthorization(address authorizer, bytes32 nonce)",
    // batchcalls entrypoints
    "function runBatch(bytes program)",
    "function runBatchWithAuthorization(bytes program, address authorizer, uint256 validAfter, uint256 validBefore, bytes32 nonce, bytes signature)",
];
const registry = new Map();
for (const frag of REGISTRY_FRAGMENTS) {
    const iface = new ethers_1.Interface([frag]);
    const fn = iface.getFunction(frag.slice("function ".length, frag.indexOf("(")));
    registry.set(fn.selector, { iface, name: fn.name });
}
/** Look up a selector in the curated registry. */
function registryLookup(selector) {
    const hit = registry.get(selector.toLowerCase());
    if (!hit)
        return undefined;
    const fn = hit.iface.getFunction(hit.name);
    return { method: fn.format("sighash") };
}
/* ------------------------------------------------------------------ */
/* Canonical identity (same canonicalization as the wallitify display) */
/* ------------------------------------------------------------------ */
function canonicalJson(value) {
    // integers ≤ 2^53-1 render as bare JSON numbers (host-language-independent);
    // larger integers MUST arrive as strings over JSON anyway
    if (typeof value === "bigint")
        return value <= BigInt(Number.MAX_SAFE_INTEGER) ? JSON.stringify(Number(value)) : JSON.stringify(value.toString());
    if (value === null || typeof value !== "object")
        return JSON.stringify(value);
    if (Array.isArray(value))
        return `[${value.map(canonicalJson).join(",")}]`;
    const o = value;
    return `{${Object.keys(o)
        .sort()
        .map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`)
        .join(",")}}`;
}
function flowSourceHash(flow) {
    return (0, ethers_1.keccak256)((0, ethers_1.toUtf8Bytes)(canonicalJson(flow)));
}
/* ------------------------------------------------------------------ */
/* Inflation                                                           */
/* ------------------------------------------------------------------ */
/** Decode a $bytes blob into an inflated call against the registry. */
function inflateBytes(bytes, path) {
    const selector = bytes.slice(0, 10).toLowerCase();
    const hit = registry.get(selector);
    if (!hit) {
        throw new Error(`${path}: opaque bytecode — selector ${selector} is not in the curated registry; cannot inflate (must-review flows forbid opaque calldata)`);
    }
    const fn = hit.iface.getFunction(hit.name);
    const decoded = hit.iface.decodeFunctionData(fn, bytes);
    const args = fn.inputs.map((input, i) => {
        const v = decoded[i];
        return { type: input.format("full"), value: typeof v === "bigint" ? v.toString() : String(v) };
    });
    return { method: fn.format("sighash"), selector, args };
}
/** Inflate one expression that must yield calldata. */
function inflateData(data, path) {
    if (typeof data === "object" && "$bytes" in data)
        return inflateBytes(data.$bytes, path);
    if (typeof data === "object" && "$abi" in data) {
        const iface = new ethers_1.Interface([`function ${data.$abi}`]);
        const fn = iface.getFunction(data.$abi.slice(0, data.$abi.indexOf("(")));
        return {
            method: fn.format("sighash"),
            selector: fn.selector,
            args: fn.inputs.map((input, i) => ({
                type: input.format("full"),
                value: data.args[i] ?? (() => { throw new Error(`${path}: missing arg ${i}`); })(),
            })),
        };
    }
    if (typeof data === "object" && "$concat" in data) {
        throw new Error(`${path}: $concat cannot inflate — compose via $abi args instead`);
    }
    throw new Error(`${path}: call data must be a $abi node or a registry-decodable $bytes blob`);
}
/** Inflate a validated flow to its GKE1-I typed-data-only form. */
function inflateFlow(flow) {
    (0, index_js_1.validateFlow)(flow);
    (0, index_js_1.validateSigRefs)(flow);
    const steps = flow.map((step, i) => {
        const path = `steps[${i}]`;
        if (step.kind === "send")
            return { kind: "send", to: step.to, value: step.value, ...(step.chain !== undefined ? { chainId: step.chain } : {}) };
        if (step.kind === "await") {
            // await steps carry their subscription as strings; deflators skip them
            const args = Object.entries(step.event.match ?? {}).map(([k, v]) => ({
                type: k,
                value: v,
            }));
            return {
                kind: "await",
                emitter: step.event.emitter,
                topic0: step.event.topic0,
                args,
                ...(step.timeout !== undefined ? { timeout: step.timeout } : {}),
                ...(step.chain !== undefined ? { chainId: step.chain } : {}),
            };
        }
        if (step.kind === "sign") {
            if (typeof step.data === "object" && "$712" in step.data) {
                return {
                    kind: "sign",
                    typedData: step.data.$712,
                    ...(step.chain !== undefined ? { chainId: step.chain } : {}),
                };
            }
            throw new Error(`${path}: only $712 sign steps inflate (personal_sign messages are opaque)`);
        }
        const { method, selector, args } = inflateData(step.data, `${path}.data`);
        return {
            kind: "call",
            to: step.to,
            method,
            selector,
            args,
            ...(step.value !== undefined ? { value: step.value } : {}),
            ...(step.chain !== undefined ? { chainId: step.chain } : {}),
        };
    });
    const execSteps = steps.filter((s) => s.kind !== "sign");
    const withChain = execSteps.filter((s) => s.chainId !== undefined);
    if (withChain.length > 0 && withChain.length !== execSteps.length)
        throw new Error("mixed chain scoping: if any executable step declares a chain, every executable step must");
    return { format: "GKE1-I", version: 1, steps, sourceHash: flowSourceHash(flow) };
}
/**
 * The EIP-712 envelope a user signs to authorize an inflated flow:
 * the whole inflated flow as one typed-data document.
 */
exports.INFLATED_FLOW_TYPES = {
    InflatedArg: [
        { name: "abiType", type: "string" },
        { name: "value", type: "string" },
    ],
    InflatedStep: [
        { name: "kind", type: "string" },
        { name: "to", type: "string" },
        { name: "method", type: "string" },
        { name: "value", type: "string" },
        { name: "chainId", type: "uint256" },
        { name: "args", type: "InflatedArg[]" },
    ],
    InflatedFlow: [
        { name: "sourceHash", type: "bytes32" },
        { name: "steps", type: "InflatedStep[]" },
    ],
};
/**
 * The signable EIP-712 message for an inflated flow. Every value is a
 * string (placeholders stay as their token text; the deflator resolves
 * them at execution time against the declared bindings — see
 * resolveBindings). `sign` steps are summarized as their typed-data hash
 * so the signed document commits to them without nesting full 712 trees.
 */
function inflatedFlowMessage(inflated) {
    const str = (v) => {
        if (v === undefined)
            return "";
        if (typeof v === "string" || typeof v === "number" || typeof v === "boolean")
            return String(v);
        if (typeof v === "bigint")
            return v.toString();
        if ("$bytes" in v)
            return v.$bytes;
        return canonicalJson(v);
    };
    return {
        sourceHash: inflated.sourceHash,
        steps: inflated.steps.map((s) => {
            const chainId = s.chainId ?? 0;
            if (s.kind === "call") {
                return {
                    kind: "call",
                    to: str(s.to),
                    method: s.method,
                    value: s.value !== undefined ? str(s.value) : "0",
                    chainId,
                    args: s.args.map((a) => ({ abiType: a.type, value: str(a.value) })),
                };
            }
            if (s.kind === "send")
                return { kind: "send", to: str(s.to), method: "", value: str(s.value), chainId, args: [] };
            if (s.kind === "await") {
                return {
                    kind: "await",
                    to: str(s.emitter),
                    method: s.topic0,
                    value: s.timeout !== undefined ? String(s.timeout) : "",
                    chainId,
                    args: s.args.map((a) => ({ abiType: a.type, value: str(a.value) })),
                };
            }
            // sign steps commit as the canonical hash of their typed-data tree
            return { kind: "sign", to: "", method: "", value: (0, ethers_1.keccak256)((0, ethers_1.toUtf8Bytes)(canonicalJson(s.typedData))), chainId, args: [] };
        }),
    };
}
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
function subEnvelopeChains(inflated) {
    const chains = new Set();
    for (const s of inflated.steps) {
        const c = s.chainId;
        if (c !== undefined && c !== 0)
            chains.add(c);
    }
    return [...chains].sort((a, b) => a - b);
}
