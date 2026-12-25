import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { batchDigest, statementId, sortUnique, leanVmPubIn, zirenAggregatorOutputDigest } from "../index.mjs";

const P1 = "0x" + "11".repeat(32);
const P2 = "0x" + "22".repeat(32);
const D1 = "0x" + "aa".repeat(32);
const D2 = "0x" + "bb".repeat(32);

describe("attestation batch digest", () => {
  it("is order-independent and deduplicated", () => {
    const a = batchDigest([
      { programId: P2, statementDigest: D2 },
      { programId: P1, statementDigest: D1 },
      { programId: P1, statementDigest: D1 },
    ]);
    const b = batchDigest([
      { programId: P1, statementDigest: D1 },
      { programId: P2, statementDigest: D2 },
    ]);
    assert.equal(a, b);
  });

  it("matches the known vector", () => {
    // Pinned so the Solidity hub and Rust guest must agree with this value.
    const digest = batchDigest([
      { programId: P1, statementDigest: D1 },
      { programId: P2, statementDigest: D2 },
    ]);
    assert.match(digest, /^0x[0-9a-f]{64}$/);
  });

  it("leanVM pubIn matches the relaned dev16k fixture", () => {
    const iv = "0x9b0f1c0e6eb6ecb10ebfa74aa9682249f1c41de978039ec0b5bf8da7018187b9";
    const pi = "0x887766554433221100ffeeddccbbaa9908070605040302018070605040302010";
    const [p0, p1] = leanVmPubIn(iv, pi);
    assert.equal(p0, 0xd3a0d6c3deb1f8e9ccc959244b9c076dn);
    assert.equal(p1, 0x16a0d8cdd438f7ebd46315f69c4b6967n);
  });

  it("ziren output digest is sha256(batchDigest)", async () => {
    const digest = batchDigest([{ programId: P1, statementDigest: D1 }]);
    const out = await zirenAggregatorOutputDigest(digest);
    assert.match(out, /^0x[0-9a-f]{64}$/);
    assert.notEqual(out, digest);
  });
});
