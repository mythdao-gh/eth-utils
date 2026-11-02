//! Host: run the deflate guest in the zkVM executor (dev mode — validity of
//! the computation trace without a STARK) and emit the journal the
//! SteelFlowExecutor consumes.
//!
//! Usage: flow-deflate-host <steps.json> <sourceHash> <me> <chainId> [out.json]
//! With out.json, writes { journal, imageId } for the forge gate.

use risc0_zkvm::{default_executor, ExecutorEnv};
use std::env;

include!(concat!(env!("OUT_DIR"), "/methods.rs"));

fn main() {
    let args: Vec<String> = env::args().collect();
    if args.len() < 5 {
        eprintln!("usage: flow-deflate-host <steps.json> <sourceHash> <me> <chainId> [out.json]");
        std::process::exit(2);
    }
    let steps = std::fs::read_to_string(&args[1]).expect("steps file");
    let source_hash = args[2].clone();
    let me = args[3].clone();
    let chain: u64 = args[4].parse().expect("chainId");

    let env_ = ExecutorEnv::builder()
        .write(&steps)
        .unwrap()
        .write(&source_hash)
        .unwrap()
        .write(&me)
        .unwrap()
        .write(&chain)
        .unwrap()
        .build()
        .unwrap();
    let session = default_executor()
        .execute(env_, FLOW_DEFLATE_GUEST_ELF)
        .expect("guest execution failed");
    let journal = session.journal.bytes;
    let image_id: [u8; 32] = FLOW_DEFLATE_GUEST_ID
        .iter()
        .flat_map(|w| w.to_le_bytes())
        .collect::<Vec<u8>>()
        .try_into()
        .unwrap();
    if let Some(out) = args.get(5) {
        let doc = serde_json::json!({
            "journal": format!("0x{}", journal.iter().map(|b| format!("{b:02x}")).collect::<String>()),
            "imageId": format!("0x{}", image_id.iter().map(|b| format!("{b:02x}")).collect::<String>()),
        });
        std::fs::write(out, serde_json::to_string_pretty(&doc).unwrap()).unwrap();
        println!("wrote {out}");
    } else {
        println!(
            "journal=0x{}",
            journal.iter().map(|b| format!("{b:02x}")).collect::<String>()
        );
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn guest_deflates_the_shared_vector() {
        // vector steps (envelope form) + expected ethers-encoded calldata
        let raw = std::fs::read_to_string("vectors/deflate.json").unwrap();
        let v: serde_json::Value = serde_json::from_str(&raw).unwrap();
        let steps_json = serde_json::to_string(&v["steps"]).unwrap();
        let me = v["deployer"].as_str().unwrap().to_string();
        let journal = super::run_guest(&steps_json, &v["sourceHash"].as_str().unwrap().to_string(), &me, 0);
        // decode: abi.encode(bytes32, address[], bytes[], uint256[])
        let j = hex(&journal);
        let expected: Vec<String> = v["expectedCalldata"]
            .as_array()
            .unwrap()
            .iter()
            .map(|e| e.as_str().unwrap().to_lowercase())
            .collect();
        let found = expected.iter().all(|c| j.contains(&c[2..]));
        assert!(found, "journal must contain the vector calldata");
        assert!(j.starts_with(&v["sourceHash"].as_str().unwrap()[2..]));
    }

    fn hex(b: &[u8]) -> String {
        b.iter().map(|x| format!("{x:02x}")).collect()
    }
}

/// Test-visible guest runner.
#[cfg(test)]
pub fn run_guest(steps: &str, source_hash: &str, me: &str, chain: u64) -> Vec<u8> {
    let env_ = ExecutorEnv::builder()
        .write(&steps.to_string())
        .unwrap()
        .write(&source_hash.to_string())
        .unwrap()
        .write(&me.to_string())
        .unwrap()
        .write(&chain)
        .unwrap()
        .build()
        .unwrap();
    default_executor()
        .execute(env_, FLOW_DEFLATE_GUEST_ELF)
        .expect("guest execution failed")
        .journal
        .bytes
}
