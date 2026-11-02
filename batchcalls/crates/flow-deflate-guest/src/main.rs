//! Guest: deflate an inflated flow (GKE1-I steps) for a target chain and
//! commit the SteelFlowExecutor journal — abi.encode(bytes32 sourceHash,
//! address[] tos, bytes[] datas, uint256[] values) — so the chain verifies
//! one proof over sha256(journal) and executes exactly what the user
//! reviewed.
#![no_main]

use flow_inflate::deflate_steps_for_chain;
use risc0_zkvm::guest::env;

risc0_zkvm::guest::entry!(main);

fn hex_bytes(s: &str) -> Vec<u8> {
    let h = s.strip_prefix("0x").unwrap_or(s);
    (0..h.len() / 2)
        .map(|i| u8::from_str_radix(&h[i * 2..i * 2 + 2], 16).expect("hex"))
        .collect()
}

fn dec_word(s: &str) -> Vec<u8> {
    // decimal string -> 32-byte big-endian word
    let mut word = vec![0u8; 32];
    for c in s.bytes() {
        assert!(c.is_ascii_digit(), "bad decimal");
        let d = c - b'0';
        let mut carry = d as u16;
        for i in (0..32).rev() {
            let cur = (word[i] as u16) * 10 + carry;
            word[i] = (cur & 0xff) as u8;
            carry = cur >> 8;
        }
        assert!(carry == 0, "uint256 overflow");
    }
    word
}

fn pad32(data: &[u8]) -> Vec<u8> {
    let mut out = data.to_vec();
    let pad = (32 - data.len() % 32) % 32;
    out.extend(std::iter::repeat(0u8).take(pad));
    out
}

fn main() {
    // inputs: steps JSON (inflated steps array), sourceHash hex, me address,
    // target chain id
    let steps_json: String = env::read();
    let source_hash_hex: String = env::read();
    let me: String = env::read();
    let chain: u64 = env::read();

    let steps: serde_json::Value = serde_json::from_str(&steps_json).expect("steps json");
    let calls = deflate_steps_for_chain(steps.as_array().expect("steps array"), chain, &me)
        .expect("deflate");

    let source_hash = hex_bytes(&source_hash_hex);
    assert!(source_hash.len() == 32);

    let exec: Vec<_> = calls.iter().filter_map(|c| c.clone()).collect();
    let n = exec.len();

    // abi.encode(bytes32, address[], bytes[], uint256[])
    let mut out = Vec::new();
    out.extend(&source_hash); // word 0
    // head: 3 offsets (tos, datas, values), base head size = 4 * 32
    let head = 4 * 32;
    let tos_size = 32 + n * 32;
    let datas_size = 32 + n * 32 + exec.iter().map(|c| 32 + pad32(&c.data).len()).sum::<usize>();
    out.extend(dec_word(&(head as u64).to_string()));
    out.extend(dec_word(&((head + tos_size) as u64).to_string()));
    out.extend(dec_word(&((head + tos_size + datas_size) as u64).to_string()));
    // tos
    out.extend(dec_word(&(n as u64).to_string()));
    for c in &exec {
        let addr = hex_bytes(&c.to);
        assert!(addr.len() == 20, "address width");
        out.extend([0u8; 12]);
        out.extend(addr);
    }
    // datas
    out.extend(dec_word(&(n as u64).to_string()));
    let mut off = (n * 32) as u64;
    for c in &exec {
        out.extend(dec_word(&off.to_string()));
        off += (32 + pad32(&c.data).len()) as u64;
    }
    for c in &exec {
        out.extend(dec_word(&(c.data.len() as u64).to_string()));
        out.extend(pad32(&c.data));
    }
    // values
    out.extend(dec_word(&(n as u64).to_string()));
    for c in &exec {
        out.extend(dec_word(&c.value));
    }

    env::commit_slice(&out);
}
