//! Host-side journal assembly: Steel commitment suffixes and proof-request
//! digests for proof-guarded batches.

/// Append a 96-byte Steel commitment suffix to a batch program (the
/// Steel-guarded entrypoints expect `[program ‖ commit(96B)]`).
pub fn attach_steel_commitment(program: &[u8], commit: &[u8; 96]) -> Vec<u8> {
    let mut out = Vec::with_capacity(program.len() + 96);
    out.extend_from_slice(program);
    out.extend_from_slice(commit);
    out
}

/// The journal digest the proof-guarded entrypoint commits to:
/// sha256 over the FULL journal (program plus Steel suffix, when present) —
/// matching autolift's proven pattern and the risc0 guest's sha256.
pub fn journal_digest_sha256(journal: &[u8]) -> [u8; 32] {
    use sha2::Digest;
    let mut h = sha2::Sha256::new();
    h.update(journal);
    h.finalize().into()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn suffix_appends_and_digest_matches_sha256() {
        let program = [1u8, 2, 3];
        let commit = [0xabu8; 96];
        let journal = attach_steel_commitment(&program, &commit);
        assert_eq!(journal.len(), 99);
        assert_eq!(&journal[..3], &program);
        assert_eq!(&journal[3..], &commit[..]);
        // sha256("hello") sanity pins the digest function.
        assert_eq!(
            hex::encode(journal_digest_sha256(b"hello")),
            "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"
        );
    }
}
