// Cross-language vectors: every value below was printed by the Rust reference
// (relaned third_party/leanvm crates/lean_xmss, example wots_vectors.rs).
import test from "node:test";
import assert from "node:assert/strict";
import * as w from "../index.js";

const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
const unhex = (h) => Uint8Array.from(h.match(/../g).map((x) => parseInt(x, 16)));

const SEED = unhex("0707070707070707070707070707070707070707070707070707070707070707");
const MESSAGE = unhex("414a535c656e778089929ba4adb6bfc8d1dae3ecf5fe071019222b343d464f58");
const PP = unhex("9d60352e64064cf9650c237274c9390c");
const E = 3;

test("scheme seed and public parameter match the Rust reference", () => {
  const s = w.schemeSeed(SEED);
  assert.equal(hex(s), "3f35a4a86eeaf2a2a05134de3a7022984ba268f02043827e274ea94c2f47cff0");
  assert.equal(hex(w.publicParam(s)), hex(PP));
});

test("message digest matches the reference", () => {
  const d = w.messageDigest(PP, 0, E, unhex("11111111111111111111111111111111"), MESSAGE);
  assert.equal(hex(d), "01ec88ab63339114d8a50b230945f581");
  assert.equal(w.isCodeword(d), false);
});

test("chain steps match the reference", () => {
  const start = unhex("22222222222222222222222222222222");
  assert.equal(hex(w.chain(PP, 0, E, 5, 0, 2, start)), "2950f75ebc9d48d197b701f57b99b88f");
});

test("signing produces the reference randomizer, chain values, codeword and leaf", () => {
  const s = w.schemeSeed(SEED);
  const sig = w.wotsSign(PP, s, E, MESSAGE, 0);
  assert.equal(hex(sig.randomizer), "6ffdd3d7f09216d22433cceee6412fe3");
  assert.equal(hex(sig.values[0]), "e50583533017646b834e788400018f0d");
  assert.equal(hex(sig.values[57]), "a564accc323756a6bb1320d1b3ec359f");
  const recovered = w.wotsLeaf(PP, 0, E, MESSAGE, sig.randomizer, sig.values);
  assert.equal(recovered.codeword[0], 0);
  assert.equal(hex(recovered.leaf), "dfb96fb6c4185975c0eb9d080dea761c");
});

test("keyPair derives the same leaf and signs verifiably", () => {
  const kp = w.keyPair(SEED, E, 0);
  assert.equal(hex(kp.publicParam), hex(PP));
  assert.equal(hex(kp.leaf), "dfb96fb6c4185975c0eb9d080dea761c");
  const sig = kp.sign(MESSAGE);
  assert.equal(w.wotsVerify(PP, 0, E, MESSAGE, sig, kp.leaf), true);
  // A different message does not recover the leaf (usually not even a codeword).
  const other = new Uint8Array(MESSAGE);
  other[0] ^= 1;
  assert.equal(w.wotsVerify(PP, 0, E, other, sig, kp.leaf), false);
  // A different key index does not recover the leaf either.
  assert.equal(w.wotsVerify(PP, 0, E + 1, MESSAGE, sig, kp.leaf), false);
});
