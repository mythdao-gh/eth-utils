//! The reference consumer's generated module, included for tests and the
//! vector emitter. Regenerate with batchcalls-gen.
include!("generated.rs");

#[cfg(test)]
mod tests {
    use super::*;

    /// Decode the golden vector and check the op stream matches the
    /// documented expectation (vectors/reference.json is the human-readable
    /// twin; reference.hex is the machine twin).
    #[test]
    fn golden_vector_decodes() {
        let hex_str = include_str!("../../../vectors/reference.hex");
        let program = hex::decode(hex_str.trim().trim_start_matches("0x")).unwrap();
        let ops = decode(&program).unwrap();
        assert_eq!(ops.len(), 5);
        let token: [u8; 20] = [0xaa; 20];
        let alice: [u8; 20] = [0xa1; 20];
        let bob: [u8; 20] = [0xb0; 20];
        assert_eq!(
            ops[0],
            Op::TransferMany { token, to: alice, amount: word(1000) }
        );
        assert_eq!(
            ops[1],
            Op::TransferMany { token, to: bob, amount: word(2000) }
        );
        assert_eq!(
            ops[2],
            Op::TransferFromMany { token, from: alice, to: bob, amount: word(7) }
        );
        assert_eq!(
            ops[3],
            Op::ApproveMany { token, spender: bob, amount: word(u64::MAX as u128) }
        );
        match &ops[4] {
            Op::Note { tag, data, flag } => {
                assert_eq!(tag, &[0x42; 32]);
                assert_eq!(*data, b"hello batch".as_slice());
                assert!(*flag);
            }
            _ => panic!("expected note"),
        }
    }

    fn word(v: u128) -> [u8; 32] {
        let mut w = [0u8; 32];
        w[16..].copy_from_slice(&v.to_be_bytes());
        w
    }
}
