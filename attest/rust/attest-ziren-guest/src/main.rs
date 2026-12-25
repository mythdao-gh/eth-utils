//! Generic proof-batch aggregator (Ziren backend).
//!
//! Public input (committed): one 32-byte `batchDigest`.
//! Private witness: a list of statements `(programId, statementDigest)`, each
//! backed by an inner Ziren proof carried in the deferred-proof stream.
//!
//! For every statement the guest calls `verify_zkm_proof(vk_words, pv_digest)`,
//! which folds `(vk_hash, pv_digest)` into `DEFERRED_PROOFS_DIGEST`; the
//! recursion layer then checks every carried proof against its vkey and
//! committed-value digest (see the executor's `verify_deferred_proof`). The
//! guest then commits `batchDigest = keccak256(abi.encode(DOMAIN, sorted(unique(statementId))))`,
//! byte-identical to `AttestationHub.batchDigestOf`.

#![no_std]
#![no_main]

extern crate alloc;
use alloc::vec::Vec;
use myth_attest::batch_digest;
use zkm_zkvm::io::{commit_slice, read};
use zkm_zkvm::lib::verify::verify_zkm_proof;

zkm_zkvm::entrypoint!(main);

/// Read a length-prefixed byte vector of exactly N bytes.
fn read_fixed<const N: usize>() -> [u8; N] {
    let bytes = read::<Vec<u8>>();
    assert_eq!(bytes.len(), N, "fixed field length");
    let mut out = [0u8; N];
    out.copy_from_slice(&bytes);
    out
}

pub fn main() {
    let count = read::<u64>() as usize;
    let mut pairs: Vec<([u8; 32], [u8; 32])> = Vec::with_capacity(count);
    for _ in 0..count {
        let program_id = read_fixed::<32>();
        let statement_digest = read_fixed::<32>();
        // The deferred-proof syscall: `vk_digest` is 8 little-endian u32 words
        // (the verifying key hash); `pv_digest` is sha256(inner public values).
        let mut vk_words = [0u32; 8];
        for (i, w) in vk_words.iter_mut().enumerate() {
            *w = u32::from_le_bytes([
                program_id[4 * i],
                program_id[4 * i + 1],
                program_id[4 * i + 2],
                program_id[4 * i + 3],
            ]);
        }
        verify_zkm_proof(&vk_words, &statement_digest);
        pairs.push((program_id, statement_digest));
    }

    let digest = batch_digest(&pairs);
    // Commit the raw 32 bytes: Ziren's public-values digest is then sha256(digest).
    commit_slice(&digest);
}
