//! Sign a 32-byte hex message with a fixed test key and print a Solidity literal.
//! usage: sign <hex32 message> [<hex32 seed, default 07..07>]
use wots_c::*;

fn hex(b: &[u8]) -> String { b.iter().map(|x| format!("{x:02x}")).collect() }
fn unhex(s: &str) -> Vec<u8> {
    let s = s.trim_start_matches("0x");
    (0..s.len()/2).map(|i| u8::from_str_radix(&s[2*i..2*i+2], 16).unwrap()).collect()
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.len() < 2 { eprintln!("usage: sign <hex32 message> [seed]"); std::process::exit(1); }
    let message: [u8; 32] = unhex(&args[1]).try_into().expect("32-byte message");
    let seed: [u8; 32] = if args.len() > 2 { unhex(&args[2]).try_into().unwrap() } else { [7u8; 32] };
    let kp = key_pair(&seed, 0, 0);
    let (r, values) = kp.sign(&message);
    let (_, leaf) = wots_leaf(&kp.pp, 0, 0, &message, &r, &values).expect("codeword");
    // Solidity literals
    println!("// message 0x{}", hex(&message));
    println!("bytes32 constant PUBLIC_KEY = 0x{}{};", hex(&kp.pp), hex(&kp.leaf));
    println!("bytes16 constant R = 0x{};", hex(&r));
    print!("bytes16[58] memory V = [");
    for (i, v) in values.iter().enumerate() {
        if i > 0 { print!(", "); }
        print!("bytes16(0x{})", hex(v));
    }
    println!("];");
    eprintln!("leaf(recovered)={} expected={}", hex(&leaf), hex(&kp.leaf));
}
