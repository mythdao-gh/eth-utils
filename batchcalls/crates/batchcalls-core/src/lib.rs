//! batchcalls-core: the headerless packed-batch format kernel.
//!
//! The generated per-contract code (Rust encoder/decoder, JS encoder,
//! Solidity executor) is built on these primitives:
//!
//! - [`discriminant`] — stable per-method discriminants derived from the
//!   canonical method signature (`keccak256("Contract.method(types)")[0]`,
//!   deterministic collision resolution), sized to the method count.
//! - [`Cursor`] — a zero-copy, bounds-checked packed decoder: inline
//!   operands, u16be length-prefixed byte sequences, truncation always an
//!   error (never a partial read).
//! - [`Encoder`] — the matching packed writer (allocating; guests and hosts
//!   both use it).
//! - [`Prefix`] — the shared-operand hoist: a `u8 count ‖ values` section
//!   decoded once into a table of calldata slices, referenced by u8 index.
//!
//! `no_std` (decoder is allocation-free; the encoder uses `alloc`).

#![cfg_attr(not(feature = "std"), no_std)]

extern crate alloc;

use alloc::borrow::ToOwned;
use alloc::vec::Vec;
use sha3::{Digest, Keccak256};

/// Errors from packed decoding. Every variant is a hard failure — the
/// generated Solidity executor reverts on the equivalent condition.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DecodeError {
    /// The cursor ran past the end of the buffer mid-operand.
    Truncated,
    /// A length prefix exceeds the remaining bytes.
    BadLength,
    /// A prefix index referenced an entry beyond the prefix table.
    BadPrefixIndex,
    /// Trailing bytes after the last op (the caller checks with
    /// [`Cursor::is_done`]).
    TrailingGarbage,
}

/// A zero-copy cursor over a packed batch. All multi-byte integers are
/// big-endian; all reads are bounds-checked.
pub struct Cursor<'a> {
    buf: &'a [u8],
    pos: usize,
}

impl<'a> Cursor<'a> {
    pub fn new(buf: &'a [u8]) -> Self {
        Cursor { buf, pos: 0 }
    }

    pub fn is_done(&self) -> bool {
        self.pos == self.buf.len()
    }

    pub fn position(&self) -> usize {
        self.pos
    }

    /// Read exactly `n` bytes.
    pub fn bytes(&mut self, n: usize) -> Result<&'a [u8], DecodeError> {
        if self.buf.len() - self.pos < n {
            return Err(DecodeError::Truncated);
        }
        let out = &self.buf[self.pos..self.pos + n];
        self.pos += n;
        Ok(out)
    }

    /// Read a u8 discriminant or operand.
    pub fn u8(&mut self) -> Result<u8, DecodeError> {
        Ok(self.bytes(1)?[0])
    }

    /// Read a big-endian u16 (length prefixes, wide discriminants).
    pub fn u16(&mut self) -> Result<u16, DecodeError> {
        let b = self.bytes(2)?;
        Ok(u16::from_be_bytes([b[0], b[1]]))
    }

    /// Read a big-endian u64 limb (used for uint64 operands).
    pub fn u64(&mut self) -> Result<u64, DecodeError> {
        let b = self.bytes(8)?;
        Ok(u64::from_be_bytes(b.try_into().unwrap()))
    }

    /// Read a 20-byte address.
    pub fn address(&mut self) -> Result<[u8; 20], DecodeError> {
        Ok(self.bytes(20)?.try_into().unwrap())
    }

    /// Read a 32-byte word (uint256, bytes32).
    pub fn word(&mut self) -> Result<[u8; 32], DecodeError> {
        Ok(self.bytes(32)?.try_into().unwrap())
    }

    /// Read a u16be length-prefixed byte sequence (inline operands of type
    /// `bytes` / `string` / variable arrays).
    pub fn length_prefixed(&mut self) -> Result<&'a [u8], DecodeError> {
        let n = self.u16()? as usize;
        self.bytes(n).map_err(|e| match e {
            DecodeError::Truncated => DecodeError::BadLength,
            other => other,
        })
    }

    /// Skip `n` bytes (the decoder never skips blindly — only the generated
    /// executor calls this for consumer-ignored operands).
    pub fn skip(&mut self, n: usize) -> Result<(), DecodeError> {
        self.bytes(n).map(|_| ())
    }
}

/// The packed writer. Guests and hosts both encode with this; byte-identity
/// with the generated JS encoder is proven by golden vectors, not assumed.
#[derive(Default)]
pub struct Encoder {
    pub buf: Vec<u8>,
}

impl Encoder {
    pub fn new() -> Self {
        Encoder { buf: Vec::new() }
    }

    pub fn push_u8(&mut self, v: u8) {
        self.buf.push(v);
    }

    pub fn push_u16(&mut self, v: u16) {
        self.buf.extend_from_slice(&v.to_be_bytes());
    }

    pub fn push_u64(&mut self, v: u64) {
        self.buf.extend_from_slice(&v.to_be_bytes());
    }

    pub fn push_raw(&mut self, bytes: &[u8]) {
        self.buf.extend_from_slice(bytes);
    }

    /// Write a u16be length-prefixed byte sequence. Payloads over 64 KiB are
    /// out of scope by design (PLAN v2) and this panics on them — the
    /// generated builders validate first.
    pub fn push_length_prefixed(&mut self, bytes: &[u8]) {
        assert!(
            bytes.len() <= u16::MAX as usize,
            "batchcalls: operand over 64KiB"
        );
        self.push_u16(bytes.len() as u16);
        self.push_raw(bytes);
    }

    pub fn finish(self) -> Vec<u8> {
        self.buf
    }
}

/// Keccak-256 of the canonical method signature
/// (`"Contract.method(type,type,…)"`).
pub fn signature_digest(canonical_sig: &str) -> [u8; 32] {
    let mut h = Keccak256::new();
    h.update(canonical_sig.as_bytes());
    h.finalize().into()
}

/// Resolve stable discriminants for a method set.
///
/// Assignment is deterministic and stable under schema reordering: methods
/// are sorted by canonical signature, each takes `digest[0]` (u8 width —
/// PLAN OQ-1's u16 escape is a generator-side concern over 256 methods),
/// and collisions resolve by scanning forward (wrapping) to the next free
/// value. `pins` maps canonical signature → forced discriminant; a pin that
/// collides with another pin is an error, while a pin that collides with a
/// derived value wins (the derived value scans forward).
///
/// Returns one discriminant per input signature, in input order.
pub fn resolve_discriminants(
    canonical_sigs: &[&str],
    pins: &[(&str, u8)],
) -> Result<Vec<u8>, DiscriminantError> {
    // Pinned assignments first, in sorted order for determinism.
    let mut taken = [false; 256];
    let mut sorted_pins: Vec<(&str, u8)> = pins.to_vec();
    sorted_pins.sort();
    for (sig, disc) in &sorted_pins {
        if !canonical_sigs.contains(sig) {
            return Err(DiscriminantError::PinForUnknownMethod((*sig).to_owned()));
        }
        if taken[*disc as usize] {
            return Err(DiscriminantError::PinCollision(*disc));
        }
        taken[*disc as usize] = true;
    }
    // Derived assignments in sorted-signature order.
    let mut sorted: Vec<&str> = canonical_sigs.to_vec();
    sorted.sort();
    let mut resolved: alloc::collections::BTreeMap<&str, u8> = Default::default();
    for (sig, disc) in &sorted_pins {
        resolved.insert(sig, *disc);
    }
    for sig in sorted {
        if resolved.contains_key(sig) {
            continue;
        }
        let mut d = signature_digest(sig)[0];
        while taken[d as usize] {
            d = d.wrapping_add(1);
        }
        taken[d as usize] = true;
        resolved.insert(sig, d);
    }
    Ok(canonical_sigs.iter().map(|s| resolved[s]).collect())
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum DiscriminantError {
    PinForUnknownMethod(alloc::string::String),
    PinCollision(u8),
}

/// The shared-operand prefix: sections of fixed-size values, decoded once.
///
/// Wire form (per hoisted operand kind, in schema-declared order):
/// `u8 count ‖ value×count`. A [`Prefix`] borrows the buffer; entry access
/// is O(1) offset arithmetic with no copies.
pub struct PrefixSection<'a> {
    entry_size: usize,
    entries: &'a [u8],
}

impl<'a> PrefixSection<'a> {
    /// Decode one section from the cursor: a u8 count followed by
    /// `count × entry_size` bytes.
    pub fn decode(cursor: &mut Cursor<'a>, entry_size: usize) -> Result<Self, DecodeError> {
        let count = cursor.u8()? as usize;
        let entries = cursor.bytes(count * entry_size)?;
        Ok(PrefixSection { entry_size, entries })
    }

    pub fn len(&self) -> usize {
        if self.entry_size == 0 {
            return 0;
        }
        self.entries.len() / self.entry_size
    }

    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }

    /// Borrow entry `index`. Out-of-range is a hard decode error (the
    /// generated Solidity reverts identically).
    pub fn get(&self, index: u8) -> Result<&'a [u8], DecodeError> {
        let i = index as usize;
        if i >= self.len() {
            return Err(DecodeError::BadPrefixIndex);
        }
        Ok(&self.entries[i * self.entry_size..(i + 1) * self.entry_size])
    }
}

/// Encode a prefix section from fixed-size entries. Over-255-entry batches
/// are rejected (PLAN OQ-2: that batch should be several batches).
pub fn encode_prefix_section(enc: &mut Encoder, entry_size: usize, entries: &[u8]) {
    assert!(entry_size > 0, "batchcalls: zero-size prefix entry");
    assert_eq!(entries.len() % entry_size, 0, "batchcalls: ragged prefix");
    let count = entries.len() / entry_size;
    assert!(count <= u8::MAX as usize, "batchcalls: prefix over 255 entries");
    enc.push_u8(count as u8);
    enc.push_raw(entries);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cursor_roundtrip() {
        let mut enc = Encoder::new();
        enc.push_u8(0x2a);
        enc.push_u16(0x1234);
        enc.push_raw(&[7u8; 20]);
        enc.push_length_prefixed(b"hello");
        let buf = enc.finish();

        let mut c = Cursor::new(&buf);
        assert_eq!(c.u8().unwrap(), 0x2a);
        assert_eq!(c.u16().unwrap(), 0x1234);
        assert_eq!(c.address().unwrap(), [7u8; 20]);
        assert_eq!(c.length_prefixed().unwrap(), b"hello");
        assert!(c.is_done());
    }

    #[test]
    fn cursor_rejects_truncation() {
        let mut c = Cursor::new(&[0, 1]);
        assert_eq!(c.word(), Err(DecodeError::Truncated));
        let mut c = Cursor::new(&[0, 5, 1]);
        assert_eq!(c.length_prefixed(), Err(DecodeError::BadLength));
    }

    #[test]
    fn discriminants_are_stable_and_resolve_collisions() {
        let sigs = ["A.b(uint256)", "A.a(address)", "A.c(bytes)"];
        let first = resolve_discriminants(&sigs, &[]).unwrap();
        // Order in the schema does not matter.
        let mut reordered = sigs;
        reordered_swap(&mut reordered);
        let second = resolve_discriminants(&reordered, &[]).unwrap();
        fn map<'a>(sigs: &[&'a str], d: &[u8]) -> Vec<(&'a str, u8)> {
            sigs.iter().zip(d.iter()).map(|(s, d)| (*s, *d)).collect()
        }
        let mut m1 = map(&sigs, &first);
        let mut m2 = map(&reordered, &second);
        m1.sort();
        m2.sort();
        assert_eq!(m1, m2);
        // Adding a method never renumbers existing ones.
        let with_new = resolve_discriminants(
            &["A.b(uint256)", "A.a(address)", "A.c(bytes)", "A.d()"],
            &[],
        )
        .unwrap();
        assert_eq!(&with_new[..3], &first[..]);
    }

    fn reordered_swap(s: &mut [&str; 3]) {
        s.swap(0, 2);
    }

    #[test]
    fn discriminant_pins_win_over_derivation() {
        let sigs = ["A.a()", "A.b()"];
        // Pin b onto a's derived value: b gets the pin, a scans forward.
        let pin = signature_digest("A.a()")[0];
        let resolved = resolve_discriminants(&sigs, &[("A.b()", pin)]).unwrap();
        assert_eq!(resolved[1], pin);
        assert_ne!(resolved[0], pin);
        // A pin for an unknown method is an error; two pins on one value too.
        assert!(resolve_discriminants(&sigs, &[("A.zzz()", 0)]).is_err());
        assert!(resolve_discriminants(&sigs, &[("A.a()", 7), ("A.b()", 7)]).is_err());
    }

    #[test]
    fn prefix_section_roundtrip_and_bounds() {
        let mut enc = Encoder::new();
        let entries = [1u8; 40]; // two 20-byte addresses
        encode_prefix_section(&mut enc, 20, &entries);
        let buf = enc.finish();
        let mut c = Cursor::new(&buf);
        let section = PrefixSection::decode(&mut c, 20).unwrap();
        assert_eq!(section.len(), 2);
        assert_eq!(section.get(1).unwrap(), &[1u8; 20]);
        assert_eq!(section.get(2), Err(DecodeError::BadPrefixIndex));
        assert!(c.is_done());
    }
}
