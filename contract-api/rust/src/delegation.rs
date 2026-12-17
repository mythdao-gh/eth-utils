//! ERC-7710 redemption calldata. Contexts are opaque to this encoder.
use alloy::primitives::{Bytes, B256};
use alloy::sol;
use alloy::sol_types::{SolCall, SolValue};

sol! {
    struct DelegatedCall {
        address target;
        uint256 value;
        bytes data;
    }
    function redeemDelegations(bytes[] contexts, bytes32[] modes, bytes[] executions);
}

pub struct Redemption {
    pub context: Bytes,
    pub calls: Vec<DelegatedCall>,
}

pub fn encode_redemption(items: &[Redemption]) -> Result<Bytes, &'static str> {
    if items.is_empty() {
        return Err("empty redemption");
    }
    let mut result = redeemDelegationsCall {
        contexts: vec![],
        modes: vec![],
        executions: vec![],
    };
    for item in items {
        if item.context.is_empty() || item.calls.is_empty() {
            return Err("invalid redemption");
        }
        result.contexts.push(item.context.clone());
        if let [call] = item.calls.as_slice() {
            result.modes.push(B256::ZERO);
            result.executions.push(
                (call.target, call.value, call.data.clone())
                    .abi_encode_packed()
                    .into(),
            );
        } else {
            let mut mode = [0u8; 32];
            mode[0] = 1;
            result.modes.push(mode.into());
            result.executions.push(item.calls.abi_encode().into());
        }
    }
    Ok(result.abi_encode().into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use alloy::primitives::{Address, U256};
    use serde_json::Value;

    #[test]
    fn matches_cast_single_and_batch() {
        let vector: Value =
            serde_json::from_str(include_str!("../../tests/vectors/erc7710-calldata.json"))
                .unwrap();
        let target: Address = vector["target"].as_str().unwrap().parse().unwrap();
        let context: Bytes = vector["context"].as_str().unwrap().parse().unwrap();
        let items: Vec<_> = vector["values"]
            .as_array()
            .unwrap()
            .iter()
            .map(|values| Redemption {
                context: context.clone(),
                calls: values
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|value| DelegatedCall {
                        target,
                        value: U256::from(value.as_u64().unwrap()),
                        data: Bytes::new(),
                    })
                    .collect(),
            })
            .collect();
        let expected: Bytes = vector["calldata"].as_str().unwrap().parse().unwrap();
        assert_eq!(encode_redemption(&items).unwrap(), expected);
    }
}
