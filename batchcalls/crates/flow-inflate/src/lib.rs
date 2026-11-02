//! GKE1 → GKE1-I inflator (Rust). Byte-identical to the TypeScript
//! inflator in `utils/encoding/src/inflate.ts` — the differential gate in
//! `tests/differential.rs` pins canonical JSON and source hashes against
//! TS-generated golden vectors.

use serde_json::{Map, Value};
use sha3::{Digest, Keccak256};

pub fn keccak256(data: &[u8]) -> [u8; 32] {
    let mut h = Keccak256::new();
    h.update(data);
    h.finalize().into()
}

/// Deterministic JSON: object keys sorted recursively (matches the TS
/// canonicalJson; JSON has no bigint — flows arrive as pure JSON).
pub fn canonical_json(v: &Value) -> String {
    match v {
        Value::Null => "null".into(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => n.to_string(),
        Value::String(s) => serde_json::to_string(s).unwrap(),
        Value::Array(a) => {
            format!("[{}]", a.iter().map(canonical_json).collect::<Vec<_>>().join(","))
        }
        Value::Object(o) => {
            let mut keys: Vec<&String> = o.keys().collect();
            keys.sort();
            let body = keys
                .iter()
                .map(|k| format!("{}:{}", serde_json::to_string(k).unwrap(), canonical_json(&o[*k])))
                .collect::<Vec<_>>()
                .join(",");
            format!("{{{}}}", body)
        }
    }
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{:02x}", x)).collect()
}

/// EIP-55 checksum address rendering (matches ethers getAddress).
pub fn checksum_address(addr: &[u8; 20]) -> String {
    let lower = hex(addr);
    let hash = hex(&keccak256(lower.as_bytes()));
    let mut out = String::with_capacity(42);
    out.push_str("0x");
    for (i, c) in lower.chars().enumerate() {
        let nibble = u8::from_str_radix(&hash[i..i + 1], 16).unwrap();
        if c.is_ascii_alphabetic() && nibble >= 8 {
            out.push(c.to_ascii_uppercase());
        } else {
            out.push(c);
        }
    }
    out
}

/* ------------------------- ABI minimal codec ------------------------- */

/// Split a top-level comma-separated type list (no tuple nesting in GKE1 v1).
fn split_types(params: &str) -> Vec<String> {
    if params.trim().is_empty() {
        return vec![];
    }
    let mut out = vec![];
    let mut depth = 0i32;
    let mut cur = String::new();
    for c in params.chars() {
        match c {
            '(' | '[' if !cur.ends_with(']') || c == '(' => {
                if c == '(' {
                    depth += 1;
                }
                cur.push(c);
            }
            ')' => {
                depth -= 1;
                cur.push(c);
            }
            ',' if depth == 0 => {
                out.push(cur.trim().to_string());
                cur.clear();
            }
            _ => cur.push(c),
        }
    }
    if !cur.trim().is_empty() {
        out.push(cur.trim().to_string());
    }
    out
}

fn is_dynamic(ty: &str) -> bool {
    ty == "bytes" || ty == "string" || ty.ends_with("[]") || ty.contains("](")
}

/// Decode a single 32-byte word as a static type, rendered like ethers.
fn decode_static(ty: &str, word: &[u8]) -> Result<Value, String> {
    if word.len() != 32 {
        return Err("short word".into());
    }
    if ty == "address" {
        let mut a = [0u8; 20];
        a.copy_from_slice(&word[12..]);
        return Ok(Value::String(checksum_address(&a)));
    }
    if ty.starts_with("uint") || ty.starts_with("int") {
        // big-endian decimal
        let mut num = String::new();
        let mut rem: Vec<u8> = word.to_vec();
        loop {
            let mut q: Vec<u8> = vec![];
            let mut r: u16 = 0;
            for b in &rem {
                let cur = (r << 8) | *b as u16;
                q.push((cur / 10) as u8);
                r = cur % 10;
            }
            num.insert(0, char::from_digit(r as u32, 10).unwrap());
            while q.first() == Some(&0) {
                q.remove(0);
            }
            if q.is_empty() {
                break;
            }
            rem = q;
        }
        return Ok(Value::String(num));
    }
    if ty == "bool" {
        return Ok(Value::String(if word[31] == 1 { "true" } else { "false" }.into()));
    }
    if let Some(n) = ty.strip_prefix("bytes").and_then(|d| d.parse::<usize>().ok()) {
        return Ok(Value::String(format!("0x{}", hex(&word[..n]))));
    }
    Err(format!("unsupported static type {ty}"))
}

fn decode_dyn_bytes(data: &[u8], off: usize) -> Result<Value, String> {
    if off + 32 > data.len() {
        return Err("bad offset".into());
    }
    let len = usize::from_str_radix(&hex(&data[off + 24..off + 32]), 16).map_err(|_| "len")?;
    let start = off + 32;
    if start + len > data.len() {
        return Err("short data".into());
    }
    Ok(Value::String(format!("0x{}", hex(&data[start..start + len]))))
}

/// Decode calldata args (after the 4-byte selector) per the type list.
pub fn decode_args(types: &[String], data: &[u8]) -> Result<Vec<Value>, String> {
    let mut heads = vec![];
    let mut off = 0;
    for ty in types {
        if off + 32 > data.len() {
            return Err(format!("truncated args (need {}, have {})", types.len(), data.len() / 32));
        }
        if is_dynamic(ty) {
            let rel = usize::from_str_radix(&hex(&data[off + 24..off + 32]), 16).map_err(|_| "off")?;
            heads.push(decode_dyn_bytes(data, rel)?);
        } else {
            heads.push(decode_static(ty, &data[off..off + 32])?);
        }
        off += 32;
    }
    Ok(heads)
}

/// selector = keccak256(sighash)[..4], 0x-prefixed.
pub fn selector_of(sighash: &str) -> String {
    format!("0x{}", &hex(&keccak256(sighash.as_bytes()))[..8])
}

/* ------------------------- curated registry -------------------------- */

/// (full fragment with names) — must mirror encoding/src/inflate.ts.
const REGISTRY: &[&str] = &[
    "function transfer(address to, uint256 value)",
    "function transferFrom(address from, address to, uint256 value)",
    "function approve(address spender, uint256 value)",
    "function transferWithAuthorization(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, bytes signature)",
    "function receiveWithAuthorization(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, bytes signature)",
    "function approveWithAuthorization(address owner, address spender, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, bytes signature)",
    "function cancelAuthorization(address authorizer, bytes32 nonce)",
    "function runBatch(bytes program)",
    "function runBatchWithAuthorization(bytes program, address authorizer, uint256 validAfter, uint256 validBefore, bytes32 nonce, bytes signature)",
];

struct Frag {
    sighash: String,     // name(types)
    arg_types_full: Vec<String>, // "address to" — ethers format("full")
    arg_types_bare: Vec<String>,
}

fn parse_frag(s: &str) -> Frag {
    let s = s.strip_prefix("function ").unwrap_or(s);
    let open = s.find('(').unwrap();
    let name = &s[..open];
    let params = &s[open + 1..s.len() - 1];
    let full = split_types(params);
    let bare = full
        .iter()
        .map(|t| t.split_once(' ').map(|(a, _)| a.to_string()).unwrap_or_else(|| t.clone()))
        .collect::<Vec<_>>();
    Frag {
        sighash: format!("{}({})", name, bare.join(",")),
        arg_types_full: full,
        arg_types_bare: bare,
    }
}

fn registry_find(selector: &str) -> Option<Frag> {
    for f in REGISTRY {
        let frag = parse_frag(f);
        if selector_of(&frag.sighash) == selector.to_lowercase() {
            return Some(frag);
        }
    }
    None
}

/* ------------------------------ inflate ------------------------------ */

fn err(path: &str, msg: &str) -> String {
    format!("{path}: {msg}")
}

fn is_placeholder_str(s: &str) -> bool {
    s.starts_with('<') && s.ends_with('>') && s.len() > 2
}

fn str_of(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        other => canonical_json(other),
    }
}

fn arg_value(v: &Value) -> Value {
    // Placeholders and scalars pass through; node shapes stringify canonically.
    v.clone()
}

fn inflate_data(data: &Value, path: &str) -> Result<Value, String> {
    if let Some(b) = data.get("$bytes").and_then(Value::as_str) {
        let selector = b.get(..10).unwrap_or("").to_lowercase();
        let frag = registry_find(&selector).ok_or_else(|| {
            err(
                path,
                &format!("opaque bytecode — selector {selector} is not in the curated registry; cannot inflate (must-review flows forbid opaque calldata)"),
            )
        })?;
        let raw = (0..(b.len() - 2) / 2)
            .map(|i| u8::from_str_radix(&b[2 + i * 2..4 + i * 2], 16).unwrap())
            .collect::<Vec<u8>>();
        let decoded = decode_args(&frag.arg_types_bare, &raw[4..])?;
        let args: Vec<Value> = frag
            .arg_types_full
            .iter()
            .zip(decoded)
            .map(|(t, v)| {
                let mut o = Map::new();
                o.insert("type".into(), Value::String(t.clone()));
                o.insert("value".into(), arg_value(&v));
                Value::Object(o)
            })
            .collect();
        let mut o = Map::new();
        o.insert("method".into(), Value::String(frag.sighash.clone()));
        o.insert("selector".into(), Value::String(selector));
        o.insert("args".into(), Value::Array(args));
        return Ok(Value::Object(o));
    }
    if let (Some(sig), Some(args)) = (data.get("$abi").and_then(Value::as_str), data.get("args")) {
        let frag = parse_frag(sig);
        let args = args
            .as_array()
            .ok_or_else(|| err(path, "$abi args must be an array"))?;
        if args.len() != frag.arg_types_bare.len() {
            return Err(err(path, "arg count mismatch"));
        }
        let out_args: Vec<Value> = frag
            .arg_types_bare
            .iter()
            .zip(args)
            .map(|(t, v)| {
                let mut o = Map::new();
                o.insert("type".into(), Value::String(t.clone()));
                o.insert("value".into(), arg_value(v));
                Value::Object(o)
            })
            .collect();
        let mut o = Map::new();
        o.insert("method".into(), Value::String(frag.sighash.clone()));
        o.insert("selector".into(), Value::String(selector_of(&frag.sighash)));
        o.insert("args".into(), Value::Array(out_args));
        return Ok(Value::Object(o));
    }
    if data.get("$concat").is_some() {
        return Err(err(path, "$concat cannot inflate — compose via $abi args instead"));
    }
    Err(err(path, "call data must be a $abi node or a registry-decodable $bytes blob"))
}

/// Inflate a flow (JSON) to GKE1-I. Assumes the flow has passed validation.
pub fn inflate_flow(flow: &Value) -> Result<Value, String> {
    let steps = flow.as_array().ok_or("flow must be an array")?;
    let source_hash = format!("0x{}", hex(&keccak256(canonical_json(&Value::Array(steps.clone())).as_bytes())));
    let mut out_steps = vec![];
    for (i, step) in steps.iter().enumerate() {
        let path = format!("steps[{i}]");
        let kind = step.get("kind").and_then(Value::as_str).ok_or_else(|| err(&path, "missing kind"))?;
        let mut o = Map::new();
        match kind {
            "send" => {
                o.insert("kind".into(), "send".into());
                o.insert("to".into(), step["to"].clone());
                o.insert("value".into(), step["value"].clone());
                if let Some(c) = step.get("chain") { o.insert("chainId".into(), c.clone()); }
            }
            "sign" => {
                let td = step["data"].get("$712").ok_or_else(|| {
                    err(&path, "only $712 sign steps inflate (personal_sign messages are opaque)")
                })?;
                o.insert("kind".into(), "sign".into());
                o.insert("typedData".into(), td.clone());
                if let Some(c) = step.get("chain") { o.insert("chainId".into(), c.clone()); }
            }
            "call" => {
                let d = inflate_data(&step["data"], &format!("{path}.data"))?;
                o.insert("kind".into(), "call".into());
                o.insert("to".into(), step["to"].clone());
                let dm = d.as_object().unwrap();
                o.insert("method".into(), dm["method"].clone());
                o.insert("selector".into(), dm["selector"].clone());
                o.insert("args".into(), dm["args"].clone());
                if let Some(v) = step.get("value") {
                    o.insert("value".into(), v.clone());
                }
                if let Some(c) = step.get("chain") { o.insert("chainId".into(), c.clone()); }
            }
            "await" => {
                let ev = &step["event"];
                o.insert("kind".into(), "await".into());
                o.insert("emitter".into(), ev["emitter"].clone());
                o.insert("topic0".into(), ev["topic0"].clone());
                let args: Vec<Value> = ev
                    .get("match")
                    .and_then(Value::as_object)
                    .map(|m| {
                        let mut pairs: Vec<(&String, &Value)> = m.iter().collect();
                        pairs.sort_by(|a, b| a.0.cmp(b.0));
                        pairs
                            .into_iter()
                            .map(|(k, v)| {
                                let mut ao = Map::new();
                                ao.insert("type".into(), Value::String(k.clone()));
                                ao.insert("value".into(), v.clone());
                                Value::Object(ao)
                            })
                            .collect()
                    })
                    .unwrap_or_default();
                o.insert("args".into(), Value::Array(args));
                if let Some(t) = step.get("timeout") { o.insert("timeout".into(), t.clone()); }
                if let Some(c) = step.get("chain") { o.insert("chainId".into(), c.clone()); }
            }
            other => return Err(err(&path, &format!("unknown step kind {other}"))),
        }
        out_steps.push(Value::Object(o));
    }
    let mut out = Map::new();
    out.insert("format".into(), "GKE1-I".into());
    out.insert("version".into(), Value::from(1));
    out.insert("steps".into(), Value::Array(out_steps));
    out.insert("sourceHash".into(), Value::String(source_hash));
    Ok(Value::Object(out))
}

/// The signable EIP-712 message (matches inflatedFlowMessage in TS).
pub fn inflated_flow_message(inflated: &Value) -> Value {
    let strv = |v: &Value| -> String {
        match v {
            Value::String(s) => s.clone(),
            Value::Null => String::new(),
            other => canonical_json(other),
        }
    };
    let steps = inflated["steps"].as_array().unwrap();
    let msg_steps: Vec<Value> = steps
        .iter()
        .map(|s| {
            let kind = s["kind"].as_str().unwrap();
            let mut o = Map::new();
            let chain_id = s.get("chainId").and_then(Value::as_u64).unwrap_or(0);
            match kind {
                "call" => {
                    o.insert("kind".into(), "call".into());
                    o.insert("to".into(), strv(&s["to"]).into());
                    o.insert("method".into(), s["method"].clone());
                    o.insert(
                        "value".into(),
                        s.get("value").map(|v| strv(v)).unwrap_or_else(|| "0".into()).into(),
                    );
                    o.insert("chainId".into(), Value::from(chain_id));
                    let args = s["args"]
                        .as_array()
                        .unwrap()
                        .iter()
                        .map(|a| {
                            let mut ao = Map::new();
                            ao.insert("abiType".into(), a["type"].clone());
                            ao.insert("value".into(), strv(&a["value"]).into());
                            Value::Object(ao)
                        })
                        .collect();
                    o.insert("args".into(), Value::Array(args));
                }
                "send" => {
                    o.insert("kind".into(), "send".into());
                    o.insert("to".into(), strv(&s["to"]).into());
                    o.insert("method".into(), "".into());
                    o.insert("value".into(), strv(&s["value"]).into());
                    o.insert("chainId".into(), Value::from(chain_id));
                    o.insert("args".into(), Value::Array(vec![]));
                }
                "await" => {
                    o.insert("kind".into(), "await".into());
                    o.insert("to".into(), strv(&s["emitter"]).into());
                    o.insert("method".into(), s["topic0"].clone());
                    o.insert(
                        "value".into(),
                        s.get("timeout").map(|v| strv(v)).unwrap_or_default().into(),
                    );
                    o.insert("chainId".into(), Value::from(chain_id));
                    let args = s["args"]
                        .as_array()
                        .unwrap()
                        .iter()
                        .map(|a| {
                            let mut ao = Map::new();
                            ao.insert("abiType".into(), a["type"].clone());
                            ao.insert("value".into(), strv(&a["value"]).into());
                            Value::Object(ao)
                        })
                        .collect();
                    o.insert("args".into(), Value::Array(args));
                }
                _ => {
                    let h = format!(
                        "0x{}",
                        hex(&keccak256(canonical_json(&s["typedData"]).as_bytes()))
                    );
                    o.insert("kind".into(), "sign".into());
                    o.insert("to".into(), "".into());
                    o.insert("method".into(), "".into());
                    o.insert("value".into(), h.into());
                    o.insert("chainId".into(), Value::from(chain_id));
                    o.insert("args".into(), Value::Array(vec![]));
                }
            }
            Value::Object(o)
        })
        .collect();
    let mut o = Map::new();
    o.insert("sourceHash".into(), inflated["sourceHash"].clone());
    o.insert("steps".into(), Value::Array(msg_steps));
    Value::Object(o)
}

#[allow(dead_code)]
fn assert_no_unresolved_placeholder(_v: &Value) {}
// (placeholder lint lives in the TS validator; flows here arrive validated)

#[cfg(test)]
mod unit {
    use super::*;

    #[test]
    fn canonical_sorts_keys() {
        let v = serde_json::json!({"b":1,"a":{"d":2,"c":3}});
        assert_eq!(canonical_json(&v), r#"{"a":{"c":3,"d":2},"b":1}"#);
    }

    #[test]
    fn checksum_matches_eip55() {
        let addr: [u8; 20] = [0x22; 20];
        assert_eq!(checksum_address(&addr), "0x2222222222222222222222222222222222222222");
    }

    #[test]
    fn selector_vector() {
        assert_eq!(selector_of("transfer(address,uint256)"), "0xa9059cbb");
    }
}

/* ------------------------------ deflate ------------------------------ */
// Guest-side deflator: reconstruct the executable calls from inflated
// steps. Pure computation — runs natively, or inside a risc0/Steel guest
// where the journaled calls are proof-bound to the reviewed document.

/// One deflated executable step.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DeflatedCall {
    pub to: String,
    pub data: Vec<u8>,
    pub value: String, // decimal wei
}

fn parse_hex(s: &str) -> Result<Vec<u8>, String> {
    let h = s.strip_prefix("0x").unwrap_or(s);
    if h.len() % 2 != 0 {
        return Err(format!("odd hex: {s}"));
    }
    (0..h.len() / 2)
        .map(|i| u8::from_str_radix(&h[i * 2..i * 2 + 2], 16).map_err(|_| "bad hex".to_string()))
        .collect()
}

fn parse_uint_dec(s: &str) -> Result<Vec<u8>, String> {
    // decimal string -> 32-byte big-endian word
    if s.starts_with('<') {
        return Err(format!("PlaceholderNotBindable: {s}"));
    }
    let mut word = [0u8; 32];
    for c in s.bytes() {
        if !c.is_ascii_digit() {
            return Err(format!("bad decimal: {s}"));
        }
        let d = c - b'0';
        let mut carry = d as u16;
        for i in (0..32).rev() {
            let cur = (word[i] as u16) * 10 + carry;
            word[i] = (cur & 0xff) as u8;
            carry = cur >> 8;
        }
        if carry != 0 {
            return Err(format!("uint256 overflow: {s}"));
        }
    }
    Ok(word.to_vec())
}

fn encode_static(ty: &str, val: &Value, me: &str) -> Result<Vec<u8>, String> {
    let v = str_of(val);
    if ty == "address" {
        let a = if v == "<me>" {
            me.to_string()
        } else {
            if v.starts_with('<') {
                return Err(format!("PlaceholderNotBindable: {v}"));
            }
            v
        };
        let raw = parse_hex(&a)?;
        if raw.len() != 20 {
            return Err(format!("address needs 20 bytes: {a}"));
        }
        let mut w = vec![0u8; 12];
        w.extend(raw);
        return Ok(w);
    }
    if ty.starts_with("uint") {
        return parse_uint_dec(&v);
    }
    if ty == "bool" {
        return Ok(match v.as_str() {
            "true" => [0u8; 31].into_iter().chain([1u8]).collect(),
            "false" => vec![0u8; 32],
            _ => return Err(format!("bad bool: {v}")),
        });
    }
    if let Some(n) = ty.strip_prefix("bytes").and_then(|d| d.parse::<usize>().ok()) {
        let raw = parse_hex(&v)?;
        if raw.len() != n || !(1..=32).contains(&n) {
            return Err(format!("bytes{n} width mismatch"));
        }
        let mut w = raw;
        w.resize(32, 0);
        return Ok(w);
    }
    Err(format!("unsupported type {ty}"))
}

fn encode_dynamic_tail(ty: &str, val: &Value) -> Result<Vec<u8>, String> {
    let v = str_of(val);
    if v.starts_with('<') {
        return Err(format!("PlaceholderNotBindable: {v}"));
    }
    let raw = if ty == "bytes" {
        parse_hex(&v)?
    } else if ty == "string" {
        v.as_bytes().to_vec()
    } else {
        return Err(format!("unsupported dynamic type {ty}"));
    };
    let mut out = parse_uint_dec(&raw.len().to_string())?;
    out.extend_from_slice(&raw);
    let pad = (32 - raw.len() % 32) % 32;
    out.extend(std::iter::repeat(0u8).take(pad));
    Ok(out)
}

/// Deflate inflated steps (JSON, from `inflate_flow`) into raw calls.
/// `me` binds the `<me>` placeholder (the verified signer on-chain).
/// Legacy single-chain form: no chain filtering.
pub fn deflate_steps(steps: &[Value], me: &str) -> Result<Vec<Option<DeflatedCall>>, String> {
    deflate_steps_for_chain(steps, 0, me)
}

/// Chain-filtered deflate: steps whose chainId is neither 0 nor `chain`
/// are skipped (None) — the per-chain segment execution rule.
pub fn deflate_steps_for_chain(
    steps: &[Value],
    chain: u64,
    me: &str,
) -> Result<Vec<Option<DeflatedCall>>, String> {
    let mut out = vec![];
    for (i, s) in steps.iter().enumerate() {
        let path = format!("steps[{i}]");
        let kind = s["kind"].as_str().ok_or_else(|| format!("{path}: missing kind"))?;
        let step_chain = s.get("chainId").and_then(Value::as_u64).unwrap_or(0);
        if step_chain != 0 && chain != 0 && step_chain != chain {
            out.push(None);
            continue;
        }
        match kind {
            "sign" | "await" => out.push(None),
            "send" => {
                let to = str_of(&s["to"]);
                let to = if to == "<me>" { me.to_string() } else { to };
                out.push(Some(DeflatedCall {
                    to,
                    data: vec![],
                    value: str_of(&s["value"]),
                }));
            }
            "call" => {
                let to = str_of(&s["to"]);
                let to = if to == "<me>" { me.to_string() } else { to };
                let method = s["method"].as_str().ok_or_else(|| format!("{path}: missing method"))?;
                let mut data = parse_hex(&selector_of(method))?;
                let args = s["args"].as_array().ok_or_else(|| format!("{path}: args"))?;
                let n = args.len();
                let mut heads = Vec::new();
                let mut tails: Vec<u8> = Vec::new();
                for a in args {
                    let ty = a["abiType"]
                        .as_str()
                        .or_else(|| a["type"].as_str())
                        .ok_or_else(|| format!("{path}: arg type"))?;
                    let bare = ty.split_once(' ').map(|(b, _)| b).unwrap_or(ty);
                    if bare == "bytes" || bare == "string" {
                        let mut off = parse_uint_dec(&(32 * n + tails.len()).to_string())?;
                        heads.append(&mut off);
                        tails.extend(encode_dynamic_tail(bare, &a["value"])?);
                    } else {
                        heads.extend(encode_static(bare, &a["value"], me)?);
                    }
                }
                data.extend(heads);
                data.extend(tails);
                let value = s.get("value").map(|v| str_of(v)).unwrap_or_else(|| "0".into());
                out.push(Some(DeflatedCall { to, data, value }));
            }
            other => return Err(format!("{path}: unknown step kind {other}")),
        }
    }
    Ok(out)
}

#[cfg(test)]
mod deflate_tests {
    use super::*;

    #[test]
    fn deflate_matches_ts_and_solidity_vector() {
        let raw = include_str!("../vectors/deflate.json");
        let v: Value = serde_json::from_str(raw).unwrap();
        let me = v["deployer"].as_str().unwrap();
        let steps: Vec<Value> = serde_json::from_str(&canonical_json(&v["steps"])).unwrap();
        let calls = deflate_steps(&steps, me).unwrap();
        let expected = v["expectedCalldata"].as_array().unwrap();
        for (i, e) in expected.iter().enumerate() {
            let got = calls[i].as_ref().unwrap();
            assert_eq!(
                format!("0x{}", hex(&got.data)),
                e.as_str().unwrap().to_lowercase(),
                "step {i} calldata"
            );
        }
        assert!(calls[3].is_none(), "sign step is skipped");
        assert_eq!(calls[2].as_ref().unwrap().value, "5");
    }

    #[test]
    fn placeholder_rejected() {
        let steps = serde_json::json!([{"kind":"call","to":"0x2222222222222222222222222222222222222222","method":"transfer(address,uint256)","value":"0","args":[{"type":"address","value":"0x3333333333333333333333333333333333333333"},{"type":"uint256","value":"<amount:tip>"}]}]);
        let e = deflate_steps(steps.as_array().unwrap(), "0x0").unwrap_err();
        assert!(e.contains("PlaceholderNotBindable"), "{e}");
    }
}

#[cfg(test)]
mod chain_filter_tests {
    use super::*;

    #[test]
    fn foreign_chain_steps_are_skipped() {
        let steps = serde_json::json!([
            {"kind":"send","to":"0x3333333333333333333333333333333333333333","value":"5","chainId":8453},
            {"kind":"send","to":"0x3333333333333333333333333333333333333333","value":"7","chainId":31337}
        ]);
        let arr = steps.as_array().unwrap();
        let got = deflate_steps_for_chain(arr, 31337, "0x0").unwrap();
        assert!(got[0].is_none(), "base step skipped on 31337");
        assert_eq!(got[1].as_ref().unwrap().value, "7");
        // chain 0 = no filtering
        let all = deflate_steps(arr, "0x0").unwrap();
        assert!(all[0].is_some() && all[1].is_some());
    }
}
