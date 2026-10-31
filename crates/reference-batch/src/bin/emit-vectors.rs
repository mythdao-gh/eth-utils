//! Emit the golden vectors: vectors/reference.hex (program bytes) and
//! vectors/reference.json (human-readable ops, consumed by the JS and
//! forge differential tests).

use reference_batch::*;

fn word(v: u128) -> [u8; 32] {
    let mut w = [0u8; 32];
    w[16..].copy_from_slice(&v.to_be_bytes());
    w
}

fn main() {
    let token = [0xaa; 20];
    let alice = [0xa1; 20];
    let bob = [0xb0; 20];
    let ops = vec![
        Op::TransferMany { token, to: alice, amount: word(1000) },
        Op::TransferMany { token, to: bob, amount: word(2000) },
        Op::TransferFromMany { token, from: alice, to: bob, amount: word(7) },
        Op::ApproveMany { token, spender: bob, amount: word(u64::MAX as u128) },
        Op::Note { tag: [0x42; 32], data: b"hello batch", flag: true },
    ];
    let program = encode(&ops);
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../vectors");
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("reference.hex"), format!("0x{}", hex::encode(&program))).unwrap();
    std::fs::write(
        dir.join("reference.json"),
        r#"{
  "program": "see reference.hex (same bytes)",
  "token": "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "alice": "0xa1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1",
  "bob": "0xb0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0",
  "ops": [
    { "op": "transferMany", "token": "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "to": "0xa1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1", "amount": "1000" },
    { "op": "transferMany", "token": "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "to": "0xb0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0", "amount": "2000" },
    { "op": "transferFromMany", "token": "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "from": "0xa1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1", "to": "0xb0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0", "amount": "7" },
    { "op": "approveMany", "token": "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "spender": "0xb0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0", "amount": "18446744073709551615" },
    { "op": "note", "tag": "0x4242424242424242424242424242424242424242424242424242424242424242", "data": "0x68656c6c6f206261746368", "flag": true }
  ]
}
"#,
    )
    .unwrap();
    println!("wrote {} program bytes", program.len());
}
