//! batchcalls-steel: guest-side journal builder over a consumer's generated
//! encoder, with deferred ("pending") state checks the host discharges via
//! Steel.
//!
//! The guest pattern (autolift statement-v2's, generalized):
//!
//! 1. Guest code accumulates typed ops as it evaluates (`push_op`).
//! 2. State facts the guest read via Steel view calls are recorded as
//!    pending checks (`defer_check`) — the on-chain executor skips the
//!    corresponding inline guards because the commitment covers them.
//! 3. `finish()` freezes the op set and calls the consumer's generated
//!    `encode` — hoisting needs the complete op set, so encoding can only
//!    happen here, never incrementally.
//! 4. The host proves the journal and appends the 96-byte Steel commitment
//!    (`batchcalls_host::attach_steel_commitment`); the digest commits to
//!    program + suffix (`batchcalls_host::journal_digest_sha256`).
//!
//! Generic over the consumer's `Op` type via an encode function pointer —
//! no steel/risc0 dependency in this crate, so it compiles into any guest.

#![no_std]

extern crate alloc;

use alloc::vec::Vec;

/// A state read the guest made via Steel, to be covered by the commitment
/// rather than re-checked on-chain.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SteelRead {
    /// The contract whose state was read.
    pub contract: [u8; 20],
    /// The digest of the read (e.g. keccak of slot key + value) — the
    /// consumer defines the digest domain.
    pub digest: [u8; 32],
}

/// The finished journal parts. `program` is the batch-program bytes;
/// `pending` are the Steel reads the host must discharge.
pub struct JournalParts {
    pub program: Vec<u8>,
    pub pending: Vec<SteelRead>,
}

/// Incremental guest-side journal builder.
pub struct JournalBuilder<Op> {
    ops: Vec<Op>,
    pending: Vec<SteelRead>,
    encode: fn(&[Op]) -> Vec<u8>,
}

impl<Op> JournalBuilder<Op> {
    /// `encode` is the consumer's generated encoder (prefix hoisting runs
    /// there, over the frozen op set).
    pub fn new(encode: fn(&[Op]) -> Vec<u8>) -> Self {
        JournalBuilder { ops: Vec::new(), pending: Vec::new(), encode }
    }

    pub fn push_op(&mut self, op: Op) {
        self.ops.push(op);
    }

    /// Record a Steel-covered state read. Reads NOT deferred here must be
    /// guarded inline on-chain — the two are complementary.
    pub fn defer_check(&mut self, contract: [u8; 20], digest: [u8; 32]) {
        self.pending.push(SteelRead { contract, digest });
    }

    /// Freeze and encode. Consuming builder; the pending list is handed to
    /// the host for Steel view construction.
    pub fn finish(self) -> JournalParts {
        JournalParts { program: (self.encode)(&self.ops), pending: self.pending }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use reference_batch::{encode, Op};

    fn word(v: u64) -> [u8; 32] {
        let mut w = [0u8; 32];
        w[24..].copy_from_slice(&v.to_be_bytes());
        w
    }

    #[test]
    fn builds_and_encodes_with_pending_checks() {
        let mut b = JournalBuilder::new(encode);
        b.push_op(Op::TransferMany { token: [0xaa; 20], to: [0xa1; 20], amount: word(5) });
        b.push_op(Op::TransferMany { token: [0xaa; 20], to: [0xb0; 20], amount: word(6) });
        b.defer_check([0xaa; 20], [0x11; 32]);
        let parts = b.finish();
        // Hoisting deduped the shared token: 21-byte token prefix + 1-byte
        // empty 'from' prefix section + 2 ops x 54B.
        assert_eq!(parts.program.len(), 21 + 1 + 2 * 54);
        assert_eq!(parts.pending.len(), 1);
        // The encoded program round-trips through the generated decoder.
        let decoded = reference_batch::decode(&parts.program).unwrap();
        assert_eq!(decoded.len(), 2);
    }
}
