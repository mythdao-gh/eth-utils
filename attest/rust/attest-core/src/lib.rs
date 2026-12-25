//! Generic proof-batch attestation core: statement ids and the canonical
//! `batchDigest`, byte-for-byte equal to `AttestationHub.batchDigestOf` in
//! Solidity and `batchDigest()` in the JS helper.
//!
//! No messaging logic here: a statement is any `(programId, statementDigest)`
//! pair some inner proof attests to.
#![no_std]
extern crate alloc;

use sha3::{Digest, Keccak256};

/// Domain tag for the canonical batch digest (`keccak256("mythdao.attest.batch.v1")`).
pub const BATCH_DOMAIN: [u8; 32] = [
    0x2c, 0x89, 0x53, 0xb3, 0xe9, 0x04, 0xe9, 0x81, 0x30, 0xa6, 0x47, 0xab, 0x6c, 0x2b, 0x2a, 0x03,
    0x2d, 0x08, 0x7f, 0xcc, 0xca, 0xb1, 0xb2, 0x7b, 0x52, 0x4f, 0xcb, 0xbf, 0x9f, 0x8f, 0x87, 0x1f,
];

pub fn keccak256(data: &[u8]) -> [u8; 32] {
    let mut h = Keccak256::new();
    h.update(data);
    h.finalize().into()
}

/// `keccak256(abi.encode(programId, statementDigest))` — the abi encoding of two
/// fixed `bytes32` is their concatenation.
pub fn statement_id(program_id: &[u8; 32], statement_digest: &[u8; 32]) -> [u8; 32] {
    let mut buf = [0u8; 64];
    buf[..32].copy_from_slice(program_id);
    buf[32..].copy_from_slice(statement_digest);
    keccak256(&buf)
}

/// The 8 KoalaBear words of a Ziren verifying key from the 32-byte
/// `programVKey` (`vk.bytes32()`), the exact inverse of Ziren's
/// `koalabears_to_bn254`: `value = sum_i word[i] * 2^(31*(7-i))`.
///
/// `programId` and `programVKey` are the same value, so the hub's statement key,
/// the attestation adapter's program key, and the on-chain verifier argument
/// are one identifier. Panics on the top byte being non-zero (a valid key is a
/// 248-bit value in a 32-byte word).
pub fn ziren_vk_words(program_id: &[u8; 32]) -> [u32; 8] {
    assert!(program_id[0] == 0, "programVKey exceeds 248 bits");
    // Interpret the 31-byte tail as a big-endian 248-bit integer and peel off
    // 31-bit limbs from the least significant end.
    let mut rem = [0u8; 31];
    rem.copy_from_slice(&program_id[1..]);
    let mut words = [0u32; 8];
    for slot in words.iter_mut().rev() {
        let mut acc: u64 = 0;
        for b in rem.iter_mut() {
            let cur = (acc << 8) | u64::from(*b);
            *b = (cur / (1 << 31)) as u8;
            acc = cur % (1 << 31);
        }
        *slot = acc as u32;
    }
    words
}

/// Sort ascending, then deduplicate.
pub fn sort_unique(ids: &[[u8; 32]]) -> ([[u8; 32]; 64], usize) {
    let mut out = [[0u8; 32]; 64];
    let n = ids.len().min(out.len());
    out[..n].copy_from_slice(&ids[..n]);
    // insertion sort (sets are small)
    for i in 1..n {
        let key = out[i];
        let mut j = i;
        while j > 0 && out[j - 1] > key {
            out[j] = out[j - 1];
            j -= 1;
        }
        out[j] = key;
    }
    let mut m = 0;
    for i in 0..n {
        if m == 0 || out[i] != out[m - 1] {
            out[m] = out[i];
            m += 1;
        }
    }
    (out, m)
}

/// The canonical batch digest:
/// `keccak256(abi.encode(BATCH_DOMAIN, sorted(unique(statementId))))`.
///
/// `abi.encode(bytes32, bytes32[])` is: domain (32) || offset 0x40 (32) ||
/// length (32) || ids...
pub fn batch_digest(statements: &[([u8; 32], [u8; 32])]) -> [u8; 32] {
    let mut ids = [[0u8; 32]; 64];
    let n = statements.len().min(ids.len());
    for i in 0..n {
        ids[i] = statement_id(&statements[i].0, &statements[i].1);
    }
    let (sorted, m) = sort_unique(&ids[..n]);
    let mut buf = [0u8; 32 + 32 + 32 + 64 * 32];
    buf[..32].copy_from_slice(&BATCH_DOMAIN);
    buf[63] = 0x40; // offset word
    buf[95] = m as u8; // length word (sets well under 2^64)
    for i in 0..m {
        buf[96 + i * 32..96 + (i + 1) * 32].copy_from_slice(&sorted[i]);
    }
    keccak256(&buf[..96 + m * 32])
}

#[cfg(test)]
mod tests {
    use super::*;

    fn p(b: u8) -> [u8; 32] { [b; 32] }

    #[test]
    fn domain_matches_solidity_string() {
        // keccak256("mythdao.attest.batch.v1")
        let d = keccak256(b"mythdao.attest.batch.v1");
        assert_eq!(d, BATCH_DOMAIN, "BATCH_DOMAIN constant is the keccak of the domain string");
    }

    #[test]
    fn shared_cross_language_vector() {
        // Pinned vector shared with attest/js test and AttestationHub.t.sol.
        let pid = [0x11u8; 32];
        let da = [0xaau8; 32];
        let db = [0xbbu8; 32];
        let d = batch_digest(&[(pid, da), (pid, db)]);
        assert_eq!(
            hex(&d),
            "c8f0d0702b3db37e8f3dc52b6a89563f39182e659170ccb9e2b7d8af8be91aef"
        );
        assert_eq!(
            hex(&statement_id(&pid, &da)),
            "78ebe20a005a5610ffd12bb10b985d39707041327636917519e78094d3341e2a"
        );
    }

    fn hex(b: &[u8; 32]) -> alloc::string::String {
        use core::fmt::Write;
        let mut s = alloc::string::String::new();
        for x in b {
            let _ = write!(s, "{x:02x}");
        }
        s
    }

    #[test]
    fn ziren_vk_words_round_trips_koalabears_to_bn254() {
        // Reference: Ziren's koalabears_to_bn254 = fold(word * 2^31 + next).
        let words = [3u32, 0x7fffffff, 1, 0x7abcde, 0, 2, 0x1234567, 0x0ffffff];
        let mut value = [0u8; 32];
        let mut carry_words = [0u32; 8];
        for (i, w) in words.iter().enumerate() {
            carry_words[i] = *w;
        }
        // Build the big integer by repeated multiply-by-2^31 and add.
        let mut limbs = [0u64; 9]; // base 2^31 limbs, little-endian
        for w in carry_words.iter() {
            let mut carry = 0u64;
            for l in limbs.iter_mut() {
                let v = (*l) * (1u64 << 31) + carry;
                *l = v & ((1u64 << 31) - 1);
                carry = v >> 31;
            }
            limbs[0] = (limbs[0] + u64::from(*w)) & ((1u64 << 31) - 1);
            let mut c2 = u64::from(*w) >> 31;
            let mut idx = 1;
            while c2 > 0 && idx < limbs.len() {
                let v = limbs[idx] + c2;
                limbs[idx] = v & ((1u64 << 31) - 1);
                c2 = v >> 31;
                idx += 1;
            }
        }
        // Pack limbs into 32 bytes big-endian.
        let mut bits = [0u8; 32];
        for (i, l) in limbs.iter().enumerate().take(8) {
            let v = *l as u128;
            let bit = 31 * i;
            for b in 0..31 {
                if v >> b & 1 == 1 {
                    let pos = bit + b;
                    let byte = 31 - pos / 8;
                    bits[byte] |= 1 << (pos % 8);
                }
            }
        }
        for (i, b) in bits.iter().enumerate() {
            value[i] = *b;
        }
        assert_eq!(ziren_vk_words(&value), words);
    }

    #[test]
    fn order_independent_and_deduplicated() {
        let a = [ (p(2), p(0xbb)), (p(1), p(0xaa)) ];
        let b = [ (p(1), p(0xaa)), (p(2), p(0xbb)), (p(1), p(0xaa)) ];
        assert_eq!(batch_digest(&a), batch_digest(&b));
    }
}
