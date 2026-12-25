//! Convert an SDK-wrapped compact-shrink aggregate proof into the directory
//! layout ProjectZKM/OPSuccinct's `ziren-shrink-export` `replay` mode reads:
//! `shrink.bin` (bincode ZKMReduceProof<CompactShrink<Keccak256Suite>>),
//! `application_vk.bin` (bincode ZKMVerifyingKey), `public_values.bin`
//! (bincode ZKMPublicValues), matching export_fixture.rs's own encoding.
//!
//! Usage: export-replay <aggregate_shrink.bin> <out dir>
//! (the aggregate verifying key is derived from the aggregator ELF, which is
//! deterministic for a Ziren revision).
use std::path::PathBuf;
use zkm_sdk::{
    include_elf, CompactShrink, HashableKey, Keccak256Suite, ProverClient, ZKMProof,
    ZKMProofWithPublicValues,
};

const AGGREGATE_ELF: &[u8] = include_elf!("attest-ziren-guest");

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    assert_eq!(args.len(), 2, "usage: export-replay <aggregate_shrink.bin> <out dir>");
    let out = PathBuf::from(&args[1]);
    std::fs::create_dir_all(&out).expect("out dir");

    let wrapper: ZKMProofWithPublicValues =
        bincode::deserialize(&std::fs::read(&args[0]).expect("read shrink")).expect("shrink wrapper");
    let ZKMProof::Shrink(shrink_proof) = &wrapper.proof else {
        panic!("expected a Shrink proof");
    };
    let reduce = shrink_proof
        .decode::<CompactShrink<Keccak256Suite>>()
        .expect("decode Keccak-256 compact shrink");
    std::fs::write(out.join("shrink.bin"), bincode::serialize(&reduce).unwrap()).expect("write shrink.bin");

    let client = ProverClient::new();
    let (_pk, vk) = client.setup(AGGREGATE_ELF);
    std::fs::write(out.join("application_vk.bin"), bincode::serialize(&vk).unwrap()).expect("write vk");

    std::fs::write(
        out.join("public_values.bin"),
        bincode::serialize(&wrapper.public_values).unwrap(),
    )
    .expect("write public_values.bin");
    println!(
        "wrote replay dir {} (public values {} bytes, programVKey {})",
        out.display(),
        wrapper.public_values.to_vec().len(),
        vk.bytes32()
    );
}
