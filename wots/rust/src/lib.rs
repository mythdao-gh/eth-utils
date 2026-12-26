//! WOTS+C one-time signatures over Keccak-256, at the leanXMSS parameters.
//!
//! The reference implementation of the mythdao standard (see
//! `../spec/SPEC-wots-c.md`): `v` hash chains of `2^w - 1` steps and a
//! target-sum code in place of a Winternitz checksum.
//!
//! Parameters: `w = 2`, digest `n = 16`, `DIGITS = 64`, `ZERO_DIGITS = 6`,
//! `V = 58`, `TARGET_SUM = 106`. Tweakable hash
//! `Th(P, A, M) = truncate_16(Keccak256(P ‖ A ‖ M))`, `A` the 16-byte address
//! `[lo:4 LE ‖ hi:3 LE ‖ t | step<<5 | 0:8]`.
//!
//! Every value is byte-identical to the Solidity verifier and the JS signer.

use sha3::{Digest as Sha3Digest, Keccak256};

pub const N: usize = 16;
pub const PUBLIC_PARAM_LEN: usize = 16;
pub const ADDRESS_LEN: usize = 16;
pub const W: usize = 2;
pub const CHAIN_LEN: usize = 1 << W;
pub const DIGITS: usize = 8 * N / W;
pub const ZERO_DIGITS: usize = 6;
pub const V: usize = DIGITS - ZERO_DIGITS;
pub const TARGET_SUM: usize = 106;

pub const TWEAK_PRF: u8 = 0;
pub const TWEAK_CHAIN: u8 = 1;
pub const TWEAK_LEAF: u8 = 2;
pub const TWEAK_MSG: u8 = 12;
pub const TWEAK_RANDOMIZER: u8 = 7;
pub const TWEAK_PARAMETER: u8 = 5;

pub type Digest = [u8; N];
pub type PublicParam = [u8; PUBLIC_PARAM_LEN];
pub type Randomizer = [u8; N];

/// The 16-byte address for (type, hi, lo), optional chain step.
pub fn address(t: u8, hi: u32, lo: u32, step: u8) -> [u8; ADDRESS_LEN] {
    let mut a = [0u8; ADDRESS_LEN];
    a[..4].copy_from_slice(&lo.to_le_bytes());
    a[4..7].copy_from_slice(&hi.to_le_bytes()[..3]);
    a[7] = t | (step << 5);
    a
}

/// Full 32-byte Keccak-256 (for contexts; the WOTS+C digest is truncated 16).
pub fn k256(data: &[u8]) -> [u8; 32] {
    let mut h = Keccak256::new();
    h.update(data);
    let out = h.finalize();
    let mut d = [0u8; 32];
    d.copy_from_slice(&out);
    d
}

pub fn hash16(parts: &[&[u8]]) -> Digest {
    let mut h = Keccak256::new();
    for p in parts {
        h.update(p);
    }
    let out = h.finalize();
    let mut d = [0u8; N];
    d.copy_from_slice(&out[..N]);
    d
}

/// `Th(P, A, payload)`.
pub fn th(pp: &PublicParam, a: &[u8; ADDRESS_LEN], payload: &[u8]) -> Digest {
    hash16(&[pp, a, payload])
}

fn layer_hi(layer: usize, field: u32) -> u32 {
    field + (layer as u32) * (1 << 23)
}

/// `H(SEED_TAG ‖ seed)` — the 32-byte scheme seed (the reference uses the first
/// 32 bytes of the scheme-seed hash; here `keccak256("leanXMSS" ‖ seed)`).
pub fn scheme_seed(seed: &[u8; 32]) -> [u8; 32] {
    let mut h = Keccak256::new();
    h.update(b"leanXMSS");
    h.update(seed);
    let out = h.finalize();
    let mut s = [0u8; 32];
    s.copy_from_slice(&out[..32]);
    s
}

/// `Th(0^16, tweak(PARAMETER, 0, 0), schemeSeed)`.
pub fn public_param(scheme_seed: &[u8; 32]) -> PublicParam {
    th(&[0u8; PUBLIC_PARAM_LEN], &address(TWEAK_PARAMETER, 0, 0, 0), scheme_seed)
}

/// Whether the 16-byte digest (little-endian u128) is a codeword.
pub fn is_codeword(d: &Digest) -> bool {
    let mut v: u128 = 0;
    for i in (0..N).rev() {
        v = (v << 8) | d[i] as u128;
    }
    if v >> (W * V) != 0 {
        return false;
    }
    let mut sum = 0u32;
    for i in 0..V {
        sum += ((v >> (W * i)) & 3) as u32;
    }
    sum == TARGET_SUM as u32
}

/// The first V 2-bit digits of a codeword digest.
pub fn codeword(d: &Digest) -> Option<[u8; V]> {
    if !is_codeword(d) {
        return None;
    }
    let mut v: u128 = 0;
    for i in (0..N).rev() {
        v = (v << 8) | d[i] as u128;
    }
    let mut out = [0u8; V];
    for i in 0..V {
        out[i] = ((v >> (W * i)) & 3) as u8;
    }
    Some(out)
}

pub fn message_digest(pp: &PublicParam, layer: usize, e: u32, r: &Randomizer, message: &[u8]) -> Digest {
    th(pp, &address(TWEAK_MSG, layer_hi(layer, 0), e, 0), &[message, r].concat())
}

fn chain_input(layer: usize, e: u32, i: usize, from: usize, value: &Digest) -> ([u8; ADDRESS_LEN], Vec<u8>) {
    let a = address(TWEAK_CHAIN, layer_hi(layer, 0), e, from as u8);
    let mut payload = Vec::with_capacity(2 * N);
    payload.extend_from_slice(value);
    let mut idx = [0u8; 16];
    idx[..8].copy_from_slice(&(i as u64).to_le_bytes());
    payload.extend_from_slice(&idx);
    (a, payload)
}

/// `steps` steps of chain `i` from `start`.
pub fn chain(pp: &PublicParam, layer: usize, e: u32, i: usize, start: usize, steps: usize, value: &Digest) -> Digest {
    let mut cur = *value;
    for from in start..start + steps {
        let (a, payload) = chain_input(layer, e, i, from, &cur);
        cur = th(pp, &a, &payload);
    }
    cur
}

pub fn wots_leaf_hash(pp: &PublicParam, layer: usize, e: u32, ends: &[Digest; V]) -> Digest {
    let flat: Vec<u8> = ends.iter().flatten().copied().collect();
    th(pp, &address(TWEAK_LEAF, layer_hi(layer, 0), e, 0), &flat)
}

fn prf_tweak(layer: usize, t: u32, e: u32) -> [u8; ADDRESS_LEN] {
    address(TWEAK_PRF, layer_hi(layer, t), e, 0)
}

/// The V chain secrets of key `e` on `layer`: two per PRF hash of the seed.
pub fn wots_secrets(pp: &PublicParam, seed: &[u8; 32], layer: usize, e: u32) -> [Digest; V] {
    let mut out = [[0u8; N]; V];
    for t in 0..(V / 2) {
        let mut h = Keccak256::new();
        h.update(pp);
        h.update(prf_tweak(layer, t as u32, e));
        h.update(seed);
        let digest = h.finalize();
        out[2 * t].copy_from_slice(&digest[..N]);
        out[2 * t + 1].copy_from_slice(&digest[N..2 * N]);
    }
    out
}

/// The leaf a claimed signature recovers, or None if its digest is not a codeword.
pub fn wots_leaf(pp: &PublicParam, layer: usize, e: u32, message: &[u8], r: &Randomizer, values: &[Digest; V]) -> Option<([u8; V], Digest)> {
    let d = message_digest(pp, layer, e, r, message);
    let x = codeword(&d)?;
    let mut ends = [[0u8; N]; V];
    for i in 0..V {
        let start = x[i] as usize;
        ends[i] = chain(pp, layer, e, i, start, CHAIN_LEN - 1 - start, &values[i]);
    }
    Some((x, wots_leaf_hash(pp, layer, e, &ends)))
}

fn le16(v: u128) -> Randomizer {
    let mut out = [0u8; N];
    let mut x = v;
    for b in out.iter_mut() {
        *b = (x & 0xff) as u8;
        x >>= 8;
    }
    out
}

/// The randomizer: `base + c` (little-endian u128), the least `c` making the
/// digest a codeword. Mirrors the reference's `least_trial` (the randomizer is
/// the last 16 bytes of the digest input, so one Keccak per trial suffices).
pub fn find_randomizer(pp: &PublicParam, seed: &[u8; 32], layer: usize, e: u32, message: &[u8]) -> Randomizer {
    let mut h = Keccak256::new();
    h.update(pp);
    h.update(address(TWEAK_RANDOMIZER, layer_hi(layer, 0), e, 0));
    h.update(seed);
    h.update(message);
    let base_digest = h.finalize();
    let mut base: u128 = 0;
    for i in (0..N).rev() {
        base = (base << 8) | base_digest[i] as u128;
    }
    let msg_addr = address(TWEAK_MSG, layer_hi(layer, 0), e, 0);
    let mut c: u64 = 0;
    loop {
        let r = le16(base.wrapping_add(c as u128));
        let d = th(pp, &msg_addr, &[message, &r].concat());
        if is_codeword(&d) {
            return r;
        }
        c += 1;
        assert!(c < u32::MAX as u64, "no admissible randomizer");
    }
}

/// Sign a 32-byte message with key `e` on `layer` (0 for a plain WOTS+C key).
pub fn wots_sign(pp: &PublicParam, seed: &[u8; 32], e: u32, message: &[u8; 32], layer: usize) -> (Randomizer, [Digest; V]) {
    let r = find_randomizer(pp, seed, layer, e, message);
    let d = message_digest(pp, layer, e, &r, message);
    let x = codeword(&d).expect("codeword after grinding");
    let secrets = wots_secrets(pp, seed, layer, e);
    let mut values = [[0u8; N]; V];
    for i in 0..V {
        values[i] = chain(pp, layer, e, i, 0, x[i] as usize, &secrets[i]);
    }
    (r, values)
}

/// Verify against an expected leaf.
pub fn wots_verify(pp: &PublicParam, layer: usize, e: u32, message: &[u8], r: &Randomizer, values: &[Digest; V], expected_leaf: &Digest) -> bool {
    matches!(wots_leaf(pp, layer, e, message, r, values), Some((_, leaf)) if &leaf == expected_leaf)
}

/// A one-time key: `(publicParam, leaf)` and its signer.
pub struct KeyPair {
    pub pp: PublicParam,
    pub seed: [u8; 32],
    pub leaf: Digest,
    pub e: u32,
    pub layer: usize,
}

pub fn key_pair(key_seed: &[u8; 32], e: u32, layer: usize) -> KeyPair {
    let s = scheme_seed(key_seed);
    let pp = public_param(&s);
    let secrets = wots_secrets(&pp, &s, layer, e);
    let mut ends = [[0u8; N]; V];
    for i in 0..V {
        ends[i] = chain(&pp, layer, e, i, 0, CHAIN_LEN - 1, &secrets[i]);
    }
    let leaf = wots_leaf_hash(&pp, layer, e, &ends);
    KeyPair { pp, seed: s, leaf, e, layer }
}

impl KeyPair {
    pub fn sign(&self, message: &[u8; 32]) -> (Randomizer, [Digest; V]) {
        wots_sign(&self.pp, &self.seed, self.e, message, self.layer)
    }
    pub fn public_key(&self) -> [u8; 32] {
        let mut pk = [0u8; 32];
        pk[..N].copy_from_slice(&self.pp);
        pk[N..N + self.leaf.len()].copy_from_slice(&self.leaf);
        pk
    }
}

#[cfg(test)]
mod test_vectors;
