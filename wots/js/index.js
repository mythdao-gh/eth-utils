// WOTS+C one-time signatures over Keccak-256, at the leanXMSS parameters.
//
// A port of the leanXMSS reference (relaned third_party/leanvm crates/lean_xmss,
// MIT): `v` hash chains of `2^w - 1` steps and a target-sum code in place of a
// Winternitz checksum. Used here to sign published website artifacts once, at
// build time, so a site build can verify what it downloads against a public key
// embedded in the site.
//
// Parameters (identical to lean_xmss::internals):
//   w = 2 (chain length 2^w = 4, 3 steps), digest n = 16 bytes,
//   DIGITS = 8*n/w = 64, ZERO_DIGITS = 6, V = 58 chains, TARGET_SUM = 106.
// A message digest is a codeword when its 64 2-bit digits have the last 6
// zero and the first 58 sum to TARGET_SUM; the signer grinds a 16-byte
// randomizer until the digest is one.
//
// The tweakable hash is Th(P, A, M) = truncate_16(Keccak256(P | A | M)),
// P a 16-byte public parameter, A a 16-byte address:
//   A = [lo:4 LE | hi:3 LE | t | step<<5 | 0:8]
//   t: PRF=0, CHAIN=1, LEAF=2, MSG=12 (+ 2^23 for the top layer).

import { keccak_256 } from "@noble/hashes/sha3.js";

export const N = 16;
export const PUBLIC_PARAM_LEN = 16;
export const ADDRESS_LEN = 16;

export const W = 2;
export const CHAIN_LEN = 1 << W;
export const DIGITS = (8 * N) / W; // 64
export const ZERO_DIGITS = 6;
export const V = DIGITS - ZERO_DIGITS; // 58
export const TARGET_SUM = 106;

export const SECRET_KEY_LEN = 32;
export const SEED_TAG = new TextEncoder().encode("leanXMSS");

export const TWEAK_PRF = 0;
export const TWEAK_CHAIN = 1;
export const TWEAK_LEAF = 2;
export const TWEAK_NODE = 3;
export const TWEAK_PARAMETER = 5;
export const TWEAK_RANDOMIZER = 7;
export const TWEAK_MSG = 12;

/** Max randomizer trials (2^32), as in the reference. */
export const MAX_RANDOMIZER_TRIALS = 1n << 32n;

// ---------------------------------------------------------------- hashing

function concat(parts) {
  let len = 0;
  for (const p of parts) len += p.length;
  const out = new Uint8Array(len);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function le16(n) {
  const out = new Uint8Array(16);
  let v = BigInt(n);
  for (let i = 0; i < 16; i++) {
    out[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  return out;
}

function le32(n) {
  const out = new Uint8Array(4);
  out[0] = n & 0xff;
  out[1] = (n >>> 8) & 0xff;
  out[2] = (n >>> 16) & 0xff;
  out[3] = (n >>> 24) & 0xff;
  return out;
}

/** The 16-byte address for (type, hi, lo), with an optional chain step. */
export function address(t, hi, lo, step = 0) {
  const out = new Uint8Array(ADDRESS_LEN);
  out.set(le32(lo >>> 0), 0);
  out.set(le32(hi >>> 0).subarray(0, 3), 4);
  out[7] = (t | (step << 5)) & 0xff;
  return out;
}

/** Th(P, A, payload) = truncate_16(Keccak256(P | A | payload)). */
export function th(pp, addr, payload) {
  return keccak_256(concat([pp, addr, payload])).subarray(0, N);
}

/** The 32-byte scheme seed from a 32-byte key seed: H(TAG | seed). */
export function schemeSeed(seed) {
  return keccak_256(concat([SEED_TAG, seed]));
}

/** The public parameter from a scheme seed: Th(0..0, tweak(PARAMETER,0,0), seed). */
export function publicParam(seed) {
  return th(new Uint8Array(PUBLIC_PARAM_LEN), address(TWEAK_PARAMETER, 0, 0), seed);
}

// ---------------------------------------------------------------- WOTS+C

/** Whether a 16-byte digest (read little-endian as u128) is a codeword. */
export function isCodeword(digest) {
  let d = 0n;
  for (let i = N - 1; i >= 0; i--) d = (d << 8n) | BigInt(digest[i]);
  if (d >> BigInt(W * V) !== 0n) return false;
  let sum = 0;
  for (let i = 0; i < V; i++) sum += Number((d >> BigInt(W * i)) & 3n);
  return sum === TARGET_SUM;
}

/** The first V 2-bit digits of a codeword digest, little endian. */
export function codeword(digest) {
  let d = 0n;
  for (let i = N - 1; i >= 0; i--) d = (d << 8n) | BigInt(digest[i]);
  const out = new Uint8Array(V);
  for (let i = 0; i < V; i++) out[i] = Number((d >> BigInt(W * i)) & 3n);
  return out;
}

function layerHi(layer, field) {
  return (field + layer * (1 << 23)) >>> 0;
}

/** The digest key e on layer signs: Th(P, tweak(MSG, e), M | R). */
export function messageDigest(pp, layer, e, randomizer, message) {
  return th(pp, address(TWEAK_MSG, layerHi(layer, 0), e), concat([message, randomizer]));
}

function chainInput(layer, e, i, from, value) {
  return [
    address(TWEAK_CHAIN, layerHi(layer, 0), e, from),
    concat([value, le16(i)]),
  ];
}

/** `steps` steps of chain i from position `start`. */
export function chain(pp, layer, e, i, start, steps, value) {
  if (start + steps >= CHAIN_LEN) throw new Error("chain walk out of range");
  let current = value;
  for (let from = start; from < start + steps; from++) {
    const [tw, payload] = chainInput(layer, e, i, from, current);
    current = th(pp, tw, payload);
  }
  return current;
}

function leafTweak(layer, e) {
  return address(TWEAK_LEAF, layerHi(layer, 0), e);
}

/** The Merkle leaf of a one-time key: Th(P, leafTweak, ends). */
export function wotsLeafHash(pp, layer, e, ends) {
  const payload = new Uint8Array(V * N);
  for (let i = 0; i < V; i++) payload.set(ends[i], i * N);
  return th(pp, leafTweak(layer, e), payload);
}

/** The V chain secrets of key `e` on `layer`: two per hash of the seed. */
export function wotsSecrets(pp, seed, layer, e) {
  const out = [];
  for (let t = 0; t < V / 2; t++) {
    const digest = keccak_256(
      concat([pp, address(TWEAK_PRF, layerHi(layer, t), e), seed]),
    );
    out.push(digest.subarray(0, N));
    out.push(digest.subarray(N, 2 * N));
  }
  return out;
}

/** The leaf a claimed signature recovers, or null if its digest is not a codeword. */
export function wotsLeaf(pp, layer, e, message, randomizer, values) {
  const digest = messageDigest(pp, layer, e, randomizer, message);
  if (!isCodeword(digest)) return null;
  const x = codeword(digest);
  const ends = new Array(V);
  for (let i = 0; i < V; i++) {
    const start = x[i];
    ends[i] = chain(pp, layer, e, i, start, CHAIN_LEN - 1 - start, values[i]);
  }
  return { codeword: x, leaf: wotsLeafHash(pp, layer, e, ends) };
}

/**
 * The randomizer for a message: `base + c` where `base` is
 * H(pp | tweak(RANDOMIZER, e) | seed | message)[..16] as a little-endian u128
 * and `c` is the least value whose message digest is a codeword.
 *
 * Mirrors the reference's `least_trial`: the digest input is
 * `pp | address(MSG, e) | message | randomizer`, and the randomizer is the last
 * 16 bytes, so a trial needs only the final Keccak permutation.
 */
function findRandomizer(pp, seed, layer, e, message) {
  const baseBytes = keccak_256(
    concat([pp, address(TWEAK_RANDOMIZER, layerHi(layer, 0), e), seed, message]),
  ).subarray(0, N);
  let base = 0n;
  for (let i = N - 1; i >= 0; i--) base = (base << 8n) | BigInt(baseBytes[i]);

  const prefix = concat([pp, address(TWEAK_MSG, layerHi(layer, 0), e), message]);
  const zeroR = new Uint8Array(N);
  const input = concat([prefix, zeroR]);
  // The reference requires the randomizer to start in the last block of the
  // message (its 16 zero bytes at input.len() - 16); assert that invariant.
  const at = input.length - N;
  if (at % 136 !== 0 && Math.floor(at / 136) !== Math.floor(input.length / 136)) {
    throw new Error("randomizer is not in the final block");
  }
  const prefixLen = prefix.length; // everything before the 16-byte randomizer

  const buf = new Uint8Array(input.length);
  buf.set(input);
  for (let c = 0n; c < MAX_RANDOMIZER_TRIALS; c++) {
    const r = le16((base + c) & ((1n << 128n) - 1n));
    buf.set(r, prefixLen);
    const digest = keccak_256(buf).subarray(0, N);
    if (isCodeword(digest)) return r;
  }
  throw new Error("no admissible randomizer");
}

/** Sign a 32-byte message with the one-time key `e` on `layer` (default 0). */
export function wotsSign(pp, seed, e, message, layer = 0) {
  const randomizer = findRandomizer(pp, seed, layer, e, message);
  const digest = messageDigest(pp, layer, e, randomizer, message);
  const x = codeword(digest);
  const secrets = wotsSecrets(pp, seed, layer, e);
  const values = new Array(V);
  for (let i = 0; i < V; i++) {
    values[i] = chain(pp, layer, e, i, 0, x[i], secrets[i]);
  }
  return { randomizer, values };
}

/**
 * Verify a WOTS+C signature: recover the leaf from (message, randomizer,
 * chain values) and compare it against the expected leaf for (pp, layer, e).
 */
export function wotsVerify(pp, layer, e, message, signature, expectedLeaf) {
  const leaf = wotsLeaf(pp, layer, e, message, signature.randomizer, signature.values);
  if (!leaf) return false;
  const [a, b] = [leaf.leaf, expectedLeaf];
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

// -------------------------------------------------------------- single key

/**
 * A one-time key: seed -> (public key, signer). The public key is the leaf
 * hash of this key's chain ends (computed once at build) plus the public
 * parameter, so a verifier needs only `{ publicParam, leaf }`.
 */
export function keyPair(seed, e = 0, layer = 0) {
  const s = schemeSeed(seed);
  const pp = publicParam(s);
  const secrets = wotsSecrets(pp, s, layer, e);
  const ends = secrets.map((v, i) => chain(pp, layer, e, i, 0, CHAIN_LEN - 1, v));
  const leaf = wotsLeafHash(pp, layer, e, ends);
  return {
    schemeSeed: s,
    publicParam: pp,
    leaf,
    e,
    layer,
    sign(message) {
      return wotsSign(pp, s, e, message, layer);
    },
  };
}

/** Hex helpers (lowercase, no prefix). */
export function hex(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function unhex(h) {
  if (h.length % 2) throw new Error("odd hex length");
  return Uint8Array.from(h.match(/../g).map((x) => parseInt(x, 16)));
}
