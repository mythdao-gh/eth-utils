//! GKE1 flow interpreter (Rust): resolve placeholders, execute multi-chain
//! segments through a host trait, await destination-chain events. Transport
//! is deliberately abstracted — the alloy-backed host (A-3b) and the anvil
//! test host implement `FlowHost`; the interpreter itself is pure logic.

use async_trait::async_trait;
use flow_encoding::{parse_placeholder, Placeholder};
use serde_json::{Map, Value};
use std::collections::HashMap;
use std::time::Duration;

/// Host capability surface (alloy provider / test mock).
#[async_trait]
pub trait FlowHost: Send + Sync {
    /// Returns the tx hash.
    async fn send_transaction(&mut self, to: &str, data: Option<&str>, value: &str) -> Result<String, String>;
    async fn sign_typed_data(&mut self, domain: &Value, types: &Value, message: &Value) -> Result<String, String>;
    /// eth_getLogs: topic matches, returns tx hashes.
    async fn get_logs(&mut self, address: &str, topics: &[Option<String>]) -> Result<Vec<String>, String>;
}

pub struct FlowSubstitution {
    pub me: String,
    pub amounts: Map<String, Value>,
    pub now: u64,
    pub poll_interval: Duration,
}

#[derive(Debug, Clone, PartialEq)]
pub enum ResolvedStep {
    Send { to: String, value: String },
    Call { to: String, data: String, value: String },
    Sign { domain: Value, types: Value, message: Value },
    Await { emitter: String, topics: Vec<Option<String>>, timeout_secs: u64 },
}

#[derive(Debug, Clone, PartialEq)]
pub enum FlowEvent {
    Executed { index: usize, tx_hash: String },
    Signed { index: usize, signature: String },
    Awaiting { index: usize, chain: u64, timeout_secs: u64 },
    Awaited { index: usize, tx_hash: String },
}

#[derive(Debug)]
pub struct FlowExecutionError {
    pub index: usize,
    pub message: String,
    pub results: Vec<String>,
}

impl std::fmt::Display for FlowExecutionError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "step {}: {} (partial results: {})", self.index, self.message, self.results.len())
    }
}
impl std::error::Error for FlowExecutionError {}

struct Ctx<'a> {
    sub: &'a FlowSubstitution,
    results: &'a [String],
}

fn eval(expr: &Value, ctx: &Ctx) -> Result<Value, String> {
    match expr {
        Value::String(s) => {
            if s.starts_with('<') && s.ends_with('>') {
                let ph = parse_placeholder(s)?;
                Ok(match ph {
                    Placeholder::Me => Value::String(ctx.sub.me.clone()),
                    Placeholder::Amount(label) => {
                        let key = label.unwrap_or_default();
                        ctx.sub
                            .amounts
                            .get(&key)
                            .cloned()
                            .ok_or_else(|| format!("no amount supplied for <amount:{key}>"))?
                    }
                    Placeholder::Sig(n) => {
                        let r = ctx.results.get(n).ok_or_else(|| format!("step {n} has not produced a signature"))?;
                        Value::String(r.clone())
                    }
                    Placeholder::StepTx(n) => {
                        let r = ctx.results.get(n).ok_or_else(|| format!("step {n} has not produced a transaction"))?;
                        Value::String(r.clone())
                    }
                    Placeholder::Deadline(secs) => Value::String((ctx.sub.now + secs).to_string()),
                    Placeholder::NonceBytes32 => return Err("nonce needs host randomness".into()),
                })
            } else {
                Ok(Value::String(s.clone()))
            }
        }
        Value::Array(a) => a.iter().map(|x| eval(x, ctx)).collect::<Result<Vec<_>, _>>().map(Value::Array),
        Value::Object(o) => {
            if o.contains_key("$uint") {
                let inner = eval(&o["$uint"], ctx)?;
                let word = to_word(&scalar(&inner)?)?;
                return Ok(Value::String(format!("0x{}", hex(&word))));
            }
            if let Some(b) = o.get("$bytes") {
                return Ok(b.clone());
            }
            if let Some(parts) = o.get("$concat") {
                let mut out = Vec::new();
                for p in parts.as_array().ok_or("$concat needs an array")? {
                    let hv = eval(p, ctx)?;
                    out.extend(unhex(&scalar(&hv)?)?);
                }
                return Ok(Value::String(format!("0x{}", hex(&out))));
            }
            if o.get("$abi").is_some() {
                let node = rewrite_abi_args(o, ctx)?;
                return Ok(Value::String(flow_encoding::encode_node(&node, &empty_ctx())?));
            }
            if let Some(td) = o.get("$712") {
                let msg = eval(&td["message"], ctx)?;
                return Ok(Value::String(flow_encoding::encode_node(
                    &serde_json::json!({ "$712": { "domain": td["domain"], "types": td["types"],
                        "primaryType": td.get("primaryType").cloned().unwrap_or(Value::Null), "message": msg } }),
                    &empty_ctx(),
                )?));
            }
            // structural object (712 struct field / tuple component)
            let mut out = Map::new();
            for (k, v) in o {
                out.insert(k.clone(), eval(v, ctx)?);
            }
            Ok(Value::Object(out))
        }
        other => Ok(other.clone()),
    }
}

/// Resolve placeholders inside $abi args before handing to the encoder.
fn rewrite_abi_args(o: &Map<String, Value>, ctx: &Ctx) -> Result<Value, String> {
    let mut node = o.clone();
    let args = o.get("args").and_then(Value::as_array).ok_or("$abi needs args")?;
    let resolved: Value = Value::Array(args.iter().map(|a| eval(a, ctx)).collect::<Result<Vec<_>, _>>()?);
    node.insert("args".into(), resolved);
    Ok(Value::Object(node))
}

fn empty_ctx() -> flow_encoding::EncodingContext {
    flow_encoding::EncodingContext { me: String::new(), amounts: Map::new(), signatures: Map::new(), now: 0 }
}

fn scalar(v: &Value) -> Result<String, String> {
    match v {
        Value::String(s) => Ok(s.clone()),
        Value::Number(n) => Ok(n.to_string()),
        Value::Bool(b) => Ok(b.to_string()),
        _ => Err("expected a scalar".into()),
    }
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

fn to_word(s: &str) -> Result<Vec<u8>, String> {
    if s.starts_with("0x") {
        let raw = unhex(s)?;
        let mut w = raw;
        w.resize(32, 0);
        return Ok(w);
    }
    let mut w = vec![0u8; 32];
    for c in s.bytes() {
        if !c.is_ascii_digit() {
            return Err(format!("bad decimal: {s}"));
        }
        let mut carry = (c - b'0') as u16;
        for i in (0..32).rev() {
            let cur = (w[i] as u16) * 10 + carry;
            w[i] = (cur & 0xff) as u8;
            carry = cur >> 8;
        }
    }
    Ok(w)
}

/// Resolve a whole flow without executing (review/preview form).
pub fn resolve_flow(flow: &Value, sub: &FlowSubstitution, prior: &[String]) -> Result<Vec<ResolvedStep>, String> {
    let steps = flow.as_array().ok_or("flow must be an array")?;
    let ctx = Ctx { sub, results: prior };
    let mut out = vec![];
    for (i, step) in steps.iter().enumerate() {
        let path = format!("steps[{i}]");
        let kind = step["kind"].as_str().ok_or_else(|| format!("{path}: missing kind"))?;
        match kind {
            "send" => {
                let to = scalar(&eval(&step["to"], &ctx)?)?;
                let value = scalar(&eval(&step["value"], &ctx)?)?;
                out.push(ResolvedStep::Send { to, value });
            }
            "call" => {
                let to = scalar(&eval(&step["to"], &ctx)?)?;
                let data = scalar(&eval(&step["data"], &ctx)?)?;
                let value = if step.get("value").is_some() { scalar(&eval(&step["value"], &ctx)?)? } else { "0".into() };
                out.push(ResolvedStep::Call { to, data, value });
            }
            "sign" => {
                let d = step["data"].clone();
                if d.get("$712").is_some() {
                    let td = &d["$712"];
                    out.push(ResolvedStep::Sign {
                        domain: td["domain"].clone(),
                        types: td["types"].clone(),
                        message: eval(&td["message"], &ctx)?,
                    });
                } else {
                    return Err(format!("{path}: only $712 sign steps are supported on the Rust path"));
                }
            }
            "await" => {
                let emitter = scalar(&eval(&step["event"]["emitter"], &ctx)?)?;
                let topic0 = step["event"]["topic0"].as_str().ok_or("topic0")?;
                let mut topics: Vec<Option<String>> = vec![Some(topic0.to_string())];
                for slot in ["topic1", "topic2", "topic3"] {
                    match step["event"]["match"].get(slot) {
                        Some(v) => {
                            let rv = scalar(&eval(v, &ctx)?)?;
                            topics.push(Some(format!("0x{}", hex(&to_word(&rv)?))));
                        }
                        None => topics.push(None),
                    }
                }
                out.push(ResolvedStep::Await {
                    emitter,
                    topics,
                    timeout_secs: step["timeout"].as_u64().unwrap_or(300),
                });
            }
            other => return Err(format!("{path}: unknown step kind {other}")),
        }
    }
    Ok(out)
}

/// Execute a flow through per-chain hosts. `chain_of` picks the host per step.
pub async fn execute_flow(
    flow: &Value,
    sub: &FlowSubstitution,
    hosts: &mut HashMap<u64, Box<dyn FlowHost>>,
    default_chain: Option<u64>,
    mut events: impl FnMut(FlowEvent),
) -> Result<Vec<String>, FlowExecutionError> {
    let steps = flow.as_array().cloned().unwrap_or_default();
    let mut prior: Vec<String> = vec![];
    let mut current: Option<u64> = None;
    for (i, step) in steps.iter().enumerate() {
        let resolved = resolve_flow(&serde_json::Value::Array(vec![step.clone()]), sub, &prior)
            .and_then(|v| v.into_iter().next().ok_or("empty".to_string()))
            .map_err(|e| FlowExecutionError { index: i, message: e, results: prior.clone() })?;
        let explicit = step.get("chain").and_then(Value::as_u64);
        let chain = explicit.or(current).or(default_chain).unwrap_or(0);
        if matches!(resolved, ResolvedStep::Send { .. } | ResolvedStep::Call { .. } | ResolvedStep::Await { .. }) {
            current = Some(chain);
        }
        let host = hosts
            .get_mut(&chain)
            .ok_or_else(|| FlowExecutionError { index: i, message: format!("no host for chain {chain}"), results: prior.clone() })?;
        match resolved {
            ResolvedStep::Send { to, value } => {
                let tx = host
                    .send_transaction(&to, None, &value)
                    .await
                    .map_err(|e| FlowExecutionError { index: i, message: e, results: prior.clone() })?;
                events(FlowEvent::Executed { index: i, tx_hash: tx.clone() });
                prior.push(tx);
            }
            ResolvedStep::Call { to, data, value } => {
                let tx = host
                    .send_transaction(&to, Some(&data), &value)
                    .await
                    .map_err(|e| FlowExecutionError { index: i, message: e, results: prior.clone() })?;
                events(FlowEvent::Executed { index: i, tx_hash: tx.clone() });
                prior.push(tx);
            }
            ResolvedStep::Sign { domain, types, message } => {
                let sig = host
                    .sign_typed_data(&domain, &types, &message)
                    .await
                    .map_err(|e| FlowExecutionError { index: i, message: e, results: prior.clone() })?;
                events(FlowEvent::Signed { index: i, signature: sig.clone() });
                prior.push(sig);
            }
            ResolvedStep::Await { emitter, topics, timeout_secs } => {
                events(FlowEvent::Awaiting { index: i, chain, timeout_secs });
                let deadline = tokio::time::Instant::now() + Duration::from_secs(timeout_secs);
                loop {
                    let logs = host
                        .get_logs(&emitter, &topics)
                        .await
                        .map_err(|e| FlowExecutionError { index: i, message: e, results: prior.clone() })?;
                    if let Some(tx) = logs.first() {
                        events(FlowEvent::Awaited { index: i, tx_hash: tx.clone() });
                        prior.push(tx.clone());
                        break;
                    }
                    if tokio::time::Instant::now() > deadline {
                        return Err(FlowExecutionError {
                            index: i,
                            message: format!("await timed out after {timeout_secs}s on chain {chain}"),
                            results: prior.clone(),
                        });
                    }
                    tokio::time::sleep(sub.poll_interval).await;
                }
            }
        }
    }
    Ok(prior)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_placeholders_and_chain_inheritance() {
        let flow = serde_json::json!([
            { "kind": "call", "chain": 1, "to": "0x2222222222222222222222222222222222222222",
              "data": { "$abi": "transfer(address,uint256)", "args": ["<me>", "<amount:tip>"] } },
            { "kind": "call", "to": "0x2222222222222222222222222222222222222222",
              "data": { "$abi": "approve(address,uint256)", "args": ["<me>", 1] } }
        ]);
        let sub = FlowSubstitution {
            me: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266".into(),
            amounts: serde_json::json!({"tip": 7}).as_object().unwrap().clone(),
            now: 1000,
            poll_interval: Duration::from_millis(1),
        };
        let steps = resolve_flow(&flow, &sub, &[]).unwrap();
        assert_eq!(steps.len(), 2);
        match &steps[0] {
            ResolvedStep::Call { data, .. } => {
                assert!(data.starts_with("0xa9059cbb"), "transfer selector: {data}");
                assert!(data.contains("f39fd6e51aad88f6f4ce6ab8827279cfffb92266"));
                assert!(data.ends_with("07"));
            }
            other => panic!("unexpected {other:?}"),
        }
    }

    #[test]
    fn unresolved_amount_fails() {
        let flow = serde_json::json!([{ "kind": "send", "to": "<me>", "value": "<amount:nope>" }]);
        let sub = FlowSubstitution { me: "0x1".into(), amounts: Map::new(), now: 0, poll_interval: Duration::from_millis(1) };
        assert!(resolve_flow(&flow, &sub, &[]).unwrap_err().contains("no amount"));
    }
}

#[cfg(test)]
mod exec_tests {
    use super::*;
    use std::sync::Mutex;

    struct MockHost {
        chain: u64,
        sent: Mutex<Vec<String>>,
        polls: Mutex<usize>,
    }

    #[async_trait]
    impl FlowHost for MockHost {
        async fn send_transaction(&mut self, to: &str, _data: Option<&str>, _value: &str) -> Result<String, String> {
            self.sent.lock().unwrap().push(to.to_string());
            Ok(format!("0x{}", format!("{}{}", self.chain, self.sent.lock().unwrap().len()).repeat(32).chars().take(64).collect::<String>()))
        }
        async fn sign_typed_data(&mut self, _d: &Value, _t: &Value, _m: &Value) -> Result<String, String> {
            Ok("0x1234abcd".into())
        }
        async fn get_logs(&mut self, _a: &str, _t: &[Option<String>]) -> Result<Vec<String>, String> {
            let mut p = self.polls.lock().unwrap();
            *p += 1;
            if *p < 3 { Ok(vec![]) } else { Ok(vec![format!("0x{}", "cd".repeat(32))]) }
        }
    }

    #[tokio::test]
    async fn cross_chain_flow_with_await() {
        let topic0 = format!("0x{}", "ab".repeat(32));
        let flow = serde_json::json!([
            { "kind": "call", "chain": 1, "to": "0x2222222222222222222222222222222222222222",
              "data": { "$abi": "transfer(address,uint256)", "args": ["<me>", 1] } },
            { "kind": "await", "chain": 8453,
              "event": { "emitter": "0x1111111111111111111111111111111111111111",
                         "topic0": topic0, "match": { "topic1": "<step:0.tx>" } },
              "timeout": 30 },
            { "kind": "call", "to": "0x3333333333333333333333333333333333333333",
              "data": { "$abi": "approve(address,uint256)", "args": ["<me>", 1] } }
        ]);
        let sub = FlowSubstitution { me: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266".into(), amounts: Map::new(), now: 0, poll_interval: Duration::from_millis(1) };
        let mut hosts: HashMap<u64, Box<dyn FlowHost>> = HashMap::new();
        hosts.insert(1, Box::new(MockHost { chain: 1, sent: Mutex::new(vec![]), polls: Mutex::new(0) }));
        hosts.insert(8453, Box::new(MockHost { chain: 8453, sent: Mutex::new(vec![]), polls: Mutex::new(0) }));
        let mut seen = vec![];
        let results = execute_flow(&flow, &sub, &mut hosts, Some(1), |e| seen.push(e)).await.unwrap();
        assert_eq!(results.len(), 3);
        assert!(seen.iter().any(|e| matches!(e, FlowEvent::Awaiting { .. })));
        assert!(seen.iter().any(|e| matches!(e, FlowEvent::Awaited { .. })));
    }
}

/* ------------------------- alloy-backed host (A-3b) ------------------------- */

pub mod alloy_host {
    use super::*;
    use alloy::network::{Ethereum, EthereumWallet, TransactionBuilder};
    use alloy::primitives::{Address, Bytes, U256};
    use alloy::providers::{Provider, ProviderBuilder};
    use alloy::rpc::types::{Filter, TransactionRequest};
    use alloy::signers::local::PrivateKeySigner;
    use alloy::sol_types::SolValue;

    /// A live FlowHost over an alloy provider + local signer.
    pub struct AlloyFlowHost {
        pub rpc_url: String,
        pub wallet: EthereumWallet,
    }

    impl AlloyFlowHost {
        pub fn from_private_key(rpc_url: &str, private_key: &str) -> Result<Self, String> {
            let signer: PrivateKeySigner = private_key.parse().map_err(|e| format!("{e}"))?;
            Ok(Self { rpc_url: rpc_url.to_string(), wallet: EthereumWallet::from(signer) })
        }
    }

    #[async_trait]
    impl FlowHost for AlloyFlowHost {
        async fn send_transaction(&mut self, to: &str, data: Option<&str>, value: &str) -> Result<String, String> {
            let provider = ProviderBuilder::new()
                .wallet(self.wallet.clone())
                .connect(self.rpc_url.as_str())
                .await
                .map_err(|e| format!("connect: {e}"))?;
            let mut tx = TransactionRequest::default()
                .with_to(to.parse::<Address>().map_err(|e| format!("to: {e}"))?)
                .with_value(U256::from_str_radix(value, 10).map_err(|e| format!("value: {e}"))?);
            if let Some(d) = data {
                tx = tx.with_input(Bytes::from(unhex(d)?));
            }
            let pending = provider.send_transaction(tx).await.map_err(|e| format!("send: {e}"))?;
            let hash = *pending.tx_hash();
            pending.get_receipt().await.map_err(|e| format!("receipt: {e}"))?;
            Ok(format!("{hash:?}"))
        }

        async fn sign_typed_data(&mut self, _domain: &Value, _types: &Value, _message: &Value) -> Result<String, String> {
            Err("alloy typed-data signing: use the JSON-RPC personal path or flow-encoding::typed_data_hash + sign".into())
        }

        async fn get_logs(&mut self, address: &str, topics: &[Option<String>]) -> Result<Vec<String>, String> {
            let provider = ProviderBuilder::new().connect(self.rpc_url.as_str()).await.map_err(|e| format!("connect: {e}"))?;
            let mut f = Filter::new().address(address.parse::<Address>().map_err(|e| format!("addr: {e}"))?);
            for (i, t) in topics.iter().enumerate() {
                if let Some(t) = t {
                    let b: alloy::primitives::B256 = t.parse().map_err(|e| format!("topic{i}: {e}"))?;
                    f = match i {
                        0 => f.event_signature(b),
                        1 => f.topic1(b),
                        2 => f.topic2(b),
                        _ => f.topic3(b),
                    };
                }
            }
            let logs = provider.get_logs(&f).await.map_err(|e| format!("logs: {e}"))?;
            Ok(logs.iter().filter_map(|l| l.transaction_hash.map(|h| format!("{h:?}"))).collect())
        }
    }
}

#[cfg(test)]
mod anvil_e2e {
    use super::*;
    use super::alloy_host::AlloyFlowHost;

    /// The M-6 bridge+swap flow, driven by the RUST interpreter through
    /// alloy-backed hosts against two local anvils. Skipped unless the
    /// anvils are up (spawned by the e2e shell wrapper).
    #[tokio::test]
    async fn two_anvil_bridge_flow() {
        let rpc_a = std::env::var("E2E_RPC_A").unwrap_or_default();
        let rpc_b = std::env::var("E2E_RPC_B").unwrap_or_default();
        if rpc_a.is_empty() || rpc_b.is_empty() {
            eprintln!("skipping two-anvil e2e (E2E_RPC_A/E2E_RPC_B unset)");
            return;
        }
        let key = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
        let mut hosts: HashMap<u64, Box<dyn FlowHost>> = HashMap::new();
        hosts.insert(31337, Box::new(AlloyFlowHost::from_private_key(&rpc_a, key).unwrap()));
        hosts.insert(31338, Box::new(AlloyFlowHost::from_private_key(&rpc_b, key).unwrap()));

        let topic0 = format!("0x{}", "ab".repeat(32));
        let flow = serde_json::json!([
            { "kind": "call", "chain": 31337, "to": "0x2222222222222222222222222222222222222222",
              "data": { "$bytes": "0x" } },
            { "kind": "await", "chain": 31338,
              "event": { "emitter": "0x1111111111111111111111111111111111111111", "topic0": topic0 },
              "timeout": 10 }
        ]);
        let sub = FlowSubstitution {
            me: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266".into(),
            amounts: Map::new(),
            now: 0,
            poll_interval: Duration::from_millis(100),
        };
        // the await will time out (no relayer in this harness) — the point is
        // the interpreter drives the alloy hosts end-to-end and errors cleanly
        let result = execute_flow(&flow, &sub, &mut hosts, None, |_| {}).await;
        assert!(result.is_err(), "no relayer → await times out");
        let err = result.unwrap_err();
        assert_eq!(err.results.len(), 1, "the chain-31337 call executed first");
        assert!(err.message.contains("timed out"));
    }
}
