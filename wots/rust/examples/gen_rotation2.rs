//! Emit 3 rotation signatures: opHash_i signed by key_i, next key pinned.
use wots_c::*;
fn hex(b: &[u8]) -> String { b.iter().map(|x| format!("{x:02x}")).collect() }
fn main() {
    let seeds: [[u8; 32]; 3] = [[0x11; 32], [0x22; 32], [0x33; 32]];
    let kps: Vec<KeyPair> = seeds.iter().map(|s| key_pair(s, 0, 0)).collect();
    for i in 0..3 {
        let msg = [i as u8 + 1; 32];
        let (r, values) = kps[i].sign(&msg);
        println!("// {i}");
        println!("bytes32 constant PK_{i} = 0x{}{};", hex(&kps[i].pp), hex(&kps[i].leaf));
        println!("bytes16 constant R_{i} = 0x{};", hex(&r));
        println!("bytes32 constant MSG_{i} = 0x{};", hex(&msg));
        print!("function sig{i}() internal pure returns (WotsC.Signature memory sig) {{ sig.randomizer = R_{i}; ");
        for (j, v) in values.iter().enumerate() { print!("sig.values[{j}] = bytes16(0x{}); ", hex(v)); }
        println!("}}");
    }
}
