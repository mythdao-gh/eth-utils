//! Emit vectors/guarded.hex (program only — the forge test composes the
//! Steel suffix and computes the sha256 journal digest itself).

use reference_guarded::*;

fn word(v: u64) -> [u8; 32] {
    let mut w = [0u8; 32];
    w[24..].copy_from_slice(&v.to_be_bytes());
    w
}

fn main() {
    let ops = vec![
        Op::Release { to: [0xb0; 20], amount: word(500) },
        Op::Touch,
    ];
    let program = encode(&ops);
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../vectors");
    std::fs::write(dir.join("guarded.hex"), format!("0x{}", hex::encode(&program))).unwrap();
    println!("wrote {} program bytes", program.len());
}
