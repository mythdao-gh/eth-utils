"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.encodeNode = encodeNode;
exports.encodeNodeBytes = encodeNodeBytes;
exports.verifyEncoding = verifyEncoding;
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
const ethers_1 = require("ethers");
const index_js_1 = require("./index.cjs");
function sigAt(ctx, step) {
    const s = ctx.signatures;
    if (!s)
        return undefined;
    return typeof s === "function" ? s(step) : s.get(step);
}
function resolveLeaf(v, ctx, where) {
    if (typeof v !== "string" || !(0, index_js_1.isPlaceholder)(v))
        return v;
    const ph = (0, index_js_1.parsePlaceholder)(v);
    switch (ph.kind) {
        case "me":
            return ctx.me;
        case "amount": {
            const amount = ctx.amounts?.[ph.label ?? ""];
            if (amount === undefined)
                throw new Error(`${where}: no amount supplied for ${v}`);
            return typeof amount === "bigint" ? amount.toString() : amount;
        }
        case "sig": {
            const sig = sigAt(ctx, ph.step);
            if (sig === undefined)
                throw new Error(`${where}: no signature from step ${ph.step} yet`);
            return sig;
        }
        case "deadline": {
            const base = ctx.now ? ctx.now() : BigInt(Math.floor(Date.now() / 1000));
            return (base + BigInt(ph.seconds)).toString();
        }
        case "nonce":
            return (0, ethers_1.hexlify)((0, ethers_1.randomBytes)(32));
        case "step":
            throw new Error(`${where}: <step:N.tx> is runtime-only — not resolvable at encode time`);
    }
}
function resolveValue(v, ctx, where) {
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean")
        return resolveLeaf(v, ctx, where);
    if (Array.isArray(v))
        return v.map((item, i) => resolveValue(item, ctx, `${where}[${i}]`));
    if (v !== null && typeof v === "object") {
        const o = v;
        if (Object.keys(o).some((k) => k.startsWith("$")))
            return encodeNode(o, ctx, where);
        // structural object (712 struct-typed field)
        const out = {};
        for (const [k, sub] of Object.entries(o))
            out[k] = resolveValue(sub, ctx, `${where}.${k}`);
        return out;
    }
    throw new Error(`${where}: unsupported leaf type ${typeof v}`);
}
/**
 * Encode a validated node to its byte form (0x-hex). $bytes → itself,
 * $concat → concatenation, $uint → zero-padded 32-byte word, $712 → the
 * EIP-712 digest (bytes32), $abi → calldata.
 */
function encodeNode(node, ctx, where = "$") {
    if (typeof node !== "object" || node === null || Array.isArray(node))
        throw new Error(`${where}: expected a tagged node object`);
    (0, index_js_1.validateFlowExpr)(node, where);
    const o = node;
    if ("$bytes" in o)
        return o.$bytes;
    if ("$concat" in o)
        return (0, ethers_1.concat)(o.$concat.map((n, i) => encodeNode(n, ctx, `${where}.$concat[${i}]`)));
    if ("$uint" in o) {
        const v = resolveValue(o.$uint, ctx, `${where}.$uint`);
        return (0, ethers_1.zeroPadValue)((0, ethers_1.toBeHex)(BigInt(v)), 32);
    }
    if ("$712" in o) {
        const td = o.$712;
        const message = resolveValue(td.message, ctx, `${where}.$712.message`);
        return ethers_1.TypedDataEncoder.hash(td.domain, td.types, message);
    }
    // $abi
    const method = o.$abi;
    const iface = new ethers_1.Interface([`function ${method}`]);
    const args = o.args.map((a, i) => resolveValue(a, ctx, `${where}.$abi.args[${i}]`));
    return iface.encodeFunctionData(method.slice(0, method.indexOf("(")), args);
}
function encodeNodeBytes(node, ctx) {
    return (0, ethers_1.getBytes)(encodeNode(node, ctx));
}
/**
 * Wallet-side re-verification: re-encode template+substitutions and compare
 * against the to-be-signed/to-be-submitted bytes. Never throws.
 */
function verifyEncoding(node, ctx, expected) {
    try {
        return encodeNode(node, ctx) === expected;
    }
    catch {
        return false;
    }
}
