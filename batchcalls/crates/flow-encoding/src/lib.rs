//! GKE1 flow encoding (Rust): types, validator, and the encoder. The
//! validator and placeholder grammar pin against the VENDORED spec
//! (`utils/encoding/spec/gke1.json`); the encoder is differential-pinned
//! against the TS encoder's battery (`spec/encode-battery.json`).
//!
//! Interim: canonical_json/keccak come from flow-inflate; the flow-inflate
//! dependency inverts later (this crate becomes the shared codec home).

use flow_inflate::{canonical_json, keccak256};
use serde_json::{Map, Value};

pub use flow_inflate::{checksum_address, selector_of};

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

/* ------------------------------ placeholders ------------------------------ */

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Placeholder {
    Me,
    Amount(Option<String>),
    Sig(usize),
    Deadline(u64),
    NonceBytes32,
    StepTx(usize),
}

pub fn is_placeholder(s: &str) -> bool {
    if !(s.starts_with('<') && s.ends_with('>')) {
        return false;
    }
    let inner = &s[1..s.len() - 1];
    let (kind, _) = inner.split_once(':').unwrap_or((inner, ""));
    matches!(kind, "me" | "amount" | "sig" | "deadline" | "nonce" | "step")
}

pub fn parse_placeholder(s: &str) -> Result<Placeholder, String> {
    if !is_placeholder(s) {
        // is_placeholder accepts the KIND; full parse validates the params
        if s.starts_with('<') && s.ends_with('>') {
            let inner = &s[1..s.len() - 1];
            let kind = inner.split(':').next().unwrap();
            if !matches!(kind, "me" | "amount" | "sig" | "deadline" | "nonce" | "step") {
                return Err(format!("unknown placeholder kind: {s}"));
            }
        } else {
            return Err(format!("malformed placeholder: {s}"));
        }
    }
    let inner = &s[1..s.len() - 1];
    let (kind, param) = inner.split_once(':').unwrap_or((inner, ""));
    match kind {
        "me" => {
            if !param.is_empty() {
                return Err("<me> takes no parameter".into());
            }
            Ok(Placeholder::Me)
        }
        "amount" => Ok(Placeholder::Amount(if param.is_empty() { None } else { Some(param.into()) })),
        "sig" => {
            let n: usize = param.parse().map_err(|_| format!("bad sig step: {param}"))?;
            Ok(Placeholder::Sig(n))
        }
        "deadline" => {
            let n: u64 = param.parse().map_err(|_| format!("bad deadline: {param}"))?;
            if n == 0 {
                return Err("deadline needs positive seconds".into());
            }
            Ok(Placeholder::Deadline(n))
        }
        "nonce" => {
            if param != "bytes32" {
                return Err(format!("<nonce:…> only supports bytes32, got {param}"));
            }
            Ok(Placeholder::NonceBytes32)
        }
        "step" => {
            let (n, suffix) = param.split_once('.').ok_or("step needs N.tx")?;
            if suffix != "tx" {
                return Err(format!("step only supports .tx, got .{suffix}"));
            }
            let n: usize = n.parse().map_err(|_| format!("bad step: {n}"))?;
            Ok(Placeholder::StepTx(n))
        }
        other => Err(format!("unknown placeholder kind: {other}")),
    }
}

/* ------------------------------- validation ------------------------------- */

fn has_embedded(s: &str) -> bool {
    // any <…> token that is not a full placeholder
    if let (Some(a), Some(b)) = (s.find('<'), s.find('>')) {
        if a < b {
            if is_placeholder(s) {
                return false;
            }
            return true;
        }
    }
    false
}

pub fn validate_expr(e: &Value, path: &str) -> Result<(), String> {
    match e {
        Value::String(s) => {
            if is_placeholder(s) {
                parse_placeholder(s).map(|_| ())
            } else if has_embedded(s) {
                Err(format!("{path}: placeholder embedded in a longer string is forbidden"))
            } else {
                Ok(())
            }
        }
        Value::Number(_) | Value::Bool(_) | Value::Null => Ok(()),
        Value::Array(a) => a.iter().enumerate().try_for_each(|(i, v)| validate_expr(v, &format!("{path}[{i}]"))),
        Value::Object(o) => {
            if let Some(b) = o.get("$bytes") {
                let b = b.as_str().ok_or_else(|| format!("{path}.$bytes: not a string"))?;
                if !b.starts_with("0x") || b.len() % 2 != 0 || !b[2..].chars().all(|c| c.is_ascii_hexdigit()) {
                    return Err(format!("{path}.$bytes: must be even-length 0x hex"));
                }
                return Ok(());
            }
            if let Some(parts) = o.get("$concat") {
                let parts = parts.as_array().ok_or_else(|| format!("{path}.$concat: needs an array"))?;
                if parts.is_empty() {
                    return Err(format!("{path}.$concat: needs a non-empty array"));
                }
                return parts
                    .iter()
                    .enumerate()
                    .try_for_each(|(i, p)| validate_expr(p, &format!("{path}.$concat[{i}]")));
            }
            if let Some(u) = o.get("$uint") {
                return validate_expr(u, &format!("{path}.$uint"));
            }
            if let Some(sig) = o.get("$abi") {
                let sig = sig.as_str().ok_or_else(|| format!("{path}.$abi: not a string"))?;
                validate_abi_sig(sig, path)?;
                let args = o.get("args").and_then(Value::as_array).ok_or_else(|| format!("{path}.$abi: args must be an array"))?;
                return args.iter().enumerate().try_for_each(|(i, a)| {
                    if let Value::Object(_) = a {
                        if a.as_object().unwrap().keys().any(|k| k.starts_with('$')) {
                            return validate_expr(a, &format!("{path}.$abi.args[{i}]"));
                        }
                        return validate_struct(a, &format!("{path}.$abi.args[{i}]"));
                    }
                    validate_expr(a, &format!("{path}.$abi.args[{i}]"))
                });
            }
            if let Some(td) = o.get("$712") {
                let msg = td.get("message").ok_or_else(|| format!("{path}.$712: needs message"))?;
                return validate_struct(msg, &format!("{path}.$712.message"));
            }
            Err(format!("{path}: unknown node shape (keys: {})", o.keys().map(|k| k.as_str()).collect::<Vec<_>>().join(", ")))
        }
    }
}

fn validate_struct(v: &Value, path: &str) -> Result<(), String> {
    match v {
        Value::Object(o) if !o.keys().any(|k| k.starts_with('$')) => {
            for (k, sub) in o {
                validate_struct(sub, &format!("{path}.{k}"))?;
            }
            Ok(())
        }
        Value::Array(a) => a.iter().enumerate().try_for_each(|(i, x)| validate_struct(x, &format!("{path}[{i}]"))),
        _ => validate_expr(v, path),
    }
}

fn validate_abi_sig(sig: &str, path: &str) -> Result<(), String> {
    let open = sig.find('(').ok_or_else(|| format!("{path}.$abi: must be name(types)"))?;
    if !sig.ends_with(')') {
        return Err(format!("{path}.$abi: must end with )"));
    }
    let name = &sig[..open];
    if name.is_empty() || !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '$') {
        return Err(format!("{path}.$abi: bad function name"));
    }
    if sig.starts_with("constructor") {
        return Ok(()); // bytecode-composition use: exempt
    }
    let params = &sig[open + 1..sig.len() - 1];
    for part in split_top(params) {
        validate_named_tuples(&part, path)?;
    }
    Ok(())
}

/// tuple components must be NAMED (ethers object encoding)
fn validate_named_tuples(ty: &str, path: &str) -> Result<(), String> {
    let t = ty.trim();
    if t.starts_with('(') {
        // find the matching close paren of the leading tuple
        let mut depth = 0i32;
        let mut close = 0usize;
        for (i, c) in t.char_indices() {
            match c {
                '(' => depth += 1,
                ')' => {
                    depth -= 1;
                    if depth == 0 {
                        close = i;
                        break;
                    }
                }
                _ => {}
            }
        }
        let inner = &t[1..close];
        // nested tuple text without a name: if the inner starts with '(',
        // it's an unnamed tuple component — reject.
        for part in split_top(inner) {
            let p = part.trim();
            if p.starts_with('(') {
                return Err(format!("{path}.$abi: tuple components must be named (ethers object encoding)"));
            }
            // component = "type name"; if the component is a bare known type with
            // no name it has no space — then the tuple component is unnamed.
            if !p.contains(' ') {
                return Err(format!("{path}.$abi: tuple components must be named (ethers object encoding)"));
            }
        }
    }
    Ok(())
}

pub fn split_top(params: &str) -> Vec<String> {
    if params.trim().is_empty() {
        return vec![];
    }
    let mut out = vec![];
    let mut depth = 0i32;
    let mut cur = String::new();
    for c in params.chars() {
        match c {
            '(' | '[' => {
                depth += 1;
                cur.push(c);
            }
            ')' | ']' => {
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

/* -------------------------------- encoding -------------------------------- */

pub struct EncodingContext {
    pub me: String,
    pub amounts: Map<String, Value>,
    pub signatures: Map<String, Value>,
    pub now: u64,
}

impl EncodingContext {
    pub fn from_json(v: &Value) -> Self {
        let o = v.as_object().unwrap();
        Self {
            me: o["me"].as_str().unwrap().to_string(),
            amounts: o["amounts"].as_object().unwrap().clone(),
            signatures: o["signatures"].as_object().unwrap().clone(),
            now: o["now"].as_u64().unwrap(),
        }
    }
}

fn dec_word(s: &str) -> Result<Vec<u8>, String> {
    let mut word = vec![0u8; 32];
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
    Ok(word)
}

fn hex_bytes(s: &str) -> Result<Vec<u8>, String> {
    let h = s.strip_prefix("0x").ok_or_else(|| format!("needs 0x: {s}"))?;
    if h.len() % 2 != 0 {
        return Err(format!("odd hex: {s}"));
    }
    (0..h.len() / 2)
        .map(|i| u8::from_str_radix(&h[i * 2..i * 2 + 2], 16).map_err(|_| format!("bad hex: {s}")))
        .collect()
}

fn pad32(data: &[u8]) -> Vec<u8> {
    let mut out = data.to_vec();
    let pad = (32 - data.len() % 32) % 32;
    out.extend(std::iter::repeat(0u8).take(pad));
    out
}

fn resolve_scalar(v: &Value, ctx: &EncodingContext) -> Result<String, String> {
    match v {
        Value::String(s) => {
            if is_placeholder(s) {
                match parse_placeholder(s)? {
                    Placeholder::Me => Ok(ctx.me.clone()),
                    Placeholder::Amount(label) => {
                        let key = label.unwrap_or_default();
                        let a = ctx.amounts.get(&key).ok_or_else(|| format!("no amount for {key}"))?;
                        Ok(match a {
                            Value::String(x) => x.clone(),
                            other => other.to_string(),
                        })
                    }
                    Placeholder::Sig(n) => {
                        let sig = ctx.signatures.get(&n.to_string()).ok_or_else(|| format!("no signature from step {n}"))?;
                        Ok(sig.as_str().unwrap().to_string())
                    }
                    Placeholder::Deadline(secs) => Ok((ctx.now + secs).to_string()),
                    Placeholder::NonceBytes32 => Err("<nonce:bytes32> needs runtime randomness (host-injected)".into()),
                    Placeholder::StepTx(_) => Err("<step:N.tx> is runtime-only — not resolvable at encode time".into()),
                }
            } else {
                Ok(s.clone())
            }
        }
        Value::Number(n) => Ok(n.to_string()),
        Value::Bool(b) => Ok(b.to_string()),
        _ => Err("unsupported scalar".into()),
    }
}

/// Canonical type (param names stripped, tuples recursed).
fn canonical_type(ty: &str) -> String {
    let t = ty.trim();
    if t.starts_with('(') {
        let close = t.rfind(')').unwrap();
        let inner = &t[1..close];
        let suffix = &t[close + 1..];
        let parts = split_top(inner);
        return format!("({}){}", parts.iter().map(|p| canonical_type(p)).collect::<Vec<_>>().join(","), suffix);
    }
    t.split(' ').next().unwrap_or(t).to_string()
}

/// The EIP selector sighash: name(canonical-types)
pub fn sighash_of(sig: &str) -> String {
    let open = sig.find('(').unwrap();
    let name = &sig[..open];
    let params = &sig[open + 1..sig.len() - 1];
    let parts = split_top(params);
    format!(
        "{}({})",
        name,
        parts.iter().map(|p| canonical_type(p)).collect::<Vec<_>>().join(",")
    )
}

fn base_type(ty: &str) -> &str {
    if ty.starts_with('(') {
        ty // tuple types contain spaces; keep whole
    } else {
        ty.split(' ').next().unwrap_or(ty)
    }
}

fn is_dynamic(ty: &str) -> bool {
    let t = base_type(ty);
    t == "bytes" || t == "string" || t.contains('[')
}

fn encode_value(ty: &str, v: &Value, ctx: &EncodingContext) -> Result<Vec<u8>, String> {
    let t = base_type(ty);
    if t.starts_with('(') {
        // tuple (possibly with array suffix)
        let close = t.rfind(')').ok_or("unclosed tuple")?;
        let inner = &t[1..close];
        let comps = split_top(inner);
        let fields: Vec<(String, Value)> = if let Value::Array(arr) = v {
            comps.iter().cloned().zip(arr.iter().cloned()).collect()
        } else if let Value::Object(o) = v {
            comps
                .iter()
                .map(|c| {
                    let name = c.split(' ').nth(1).unwrap_or("");
                    (c.clone(), o.get(name).cloned().unwrap_or(Value::Null))
                })
                .collect()
        } else {
            return Err("tuple needs array or object".into());
        };
        // if the tuple itself has an array suffix, encode per-element
        if t.ends_with(']') {
            let arr = v.as_array().ok_or("tuple array needs an array")?;
            let mut heads = vec![];
            let mut tails: Vec<u8> = vec![];
            let n = arr.len();
            for elem in arr {
                let e = encode_value(&format!("({})", inner), elem, ctx)?;
                tails.extend(e);
                heads.push(());
            }
            let _ = (n, heads, tails);
            // dynamic array of tuples: treat via generic dynamic below
            // (arrays of static tuples rare in flows — handled by the vector if needed)
            return encode_array(&format!("({})", inner), arr, ctx);
        }
        let mut heads = vec![];
        let mut tails: Vec<u8> = vec![];
        let n = fields.len();
        for (cty, cv) in &fields {
            if is_dynamic(cty) {
                heads.extend(dec_word(&(32 * n + tails.len()).to_string())?);
                tails.extend(encode_value(cty, cv, ctx)?);
            } else {
                heads.extend(encode_value(cty, cv, ctx)?);
            }
        }
        heads.extend(tails);
        return Ok(heads);
    }
    if t.ends_with(']') {
        let arr = v.as_array().ok_or("array needs an array")?;
        return encode_array(&t[..t.len() - 2], arr, ctx);
    }
    if t == "bytes" {
        let raw = hex_bytes(&resolve_scalar(v, ctx)?)?;
        let mut out = dec_word(&raw.len().to_string())?;
        out.extend(pad32(&raw));
        return Ok(out);
    }
    if t == "string" {
        let raw = resolve_scalar(v, ctx)?.into_bytes();
        let mut out = dec_word(&raw.len().to_string())?;
        out.extend(pad32(&raw));
        return Ok(out);
    }
    if t == "address" {
        let raw = hex_bytes(&resolve_scalar(v, ctx)?)?;
        if raw.len() != 20 {
            return Err("address width".into());
        }
        let mut w = vec![0u8; 12];
        w.extend(raw);
        return Ok(w);
    }
    if t == "bool" {
        let b = resolve_scalar(v, ctx)?;
        let mut w = vec![0u8; 32];
        w[31] = if b == "true" { 1 } else { 0 };
        return Ok(w);
    }
    if t.starts_with("uint") || t.starts_with("int") {
        return dec_word(&resolve_scalar(v, ctx)?);
    }
    if let Some(n) = t.strip_prefix("bytes").and_then(|d| d.parse::<usize>().ok()) {
        let raw = hex_bytes(&resolve_scalar(v, ctx)?)?;
        if raw.len() != n {
            return Err(format!("bytes{n} width"));
        }
        let mut w = raw;
        w.resize(32, 0);
        return Ok(w);
    }
    Err(format!("unsupported type {t}"))
}

fn encode_array(elem_ty: &str, arr: &[Value], ctx: &EncodingContext) -> Result<Vec<u8>, String> {
    let mut out = dec_word(&arr.len().to_string())?;
    let dyn_elem = is_dynamic(elem_ty);
    if dyn_elem {
        // offsets are relative to the heads region start AFTER the length word
        let mut tails: Vec<u8> = vec![];
        let mut heads = vec![];
        for v in arr {
            heads.extend(dec_word(&(32 * arr.len() + tails.len()).to_string())?);
            tails.extend(encode_value(elem_ty, v, ctx)?);
        }
        heads.extend(tails);
        out.extend(heads);
    } else {
        for v in arr {
            out.extend(encode_value(elem_ty, v, ctx)?);
        }
    }
    Ok(out)
}

fn encode_args(types: &[String], args: &[Value], ctx: &EncodingContext) -> Result<Vec<u8>, String> {
    let n = types.len();
    let mut heads = vec![];
    let mut tails: Vec<u8> = vec![];
    for (ty, v) in types.iter().zip(args) {
        if is_dynamic(ty) {
            heads.extend(dec_word(&(32 * n + tails.len()).to_string())?);
            tails.extend(encode_value(ty, v, ctx)?);
        } else {
            heads.extend(encode_value(ty, v, ctx)?);
        }
    }
    heads.extend(tails);
    Ok(heads)
}

/* ------------------------------ EIP-712 digest ------------------------------ */

fn type_dep_list(primary: &str, types: &Map<String, Value>) -> Vec<String> {
    let mut deps = vec![];
    fn collect(ty: &str, types: &Map<String, Value>, deps: &mut Vec<String>) {
        let base = ty.trim_end_matches("[]");
        if let Some(fields) = types.get(base) {
            if !deps.contains(&base.to_string()) {
                deps.push(base.to_string());
                for f in fields.as_array().unwrap() {
                    collect(f["type"].as_str().unwrap(), types, deps);
                }
            }
        }
    }
    for f in types[primary].as_array().unwrap() {
        collect(f["type"].as_str().unwrap(), types, &mut deps);
    }
    deps.sort();
    deps.insert(0, primary.to_string());
    deps
}

fn encode_type_str(primary: &str, types: &Map<String, Value>) -> String {
    type_dep_list(primary, types)
        .iter()
        .map(|t| {
            let fields = types[t].as_array().unwrap();
            let inner = fields
                .iter()
                .map(|f| format!("{} {}", f["type"].as_str().unwrap(), f["name"].as_str().unwrap()))
                .collect::<Vec<_>>()
                .join(",");
            format!("{t}({inner})")
        })
        .collect()
}

fn is_712_dynamic_type(ty: &str) -> bool {
    ty == "string" || ty == "bytes"
}

fn hash_struct(primary: &str, value: &Value, types: &Map<String, Value>, ctx: &EncodingContext) -> Result<Vec<u8>, String> {
    let type_str = encode_type_str(primary, types);
    let typehash = keccak256(type_str.as_bytes());
    let o = value.as_object().ok_or("struct needs object")?;
    let fields = types[primary].as_array().unwrap();
    let mut out = typehash.to_vec();
    for f in fields {
        let name = f["name"].as_str().unwrap();
        let ty = f["type"].as_str().unwrap();
        let v = o.get(name).cloned().unwrap_or(Value::Null);
        if ty.ends_with("[]") {
            let elem_ty = ty.trim_end_matches("[]");
            let arr = v.as_array().ok_or("array field needs array")?;
            let mut hashes = vec![];
            for e in arr {
                hashes.extend(hash_712_field(elem_ty, e, types, ctx)?);
            }
            out.extend(keccak256(&hashes));
        } else {
            out.extend(hash_712_field(ty, &v, types, ctx)?);
        }
    }
    Ok(keccak256(&out).to_vec())
}

fn hash_712_field(ty: &str, v: &Value, types: &Map<String, Value>, ctx: &EncodingContext) -> Result<Vec<u8>, String> {
    if let Some(fields) = types.get(ty) {
        let _ = fields;
        return hash_struct(ty, v, types, ctx);
    }
    if is_712_dynamic_type(ty) {
        let s = resolve_scalar(v, ctx)?;
        let raw = if ty == "bytes" { hex_bytes(&s)? } else { s.into_bytes() };
        return Ok(keccak256(&raw).to_vec());
    }
    if ty == "address" {
        let raw = hex_bytes(&resolve_scalar(v, ctx)?)?;
        let mut w = vec![0u8; 12];
        w.extend(raw);
        return Ok(w);
    }
    if ty.starts_with("uint") || ty.starts_with("int") {
        return dec_word(&resolve_scalar(v, ctx)?);
    }
    if ty == "bool" {
        let b = resolve_scalar(v, ctx)?;
        let mut w = vec![0u8; 32];
        w[31] = if b == "true" { 1 } else { 0 };
        return Ok(w);
    }
    if let Some(n) = ty.strip_prefix("bytes").and_then(|d| d.parse::<usize>().ok()) {
        let raw = hex_bytes(&resolve_scalar(v, ctx)?)?;
        if raw.len() != n {
            return Err("bytesN width".into());
        }
        let mut w = raw;
        w.resize(32, 0);
        return Ok(w);
    }
    Err(format!("unsupported 712 type {ty}"))
}

fn domain_separator(domain: &Value, ctx: &EncodingContext) -> Result<Vec<u8>, String> {
    // ethers uses the canonical field subset in order: name, version, chainId,
    // verifyingContract, salt
    let d = domain.as_object().ok_or("domain needs object")?;
    let mut present: Vec<(&str, &str)> = vec![];
    for (name, ty) in [
        ("name", "string"),
        ("version", "string"),
        ("chainId", "uint256"),
        ("verifyingContract", "address"),
        ("salt", "bytes32"),
    ] {
        if d.get(name).is_some_and(|v| !v.is_null()) {
            present.push((name, ty));
        }
    }
    let mut type_str = String::from("EIP712Domain(");
    type_str.push_str(&present.iter().map(|(n, t)| format!("{t} {n}")).collect::<Vec<_>>().join(","));
    type_str.push(')');
    let mut out = keccak256(type_str.as_bytes()).to_vec();
    for (name, ty) in present {
        let v = d.get(name).unwrap();
        let dummy = Map::new();
        out.extend(hash_712_field(ty, v, &dummy, ctx)?);
    }
    Ok(keccak256(&out).to_vec())
}

/* --------------------------------- the API --------------------------------- */

pub fn encode_node(node: &Value, ctx: &EncodingContext) -> Result<String, String> {
    let o = node.as_object().ok_or("expected a tagged node object")?;
    if let Some(b) = o.get("$bytes") {
        return Ok(b.as_str().unwrap().to_string());
    }
    if let Some(parts) = o.get("$concat") {
        let mut out = Vec::new();
        for p in parts.as_array().unwrap() {
            out.extend(hex_bytes(&encode_node(p, ctx)?)?);
        }
        return Ok(format!("0x{}", hex(&out)));
    }
    if let Some(u) = o.get("$uint") {
        let s = match u {
            Value::Object(_) => encode_node(u, ctx)?,
            other => resolve_scalar(other, ctx)?,
        };
        let raw = if s.starts_with("0x") { hex_bytes(&s)? } else { dec_word(&s)? };
        let mut w = raw;
        w.resize(32, 0);
        return Ok(format!("0x{}", hex(&w)));
    }
    if let Some(td) = o.get("$712") {
        let td = td.as_object().unwrap();
        let types = td["types"].as_object().unwrap();
        let primary = td
            .get("primaryType")
            .and_then(Value::as_str)
            .map(|s| s.to_string())
            .unwrap_or_else(|| {
                // primary type = the one not referenced by any other
                let mut referenced = vec![];
                for (_name, fields) in types {
                    for f in fields.as_array().unwrap() {
                        let base = f["type"].as_str().unwrap().trim_end_matches("[]").to_string();
                        if types.contains_key(&base) && !referenced.contains(&base) {
                            referenced.push(base);
                        }
                    }
                }
                let cand = types.keys().find(|k| !referenced.contains(k)).unwrap();
                cand.clone()
            });
        let struct_hash = hash_struct(&primary, &td["message"], types, ctx)?;
        let ds = domain_separator(&td["domain"], ctx)?;
        let mut full = vec![0x19, 0x01];
        full.extend(ds);
        full.extend(struct_hash);
        return Ok(format!("0x{}", hex(&keccak256(&full))));
    }
    // $abi
    let method = o["$abi"].as_str().unwrap();
    let name = &method[..method.find('(').unwrap()];
    let params = &method[method.find('(').unwrap() + 1..method.len() - 1];
    let types = split_top(params);
    let args = o["args"].as_array().unwrap();
    let encoded = encode_args(&types, args, ctx)?;
    let selector = flow_inflate::keccak256(sighash_of(method).as_bytes());
    let mut out = selector[..4].to_vec();
    out.extend(encoded);
    Ok(format!("0x{}", hex(&out)))
}

/// EIP-712 typed-data digest over concrete values (placeholders error).
pub fn typed_data_hash(
    domain: &Value,
    types: &Map<String, Value>,
    primary_type: &str,
    message: &Value,
) -> Result<[u8; 32], String> {
    let ctx = EncodingContext {
        me: String::new(),
        amounts: Map::new(),
        signatures: Map::new(),
        now: 0,
    };
    let sh = hash_struct(primary_type, message, types, &ctx)?;
    let ds = domain_separator(domain, &ctx)?;
    let mut full = vec![0x19, 0x01];
    full.extend(ds);
    full.extend(sh);
    Ok(keccak256(&full))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn battery_matches_ts_encoder() {
        let raw = include_str!("../vectors/encode-battery.json");
        let vectors: Value = serde_json::from_str(raw).unwrap();
        for v in vectors.as_array().unwrap() {
            let name = v["name"].as_str().unwrap();
            let ctx = EncodingContext::from_json(&v["ctx"]);
            let got = encode_node(&v["node"], &ctx).unwrap_or_else(|e| panic!("{name}: {e}"));
            assert_eq!(got, v["expected"].as_str().unwrap(), "{name}");
        }
    }

    #[test]
    fn spec_node_examples_validate() {
        for node in [
            serde_json::json!({"$abi":"transfer(address,uint256)","args":["<me>",1]}),
            serde_json::json!({"$712":{"domain":{"name":"T"},"types":{},"primaryType":"T","message":{"who":"<me>"}}}),
            serde_json::json!({"$bytes":"0xdead"}),
            serde_json::json!({"$concat":[{"$bytes":"0x00"}]}),
            serde_json::json!({"$uint":"<amount>"}),
        ] {
            validate_expr(&node, "$").unwrap();
        }
    }

    #[test]
    fn unnamed_tuples_rejected() {
        let e = validate_expr(&serde_json::json!({"$abi":"set((address,uint256))","args":[["<me>",5]]}), "$");
        assert!(e.unwrap_err().contains("must be named"));
        validate_expr(&serde_json::json!({"$abi":"set((address who, uint256 amount))","args":[["<me>",5]]}), "$").unwrap();
    }

    #[test]
    fn constructor_exempt() {
        validate_expr(&serde_json::json!({"$abi":"constructor(address)","args":["<me>"]}), "$").unwrap();
    }
}
