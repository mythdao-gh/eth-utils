// SPDX-License-Identifier: MIT
/**
 * Generic proof-batch attestation helpers (JS mirror of the Solidity hub).
 *
 * The canonical batch digest must agree byte-for-byte between:
 *   - AttestationHub.batchDigestOf (Solidity),
 *   - this module (JS), and
 *   - the aggregator guest (Rust, commits the digest directly).
 *
 * `batchDigest(statements) = keccak256(abi.encode(DOMAIN, sortedUnique(ids)))`
 * where `ids[i] = keccak256(abi.encode(programId, statementDigest))`.
 */
import { AbiCoder, keccak256 } from "ethers";

export const BATCH_DOMAIN = keccak256(new TextEncoder().encode("mythdao.attest.batch.v1"));
const coder = AbiCoder.defaultAbiCoder();

/** statementId for one (programId, statementDigest) pair. */
export function statementId(programId, statementDigest) {
  return keccak256(coder.encode(["bytes32", "bytes32"], [programId, statementDigest]));
}

/** Sort ascending (byte-wise on the 32-byte hex value) and deduplicate. */
export function sortUnique(ids) {
  const sorted = [...ids].sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0));
  const out = [];
  for (const id of sorted) {
    if (out.length === 0 || out[out.length - 1].toLowerCase() !== id.toLowerCase()) out.push(id);
  }
  return out;
}

/** The canonical batch digest over `{programId, statementDigest}[]`. */
export function batchDigest(statements) {
  const ids = sortUnique(statements.map((s) => statementId(s.programId, s.statementDigest)));
  return keccak256(coder.encode(["bytes32", "bytes32[]"], [BATCH_DOMAIN, ids]));
}

/**
 * The leanVM stage-3 pubIn pair from the inner bytecode IV and 32-byte pi:
 * pubIn_i = little-endian u128 halves of keccak256(iv || pi).
 */
export function leanVmPubIn(iv, pi) {
  const h = keccak256(coder.encode(["bytes32", "bytes32"], [iv, pi])).slice(2);
  const lo = BigInt("0x" + h.slice(0, 32).match(/../g).reverse().join(""));
  const hi = BigInt("0x" + h.slice(32, 64).match(/../g).reverse().join(""));
  return [lo, hi];
}

/**
 * The Ziren aggregator's public-values digest for a batch digest:
 * the guest commits the 32 raw bytes (commit_slice), so it is sha256(batchDigest).
 */
export async function zirenAggregatorOutputDigest(batchDigestHex) {
  const bytes = Uint8Array.from(Buffer.from(batchDigestHex.slice(2), "hex"));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return "0x" + [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
}
