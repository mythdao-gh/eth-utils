//! Emit the standard's cross-language vector file (vectors/wots-c.json).
use wots_c::*;

fn hex(b: &[u8]) -> String { b.iter().map(|x| format!("{x:02x}")).collect() }

fn main() {
    let seed: [u8; 32] = [7u8; 32];
    let mut message = [0u8; 32];
    for (i, b) in message.iter_mut().enumerate() { *b = (i as u8).wrapping_mul(9).wrapping_add(0x41); }
    let s = scheme_seed(&seed);
    let pp = public_param(&s);
    let e = 3u32;
    let (r, values) = wots_sign(&pp, &s, e, &message, 0);
    let (cw, leaf) = wots_leaf(&pp, 0, e, &message, &r, &values).unwrap();
    let fixed_r: Randomizer = [0x11u8; 16];
    let fixed_d = message_digest(&pp, 0, e, &fixed_r, &message);
    let start: Digest = [0x22u8; 16];
    let chain2 = chain(&pp, 0, e, 5, 0, 2, &start);
    let mut sig_values = String::new();
    for (i, v) in values.iter().enumerate() {
        if i > 0 { sig_values.push(','); }
        sig_values.push_str(&format!("\"0x{}\"", hex(v)));
    }
    println!("{{");
    println!("  \"description\": \"WOTS+C (leanXMSS parameters) over Keccak-256. Generated from the Rust reference (myth-wots-c).\",");
    println!("  \"seed\": \"0x{}\",", hex(&seed));
    println!("  \"message\": \"0x{}\",", hex(&message));
    println!("  \"keyIndex\": {e},");
    println!("  \"layer\": 0,");
    println!("  \"schemeSeed\": \"0x{}\",", hex(&s));
    println!("  \"publicParam\": \"0x{}\",", hex(&pp));
    println!("  \"fixedRandomizer\": \"0x{}\",", hex(&fixed_r));
    println!("  \"fixedDigest\": \"0x{}\",", hex(&fixed_d));
    println!("  \"fixedIsCodeword\": {},", is_codeword(&fixed_d));
    println!("  \"chainStart\": \"0x{}\",", hex(&start));
    println!("  \"chain2\": \"0x{}\",", hex(&chain2));
    println!("  \"randomizer\": \"0x{}\",", hex(&r));
    println!("  \"codeword0\": {},", cw[0]);
    println!("  \"leaf\": \"0x{}\",", hex(&leaf));
    println!("  \"publicKey\": \"0x{}{}\",", hex(&pp), hex(&leaf));
    println!("  \"values\": [{sig_values}],");
    println!("  \"secondSeed\": \"0x{}\",", hex(&[9u8; 32]));
    let kp2 = key_pair(&[9u8; 32], 7, 0);
    let msg2: [u8; 32] = [0x5a; 32];
    let (r2, v2) = kp2.sign(&msg2);
    println!("  \"secondKeyIndex\": 7,");
    println!("  \"secondMessage\": \"0x{}\",", hex(&msg2));
    println!("  \"secondPublicParam\": \"0x{}\",", hex(&kp2.pp));
    println!("  \"secondLeaf\": \"0x{}\",", hex(&kp2.leaf));
    println!("  \"secondRandomizer\": \"0x{}\",", hex(&r2));
    let mut v2s = String::new();
    for (i, v) in v2.iter().enumerate() {
        if i > 0 { v2s.push(','); }
        v2s.push_str(&format!("\"0x{}\"", hex(v)));
    }
    println!("  \"secondValues\": [{v2s}]");
    println!("}}");
}
