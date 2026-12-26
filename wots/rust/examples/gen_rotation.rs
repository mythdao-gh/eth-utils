//! Emit a chain of 3 signed digests for the WotsCAccount rotation test:
//! each step signs `keccak256(abi.encode(bytes32(opHash), address(account)))`
//! with the key that the previous step pinned.
//! Usage: gen_rotation <account address hex40>
use wots_c::*;
use sha3::{Digest as Sha3Digest, Keccak256};

fn hex(b: &[u8]) -> String { b.iter().map(|x| format!("{x:02x}")).collect() }
fn unhex(s: &str) -> Vec<u8> {
    let s = s.trim_start_matches("0x");
    (0..s.len()/2).map(|i| u8::from_str_radix(&s[2*i..2*i+2], 16).unwrap()).collect()
}
fn k256(parts: &[&[u8]]) -> [u8; 32] {
    let mut h = Keccak256::new();
    for p in parts { h.update(p); }
    let out = h.finalize();
    out.into()
}

fn emit(name: &str, kp: &KeyPair, r: &Randomizer, values: &[Digest; V], message: &[u8; 32], sig_idx: usize) {
    println!("    // {name}");
    println!("    bytes32 constant PK_{sig_idx} = 0x{}{};", hex(&kp.pp), hex(&kp.leaf));
    println!("    bytes16 constant R_{sig_idx} = 0x{};", hex(r));
    println!("    bytes32 constant MSG_{sig_idx} = 0x{};", hex(message));
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let account: [u8; 20] = unhex(&args[1]).try_into().unwrap();
    // keys: key0 signs msg0 and pins key1; key1 signs msg1 and pins key2; key2 signs msg2.
    let seeds: [[u8; 32]; 3] = [[0x11; 32], [0x22; 32], [0x33; 32]];
    let kps: Vec<KeyPair> = seeds.iter().map(|s| key_pair(s, 0, 0)).collect();
    let op_hashes: [[u8; 32]; 3] = [[1u8; 32], [2u8; 32], [3u8; 32]];
    let msgs: Vec<[u8; 32]> = op_hashes.iter().map(|op| {
        // keccak256(abi.encode(bytes32 op, address account)) = keccak(op ‖ account padded to 32)
        let mut acct = [0u8; 32];
        acct[12..].copy_from_slice(&account);
        k256(&[op, &acct])
    }).collect();
    for i in 0..3 {
        let (r, values) = kps[i].sign(&msgs[i]);
        emit("rotation step", &kps[i], &r, &values, &msgs[i], i);
        print!("    function sig{i}() internal pure returns (WotsC.Signature memory sig) {{ sig.randomizer = R_{i};");
        for j in 0..V {
            // emit assignments on separate lines for readability
            print!("");
        }
        println!();
        for (j, v) in values.iter().enumerate() {
            println!("        sig.values[{j}] = bytes16(0x{});", hex(v));
        }
        println!("    }}");
    }
    // next keys
    for (i, kp) in kps.iter().enumerate() {
        println!("    bytes32 constant NEXT_PK_{i} = 0x{}{};", hex(&kp.pp), hex(&kp.leaf));
    }
}
