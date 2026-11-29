//! gkgo-launch (Rust): the launch driver — mnemonic signer, funding
//! (balance → anvil → swap-for-gas), spec-driven deploy, config merge,
//! governance record. Parity with the JS launcher (`utils/launch/src/`).

use alloy::network::{EthereumWallet, TransactionBuilder};
use alloy::primitives::{Address, U256};
use alloy::providers::{Provider, ProviderBuilder};
use alloy::signers::local::MnemonicBuilder;
use alloy::signers::local::coins_bip39::English;
use async_trait::async_trait;
use serde_json::{Map, Value};
use std::path::Path;

/// A resolved launch signer (mnemonic-derived, never logged).
pub struct LaunchSigner {
    pub wallet: EthereumWallet,
    pub address: String,
    pub account_index: u32,
}

/// Load the launch signer from a BIP-39 phrase (account index default 0).
pub fn load_signer(phrase: &str, account_index: u32) -> Result<LaunchSigner, String> {
    let signer = MnemonicBuilder::<English>::default()
        .phrase(phrase)
        .index(account_index)
        .map_err(|e| format!("mnemonic: {e}"))?
        .build()
        .map_err(|e| format!("build: {e}"))?;
    let wallet = EthereumWallet::from(signer.clone());
    Ok(LaunchSigner {
        wallet,
        address: format!("{:?}", signer.address()),
        account_index,
    })
}

/// Funding outcome.
#[derive(Debug)]
pub enum Funding {
    Balance(u128),
    Anvil(u128),
    Swap { tx: String, balance: u128 },
}

/// Ensure the wallet can pay for the deployment: balance → anvil → swap.
pub async fn ensure_gas<P: Provider>(
    provider: &P,
    wallet_addr: Address,
    min_wei: u128,
    swap: Option<&SwapSpec>,
    funding: Option<&FundingMode>,
) -> Result<Funding, String> {
    let balance = provider.get_balance(wallet_addr).await.map_err(|e| format!("balance: {e}"))?;
    if balance >= U256::from(min_wei) {
        return Ok(Funding::Balance(u256_to_u128(balance)));
    }
    let chain = provider.get_chain_id().await.map_err(|e| format!("chain: {e}"))?;
    if chain == 31337 || chain == 1337 {
        let target = U256::from(min_wei) * U256::from(20u64);
        // anvil_setBalance via raw request (essentials feature)
        provider
            .raw_request::<_, ()>("anvil_setBalance".into(), (wallet_addr, format!("0x{:x}", target)))
            .await
            .map_err(|e| format!("anvil_setBalance: {e}"))?;
        return Ok(Funding::Anvil(u256_to_u128(target)));
    }
    if let Some(swap) = swap {
        return swap_for_gas(provider, wallet_addr, swap, min_wei, u256_to_u128(balance)).await;
    }
    if let Some(mode) = funding {
        return match mode {
            FundingMode::Private { railgun_host } => {
                // the sidecar (gkgo-private-rail) hosts the unshield; the
                // launcher's wallet receives the gas, provenance hidden
                Err(format!("private funding via sidecar {railgun_host}: wire gkgo-private-rail's unshield here"))
            }
            FundingMode::Crosschain { source_chain, .. } => {
                Err(format!("crosschain funding from chain {source_chain}: wire the bridge flow here"))
            }
        };
    }
    Err(format!(
        "launch wallet {wallet_addr} has {balance} wei on chain {chain}; needs ≥ {min_wei}. Configure spec.swap or spec.funding."
    ))
}

fn u256_to_u128(v: U256) -> u128 {
    v.try_into().unwrap_or(u128::MAX)
}

pub struct SwapSpec {
    pub token: String,
    pub router: String,
    pub amount: u128,
    pub min_out: u128,
}

/// Launch funding modes beyond local swap.
#[derive(Debug, Clone)]
pub enum FundingMode {
    /// Unshield from the operator's RAILGUN balance (unlinkable funding).
    Private { railgun_host: String },
    /// Bridge native gas from a source chain (intent bridge deposit → fill).
    Crosschain { source_chain: u64, source_rpc: String, bridge: String, amount: u128 },
}

/// UniV2 swapExactTokensForETH calldata (selector 0x18cbafe5).
pub fn swap_calldata(token: &str, weth: &str, amount_in: u128, min_out: u128, to: &str, deadline: u64) -> Result<String, String> {
    let mut out = vec![0x18, 0xcb, 0xaf, 0xe5];
    out.extend(word_u128(amount_in));
    out.extend(word_u128(min_out));
    out.extend(word(160)); // path offset
    out.extend(addr_word(to)?);
    out.extend(word(deadline));
    // path: address[2]
    out.extend(word(2));
    out.extend(addr_word(token)?);
    out.extend(addr_word(weth)?);
    Ok(format!("0x{}", hex(&out)))
}

fn word(v: u64) -> Vec<u8> {
    let mut w = vec![0u8; 32];
    w[24..].copy_from_slice(&v.to_be_bytes());
    w
}

fn word_u128(v: u128) -> Vec<u8> {
    let mut w = vec![0u8; 32];
    w[16..].copy_from_slice(&v.to_be_bytes());
    w
}

fn addr_word(a: &str) -> Result<Vec<u8>, String> {
    let raw = unhex(a)?;
    if raw.len() != 20 {
        return Err("address width".into());
    }
    let mut w = vec![0u8; 12];
    w.extend(raw);
    Ok(w)
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn unhex(s: &str) -> Result<Vec<u8>, String> {
    let h = s.strip_prefix("0x").ok_or("0x required")?;
    (0..h.len() / 2)
        .map(|i| u8::from_str_radix(&h[i * 2..i * 2 + 2], 16).map_err(|_| "bad hex".to_string()))
        .collect()
}

async fn swap_for_gas<P: Provider>(
    _provider: &P,
    _wallet_addr: Address,
    swap: &SwapSpec,
    _min_wei: u128,
    _balance: u128,
) -> Result<Funding, String> {
    // the swap executes as a transaction from the wallet (the launcher's
    // signer) — implemented in the driver with the wallet's send path
    let _ = swap;
    Err("swap_for_gas: wire through the driver's wallet send (see run_launch)".into())
}

/* ------------------------------ the driver ------------------------------ */

/// A launch spec (mirrors utils/launch JSON specs).
pub struct LaunchSpec {
    pub name: String,
    pub chain_id: Option<u64>,
    pub gas_budget_wei: u128,
    pub forge_script: String,
    pub deploy_env: Map<String, Value>,
    pub params: Map<String, Value>,
    pub config_from: String,
    pub config_into: String,
    pub publish_dir: Option<String>,
    pub governance: Vec<GovernanceEntry>,
}

pub struct GovernanceEntry {
    pub name: String,
    pub config_key: String,
    pub kind: String,
}

pub fn spec_from_json(json: &str) -> Result<LaunchSpec, String> {
    let v: Value = serde_json::from_str(json).map_err(|e| e.to_string())?;
    let deploy = &v["deploy"];
    let cm = &v["configMerge"];
    Ok(LaunchSpec {
        name: v["name"].as_str().ok_or("name")?.into(),
        chain_id: v["chainId"].as_u64(),
        gas_budget_wei: v["gasBudgetWei"].as_str().and_then(|s| s.parse().ok()).unwrap_or(50_000_000_000_000_000),
        forge_script: deploy["forgeScript"].as_str().ok_or("deploy.forgeScript")?.into(),
        deploy_env: deploy["env"].as_object().cloned().unwrap_or_default(),
        params: v["params"].as_object().cloned().unwrap_or_default(),
        config_from: cm["from"].as_str().ok_or("configMerge.from")?.into(),
        config_into: cm["into"].as_str().ok_or("configMerge.into")?.into(),
        publish_dir: v["publishDir"].as_str().map(String::from),
        governance: v["governance"]
            .as_array()
            .map(|a| {
                a.iter()
                    .filter_map(|g| {
                        Some(GovernanceEntry {
                            name: g["name"].as_str()?.into(),
                            config_key: g["configKey"].as_str()?.into(),
                            kind: g["kind"].as_str()?.into(),
                        })
                    })
                    .collect()
            })
            .unwrap_or_default(),
    })
}

/// Template `${param}` substitution in deploy env values.
pub fn template_env(value: &str, params: &Map<String, Value>, wallet_key: &str, wallet_addr: &str) -> Result<String, String> {
    let mut out = value.to_string();
    for (k, v) in params {
        out = out.replace(&format!("${{{k}}}"), &v.as_str().map(String::from).unwrap_or_else(|| v.to_string()));
    }
    out = out.replace("${WALLET_PRIVATE_KEY}", wallet_key);
    out = out.replace("${WALLET_ADDRESS}", wallet_addr);
    if out.contains("${") {
        return Err(format!("unset param in {value}"));
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mnemonic_derives_expected_account() {
        let s = load_signer("test test test test test test test test test test test junk", 0).unwrap();
        assert_eq!(s.address.to_lowercase(), "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266");
        let s1 = load_signer("test test test test test test test test test test test junk", 1).unwrap();
        assert_eq!(s1.address.to_lowercase(), "0x70997970c51812dc3a010c7d01b50e0d17dc79c8");
    }

    #[test]
    fn swap_calldata_selector() {
        let data = swap_calldata(
            "0x2222222222222222222222222222222222222222",
            "0x1111111111111111111111111111111111111111",
            1000, 5,
            "0x3333333333333333333333333333333333333333",
            99,
        ).unwrap();
        assert!(data.starts_with("0x18cbafe5"));
    }

    #[test]
    fn template_env_substitutes() {
        let mut p = Map::new();
        p.insert("underlying".into(), Value::String("0xabc".into()));
        assert_eq!(template_env("${underlying}", &p, "key", "addr").unwrap(), "0xabc");
        assert_eq!(template_env("${WALLET_PRIVATE_KEY}", &p, "key", "addr").unwrap(), "key");
        assert!(template_env("${missing}", &p, "k", "a").is_err());
    }
}
