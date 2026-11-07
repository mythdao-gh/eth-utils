"use strict";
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.parsePlaceholder = parsePlaceholder;
exports.isPlaceholder = isPlaceholder;
exports.validateFlowExpr = validateFlowExpr;
exports.validateFlow = validateFlow;
exports.validateSigRefs = validateSigRefs;
const ethers_1 = require("ethers");
const PLACEHOLDER_RE = /^<([a-z]+)(?::([^>]+))?>$/;
/**
 * Parse a placeholder token. Throws on unknown placeholder kinds, malformed
 * parameters, and negative step indexes.
 */
function parsePlaceholder(token) {
    const m = PLACEHOLDER_RE.exec(token);
    if (!m)
        throw new Error(`malformed placeholder: ${token}`);
    const [, kind, param] = m;
    switch (kind) {
        case "me":
            if (param !== undefined)
                throw new Error("<me> takes no parameter");
            return { kind: "me" };
        case "amount":
            return { kind: "amount", label: param };
        case "sig": {
            const step = Number(param);
            if (!Number.isInteger(step) || step < 0)
                throw new Error(`<sig:N> needs a non-negative integer step, got ${param}`);
            return { kind: "sig", step };
        }
        case "deadline": {
            const seconds = Number(param);
            if (!Number.isInteger(seconds) || seconds <= 0)
                throw new Error(`<deadline:S> needs positive seconds, got ${param}`);
            return { kind: "deadline", seconds };
        }
        case "nonce":
            if (param !== "bytes32")
                throw new Error(`<nonce:…> only supports bytes32, got ${param}`);
            return { kind: "nonce", format: "bytes32" };
        case "step": {
            const m = /^(\d+)\.tx$/.exec(param ?? "");
            if (!m)
                throw new Error(`<step:N.tx> needs a non-negative integer step, got ${param}`);
            return { kind: "step", step: Number(m[1]), field: "tx" };
        }
        default:
            throw new Error(`unknown placeholder kind: <${kind}>`);
    }
}
/**
 * 712 message fields may be placeholders, node terminals ($bytes/$concat/
 * $uint), or STRUCTURAL plain objects/arrays (struct-typed fields). Plain
 * containers are walked for malformed/embedded placeholders; strings inside
 * them may be placeholders only as complete tokens.
 */
function validate712Value(v, path) {
    if (typeof v === "string") {
        if (isPlaceholder(v)) {
            parsePlaceholder(v);
            return;
        }
        if (/<[^>]*>/.test(v))
            throw new Error(`${path}: malformed or embedded placeholder`);
        return;
    }
    if (typeof v === "number" || typeof v === "bigint" || typeof v === "boolean" || v === null)
        return;
    if (Array.isArray(v)) {
        v.forEach((item, i) => validate712Value(item, `${path}[${i}]`));
        return;
    }
    if (typeof v === "object") {
        const o = v;
        if ("$bytes" in o || "$concat" in o || "$uint" in o) {
            validateFlowExpr(o, path);
            return;
        }
        if (Object.keys(o).some((k) => k.startsWith("$")))
            throw new Error(`${path}: unknown node shape in 712 message`);
        for (const [k, sub] of Object.entries(o))
            validate712Value(sub, `${path}.${k}`);
        return;
    }
    throw new Error(`${path}: unsupported leaf ${typeof v}`);
}
/** True when the string is EXACTLY one placeholder token. */
function isPlaceholder(s) {
    return PLACEHOLDER_RE.test(s);
}
/**
 * Structural validation (the anti-phishing gate): walk the tree and reject
 *  - placeholders embedded in longer strings ("send to <me> now"),
 *  - placeholders inside $bytes blobs,
 *  - unknown/malformed placeholders,
 *  - unknown node shapes.
 */
function validateFlowExpr(expr, path = "$") {
    if (typeof expr === "string") {
        if (isPlaceholder(expr)) {
            parsePlaceholder(expr); // throws on unknown/malformed
            return;
        }
        if (/<[a-z]+(:[^>]*)?>/.test(expr)) {
            throw new Error(`${path}: placeholder embedded in a longer string is forbidden`);
        }
        return;
    }
    if (typeof expr === "number" || typeof expr === "bigint" || typeof expr === "boolean")
        return;
    if (Array.isArray(expr)) {
        expr.forEach((item, i) => validateFlowExpr(item, `${path}[${i}]`));
        return;
    }
    if (typeof expr !== "object" || expr === null) {
        throw new Error(`${path}: unsupported leaf ${typeof expr}`);
    }
    if ("$bytes" in expr) {
        const v = expr.$bytes;
        if (typeof v !== "string" || !/^0x([0-9a-fA-F]{2})*$/.test(v)) {
            throw new Error(`${path}.$bytes: must be even-length 0x hex`);
        }
        return;
    }
    if ("$concat" in expr) {
        const parts = expr.$concat;
        if (!Array.isArray(parts) || parts.length === 0) {
            throw new Error(`${path}.$concat: needs a non-empty array`);
        }
        parts.forEach((p, i) => validateFlowExpr(p, `${path}.$concat[${i}]`));
        return;
    }
    if ("$uint" in expr) {
        validateFlowExpr(expr.$uint, `${path}.$uint`);
        return;
    }
    if ("$abi" in expr) {
        const node = expr;
        if (typeof node.$abi !== "string" || !/^[a-zA-Z0-9_$]+\(.*\)$/.test(node.$abi)) {
            throw new Error(`${path}.$abi: must be "name(type,…)"`);
        }
        // ethers encodes tuple OBJECTS only when every component is named; pin
        // that at validation so a template never reaches encode time unnamed.
        if (node.$abi.includes("(") && !node.$abi.startsWith("constructor")) {
            const frag = ethers_1.FunctionFragment.from(`function ${node.$abi}`);
            const checkNamed = (pt) => {
                const comps = pt.components ?? [];
                if (pt.baseType === "tuple" && comps.some((c) => !c.name))
                    throw new Error(`${path}.$abi: tuple components must be named (ethers object encoding)`);
                comps.forEach(checkNamed);
            };
            frag.inputs.forEach(checkNamed);
        }
        if (!Array.isArray(node.args))
            throw new Error(`${path}.$abi: args must be an array`);
        node.args.forEach((a, i) => {
            // plain objects are struct-valued tuple components (fields walked for
            // malformed placeholders); $-nodes are nodes
            if (typeof a === "object" && a !== null && !Array.isArray(a) && !Object.keys(a).some((k) => k.startsWith("$"))) {
                validate712Value(a, `${path}.$abi.args[${i}]`);
            }
            else {
                validateFlowExpr(a, `${path}.$abi.args[${i}]`);
            }
        });
        return;
    }
    if ("$712" in expr) {
        const td = expr.$712;
        if (typeof td !== "object" || td === null || typeof td.message !== "object") {
            throw new Error(`${path}.$712: needs { domain, types, message }`);
        }
        for (const [k, v] of Object.entries(td.message)) {
            validate712Value(v, `${path}.$712.message.${k}`);
        }
        return;
    }
    throw new Error(`${path}: unknown node shape (keys: ${Object.keys(expr).join(", ")})`);
}
/** Validate every step's expressions (anti-phishing gate, flow level). */
function validateFlow(flow) {
    if (!Array.isArray(flow) || flow.length === 0) {
        throw new Error("flow must be a non-empty array of steps");
    }
    const checkChain = (chain, p) => {
        if (chain !== undefined && (!Number.isInteger(chain) || chain <= 0))
            throw new Error(`${p}.chain: chainId must be a positive integer`);
    };
    flow.forEach((step, i) => {
        const p = `steps[${i}]`;
        if (typeof step !== "object" || step === null)
            throw new Error(`${p}: not an object`);
        checkChain(step.chain, p);
        switch (step.kind) {
            case "await": {
                if (typeof step.event !== "object" || step.event === null)
                    throw new Error(`${p}.event: required`);
                validateFlowExpr(step.event.emitter, `${p}.event.emitter`);
                if (typeof step.event.topic0 !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(step.event.topic0))
                    throw new Error(`${p}.event.topic0: must be a bytes32 event sighash`);
                for (const [k, v] of Object.entries(step.event.match ?? {})) {
                    if (!/^topic[123]$/.test(k))
                        throw new Error(`${p}.event.match.${k}: only indexed topic1..3 match`);
                    validateFlowExpr(v, `${p}.event.match.${k}`);
                }
                if (step.timeout !== undefined && (!Number.isInteger(step.timeout) || step.timeout <= 0))
                    throw new Error(`${p}.timeout: positive seconds`);
                break;
            }
            case "send":
                validateFlowExpr(step.to, `${p}.to`);
                validateFlowExpr(step.value, `${p}.value`);
                break;
            case "call":
                validateFlowExpr(step.to, `${p}.to`);
                validateFlowExpr(step.data, `${p}.data`);
                if (step.value !== undefined)
                    validateFlowExpr(step.value, `${p}.value`);
                break;
            case "sign":
                validateFlowExpr(step.data, `${p}.data`);
                break;
            default:
                throw new Error(`${p}: unknown step kind ${String(step.kind)}`);
        }
    });
}
/**
 * Signature-reference integrity: every <sig:N> in step i must reference an
 * EARLIER sign step (N < i, flow[N].kind === "sign"). Forward references
 * and cycles are impossible under this rule; a reference to a non-sign
 * step would silently bind a tx hash where a signature is expected.
 */
function validateSigRefs(flow) {
    const check = (expr, i, path) => {
        if (typeof expr === "string") {
            if (isPlaceholder(expr)) {
                const ph = parsePlaceholder(expr);
                if (ph.kind === "sig") {
                    if (ph.step >= i)
                        throw new Error(`${path}: <sig:${ph.step}> must reference an earlier step`);
                    if (flow[ph.step].kind !== "sign")
                        throw new Error(`${path}: <sig:${ph.step}> references a non-sign step`);
                    // cross-chain rule: a signature whose 712 domain binds chain A is
                    // worthless to a step executing on chain B
                    const src = flow[ph.step];
                    const srcDomain = src.kind === "sign" && typeof src.data === "object" && "$712" in src.data
                        ? src.data.$712.domain
                        : undefined;
                    const dstChain = flow[i].chain;
                    if (srcDomain?.chainId !== undefined && dstChain !== undefined && srcDomain.chainId !== dstChain)
                        throw new Error(`${path}: <sig:${ph.step}> signed with chainId ${srcDomain.chainId} but consumed on chain ${dstChain}`);
                }
                if (ph.kind === "step") {
                    if (ph.step >= i)
                        throw new Error(`${path}: <step:${ph.step}.tx> must reference an earlier step`);
                    const kind = flow[ph.step].kind;
                    if (kind !== "send" && kind !== "call")
                        throw new Error(`${path}: <step:${ph.step}.tx> references a step that produces no transaction`);
                }
            }
            return;
        }
        if (typeof expr !== "object" || expr === null)
            return;
        if ("$concat" in expr)
            expr.$concat.forEach((e, j) => check(e, i, `${path}.$concat[${j}]`));
        else if ("$abi" in expr)
            expr.args.forEach((e, j) => check(e, i, `${path}.$abi.args[${j}]`));
        else if ("$712" in expr)
            for (const [k, v] of Object.entries(expr.$712.message))
                check(v, i, `${path}.$712.message.${k}`);
    };
    flow.forEach((step, i) => {
        const p = `steps[${i}]`;
        if (step.kind === "send") {
            check(step.to, i, p);
            check(step.value, i, p);
        }
        else if (step.kind === "call") {
            check(step.to, i, p);
            check(step.data, i, p);
            if (step.value !== undefined)
                check(step.value, i, p);
        }
        else if (step.kind === "await") {
            check(step.event.emitter, i, `${p}.event.emitter`);
            for (const [k, v] of Object.entries(step.event.match ?? {}))
                check(v, i, `${p}.event.match.${k}`);
        }
        else
            check(step.data, i, p);
    });
}
