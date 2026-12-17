//! gkgo-contract-api (Rust): the interaction API's pure core — CREATE2
//! precomputation, Multicall3 encoding, auth digests, wrapper-hash donation
//! verification. Parity with the TS package is pinned by generated vectors
//! (`scripts/emit-rust-vectors.mjs` in the TS package).
//!
//! Networked pieces (alloy-provider contexts, signers) land with A-3;
//! this crate stays dependency-light so it builds fast and embeds anywhere.

pub mod delegation;
pub mod flow;
pub mod signers;

use flow_encoding::typed_data_hash;
use serde_json::{Map, Value};
use sha3::{Digest, Keccak256};

pub fn keccak256(data: &[u8]) -> [u8; 32] {
    let mut h = Keccak256::new();
    h.update(data);
    h.finalize().into()
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn unhex(s: &str) -> Result<Vec<u8>, String> {
    let h = s.strip_prefix("0x").ok_or("0x prefix required")?;
    (0..h.len() / 2)
        .map(|i| u8::from_str_radix(&h[i * 2..i * 2 + 2], 16).map_err(|_| "bad hex".to_string()))
        .collect()
}

/* ------------------------------ CREATE2 ------------------------------ */

/// The canonical CREATE2 factory every stack deployment uses.
pub const CANONICAL_CREATE2_FACTORY: &str = "0x4e59b44847b379578588920cA78FbF26c0B4956C";

/// CREATE2 address: keccak256(0xff ‖ deployer ‖ salt ‖ keccak(initcode))[12..].
pub fn precompute_create2_address(deployer: &str, salt: &str, init_code: &str) -> Result<String, String> {
    let d = unhex(deployer)?;
    if d.len() != 20 {
        return Err("deployer width".into());
    }
    let s = unhex(salt)?;
    if s.len() != 32 {
        return Err("salt width".into());
    }
    let ic = unhex(init_code)?;
    let mut pre = vec![0xff];
    pre.extend(d);
    pre.extend(s);
    pre.extend(keccak256(&ic));
    let h = keccak256(&pre);
    Ok(format!("0x{}", hex(&h[12..])))
}

/// The canonical factory's `deploy(bytes)` calldata: salt ‖ initCode.
pub fn deploy_call(salt: &str, init_code: &str) -> Result<String, String> {
    let s = unhex(salt)?;
    if s.len() != 32 {
        return Err("salt width".into());
    }
    let ic = unhex(init_code)?;
    let mut out = s;
    out.extend(ic);
    Ok(format!("0x{}", hex(&out)))
}

/* ---------------------------- multicall3 ---------------------------- */

pub struct Call3 {
    pub target: String,
    pub allow_failure: bool,
    pub call_data: String,
}

/// aggregate3((address,bool,bytes)[]) calldata (selector 0x82ad56cb).
/// NOTE: tuple-in-array encoding — each tuple's calldata offset is relative
/// to the START OF THAT TUPLE (96 = its 3-word head), so tails interleave
/// per tuple rather than concatenating at the end.
pub fn encode_aggregate3(calls: &[Call3]) -> Result<String, String> {
    let mut out = vec![0x82, 0xad, 0x56, 0xcb];
    out.extend(word(32)); // head: offset to the array
    out.extend(word(calls.len() as u64));
    // array of dynamic tuples: offset table (relative to the offsets region),
    // then the tuples, each with its own internal calldata tail
    let tuple_size = |c: &Call3| -> Result<usize, String> {
        let data = unhex(&c.call_data)?;
        Ok(4 * 32 + pad32(&data).len())
    };
    let mut offset = 32 * calls.len();
    let mut tuples = vec![];
    for c in calls {
        out.extend(word(offset as u64));
        offset += tuple_size(c)?;
        let mut t = vec![];
        let mut tw = vec![0u8; 12];
        tw.extend(unhex(&c.target)?);
        t.extend(tw);
        t.extend(word(if c.allow_failure { 1 } else { 0 }));
        t.extend(word(96)); // tuple-internal: calldata tail after 3 head words
        let data = unhex(&c.call_data)?;
        t.extend(word(data.len() as u64));
        t.extend(pad32(&data));
        tuples.extend(t);
    }
    out.extend(tuples);
    Ok(format!("0x{}", hex(&out)))
}

fn word(v: u64) -> Vec<u8> {
    let mut w = vec![0u8; 32];
    w[24..].copy_from_slice(&v.to_be_bytes());
    w
}

fn pad32(d: &[u8]) -> Vec<u8> {
    let mut o = d.to_vec();
    let p = (32 - d.len() % 32) % 32;
    o.extend(std::iter::repeat(0u8).take(p));
    o
}

/* ------------------------- donation receipts ------------------------- */

fn transfer_topic() -> [u8; 32] {
    keccak256(b"Transfer(address,address,uint256)")
}

pub struct DonationQuery<'a> {
    pub token: &'a str,
    pub to: &'a str,
    pub min_amount: u128,
}

pub struct DonationMatch {
    pub found: bool,
    pub total: u128,
    pub log_indexes: Vec<usize>,
}

/// Wrapper-hash donation verification: scan receipt logs for Transfer legs
/// to `to` in `token` at any call depth (receipts are flat).
pub fn find_donation_in_receipt(receipt: &Value, q: &DonationQuery) -> Result<DonationMatch, String> {
    let token = q.token.to_lowercase();
    let to_padded = format!("0x{:0>64}", q.to.to_lowercase().trim_start_matches("0x"));
    let topic = format!("0x{}", hex(&transfer_topic()));
    let mut total: u128 = 0;
    let mut idx = vec![];
    for (i, log) in receipt["logs"].as_array().ok_or("receipt.logs")?.iter().enumerate() {
        if log["address"].as_str().unwrap_or("").to_lowercase() != token {
            continue;
        }
        let topics = log["topics"].as_array().ok_or("topics")?;
        if topics.len() < 3 {
            continue;
        }
        if topics[0].as_str().unwrap_or("").to_lowercase() != topic {
            continue;
        }
        if topics[2].as_str().unwrap_or("").to_lowercase() != to_padded {
            continue;
        }
        let data = log["data"].as_str().unwrap_or("0x");
        let v = u128::from_str_radix(data.trim_start_matches("0x").trim_start_matches('0'), 16).unwrap_or(0);
        if v == 0 {
            continue;
        }
        idx.push(i);
        total += v;
    }
    Ok(DonationMatch { found: total >= q.min_amount, total, log_indexes: idx })
}

/* ---------------------------- typed data ---------------------------- */

/// EIP-712 digest over concrete values (types table + domain + message).
pub fn typed_data_digest(domain: &Value, types: &Value, primary_type: &str, message: &Value) -> Result<[u8; 32], String> {
    let types = types.as_object().ok_or("types must be an object")? as &Map<String, Value>;
    typed_data_hash(domain, types, primary_type, message)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vectors() -> Value {
        serde_json::from_str(include_str!("../vectors/contract-api.json")).unwrap()
    }

    #[test]
    fn create2_golden_vector() {
        let v = &vectors()["create2"];
        let got = precompute_create2_address(
            v["deployer"].as_str().unwrap(),
            v["salt"].as_str().unwrap(),
            v["initCode"].as_str().unwrap(),
        )
        .unwrap();
        assert_eq!(got.to_lowercase(), v["expected"].as_str().unwrap().to_lowercase());
    }

    #[test]
    fn deploy_call_matches() {
        let v = &vectors()["deployCall"];
        let got = deploy_call(v["salt"].as_str().unwrap(), v["initCode"].as_str().unwrap()).unwrap();
        assert_eq!(got.to_lowercase(), v["data"].as_str().unwrap().to_lowercase());
    }

    #[test]
    fn aggregate3_matches_ethers() {
        let v = &vectors()["multicall3"];
        let calls = vec![
            Call3 { target: "0x2222222222222222222222222222222222222222".into(), allow_failure: true, call_data: "0xdeadbeef".into() },
            Call3 { target: "0x3333333333333333333333333333333333333333".into(), allow_failure: false, call_data: "0x".into() },
        ];
        let got = encode_aggregate3(&calls).unwrap();
        assert_eq!(got.to_lowercase(), v["encoded"].as_str().unwrap().to_lowercase());
    }

    #[test]
    fn auth_digests_match_ethers() {
        let v = &vectors()["auth712"];
        let t = &v["types"];
        let primary = t.as_object().unwrap().keys().next().unwrap().clone();
        let got = match typed_data_digest(&v["domain"], t, &primary, &v["message"]) {
            Ok(g) => g,
            Err(e) => panic!("digest error: {e}"),
        };
        assert_eq!(format!("0x{}", hex(&got)), v["digest"].as_str().unwrap().to_lowercase());
        let a = &v["approve"];
        let got2 = typed_data_digest(&a["domain"], &a["types"], a["primaryType"].as_str().unwrap(), &a["message"]).unwrap();
        assert_eq!(format!("0x{}", hex(&got2)), a["digest"].as_str().unwrap().to_lowercase());
    }

    #[test]
    fn donation_vector_parity() {
        let v = &vectors()["donation"];
        for q in v["queries"].as_array().unwrap() {
            let query = &q["query"];
            let exp = &q["expect"];
            let got = find_donation_in_receipt(
                &v["receipt"],
                &DonationQuery {
                    token: query["token"].as_str().unwrap(),
                    to: query["to"].as_str().unwrap(),
                    min_amount: match &query["minAmount"] {
                        Value::Number(n) => n.as_u64().unwrap() as u128,
                        Value::String(s) => s.parse().unwrap(),
                        _ => panic!("bad minAmount"),
                    },
                },
            )
            .unwrap();
            assert_eq!(got.found, exp["found"].as_bool().unwrap());
            assert_eq!(got.total, exp["total"].as_str().unwrap().parse::<u128>().unwrap());
            let want: Vec<usize> = exp["logIndexes"].as_array().unwrap().iter().map(|x| x.as_u64().unwrap() as usize).collect();
            assert_eq!(got.log_indexes, want);
        }
    }
}
