// qrly's reference encoder (lib/wallet/encoding.ts @ 57c9ecd), type-stripped
// verbatim for the differential battery. Do not edit semantics here.
import { Interface, TypedDataEncoder, concat, hexlify, randomBytes, toBeHex, zeroPadValue } from "ethers";

const PLACEHOLDER_RE = /^<(me|amount(?::[a-z0-9_-]+)?|sig:\d+|deadline:\d+|nonce:bytes32)>$/;
export function isPlaceholder(v) { return typeof v === "string" && PLACEHOLDER_RE.test(v); }
function isMalformedPlaceholder(v) {
  return typeof v === "string" && /<[^>]*>/.test(v) && !isPlaceholder(v);
}

export function parseEncoding(value, where = "$") {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${where}: expected a tagged node object`);
  const obj = value;
  const tag = Object.keys(obj).find((k) => k.startsWith("$"));
  if (!tag) throw new Error(`${where}: node must have a $-tag`);
  const siblings = { $abi: ["args"], $712: [], $bytes: [], $concat: [], $uint: [] };
  for (const k of Object.keys(obj)) {
    if (k !== tag && !(siblings[tag] ?? []).includes(k)) throw new Error(`${where}: unknown field "${k}" on ${tag} node`);
  }
  switch (tag) {
    case "$abi": {
      if (typeof obj.$abi !== "string" || !/^[a-zA-Z_$][a-zA-Z0-9_$]*\(.*\)$/.test(obj.$abi)) throw new Error(`${where}.$abi: expected solidity signature`);
      const args = obj.args;
      if (!Array.isArray(args)) throw new Error(`${where}.$abi.args: expected array`);
      return { $abi: obj.$abi, args: args.map((a, i) => parseValue(a, `${where}.$abi.args[${i}]`)) };
    }
    case "$712": {
      const td = obj.$712;
      if (!td || typeof td !== "object") throw new Error(`${where}.$712: expected object`);
      const t = td;
      for (const k of ["domain", "types", "primaryType", "message"]) if (!(k in t)) throw new Error(`${where}.$712: missing ${k}`);
      parseMessageValues(t.message, `${where}.$712.message`);
      return { $712: t };
    }
    case "$bytes": {
      const b = obj.$bytes;
      if (typeof b !== "string" || !/^0x(?:[0-9a-fA-F]{2})*$/.test(b)) throw new Error(`${where}.$bytes: expected 0x-hex`);
      if (b.includes("<")) throw new Error(`${where}.$bytes: no placeholders in pre-encoded data`);
      return { $bytes: b };
    }
    case "$concat": {
      if (!Array.isArray(obj.$concat)) throw new Error(`${where}.$concat: expected array`);
      return { $concat: obj.$concat.map((n, i) => parseEncoding(n, `${where}.$concat[${i}]`)) };
    }
    case "$uint": return { $uint: parseValue(obj.$uint, `${where}.$uint`) };
    default: throw new Error(`${where}: unknown node tag "${tag}"`);
  }
}

function parseMessageValues(v, where) {
  if (isMalformedPlaceholder(v)) throw new Error(`${where}: malformed or unknown placeholder ${JSON.stringify(v)}`);
  if (Array.isArray(v)) v.forEach((item, i) => parseMessageValues(item, `${where}[${i}]`));
  else if (v !== null && typeof v === "object") for (const [k, sub] of Object.entries(v)) parseMessageValues(sub, `${where}.${k}`);
}

function parseValue(v, where) {
  if (isMalformedPlaceholder(v)) throw new Error(`${where}: malformed or unknown placeholder ${JSON.stringify(v)}`);
  if (Array.isArray(v)) return v.map((item, i) => parseValue(item, `${where}[${i}]`));
  if (v !== null && typeof v === "object") return parseEncoding(v, where);
  if (typeof v !== "string" && typeof v !== "number" && typeof v !== "boolean") throw new Error(`${where}: unsupported leaf type ${typeof v}`);
  return v;
}

function resolveLeaf(v, ctx, where) {
  if (typeof v !== "string") return v;
  if (!isPlaceholder(v)) return v;
  const inner = v.slice(1, -1);
  if (inner === "me") return ctx.me;
  if (inner.startsWith("amount")) {
    const label = inner.includes(":") ? inner.slice("amount:".length) : "";
    const amount = ctx.amounts[label];
    if (amount === undefined) throw new Error(`${where}: no amount supplied for ${v}`);
    return amount;
  }
  if (inner.startsWith("sig:")) {
    const step = Number(inner.slice(4));
    const sig = ctx.signatures.get(step);
    if (!sig) throw new Error(`${where}: no signature from step ${step} yet`);
    return sig;
  }
  if (inner.startsWith("deadline:")) {
    const secs = Number(inner.slice("deadline:".length));
    const base = ctx.now ?? Math.floor(Date.now() / 1000);
    return (base + secs).toString();
  }
  if (inner === "nonce:bytes32") return hexlify(randomBytes(32));
  throw new Error(`${where}: unknown placeholder ${v}`);
}

function resolveValue(v, ctx, where) {
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return resolveLeaf(v, ctx, where);
  if (Array.isArray(v)) return v.map((item, i) => resolveValue(item, ctx, `${where}[${i}]`));
  return encodeNode(v, ctx, where); // nested node → bytes hex string
}

export function encodeNode(node, ctx, where = "$") {
  if ("$bytes" in node) return node.$bytes;
  if ("$concat" in node) return concat(node.$concat.map((n, i) => encodeNode(n, ctx, `${where}.$concat[${i}]`)));
  if ("$uint" in node) {
    const v = resolveValue(node.$uint, ctx, `${where}.$uint`);
    return zeroPadValue(toBeHex(BigInt(v)), 32);
  }
  if ("$712" in node) {
    const td = node.$712;
    const message = resolveMessage(td.message, ctx, `${where}.$712.message`);
    return TypedDataEncoder.hash(td.domain, td.types, message);
  }
  const method = node.$abi;
  const iface = new Interface([`function ${method}`]);
  const args = node.args.map((a, i) => resolveValue(a, ctx, `${where}.$abi.args[${i}]`));
  return iface.encodeFunctionData(method, args);
}

function resolveMessage(message, ctx, where) {
  const out = {};
  for (const [k, v] of Object.entries(message)) out[k] = resolveValue(v, ctx, `${where}.${k}`);
  return out;
}
