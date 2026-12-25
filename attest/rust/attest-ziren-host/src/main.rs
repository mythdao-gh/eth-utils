//! Host for the generic Ziren aggregate-proof: prove inner statements, then
//! prove the aggregator that verifies them all and commits the batch digest.
//!
//! Runs without proving by default (execute only); set `ZIREN_PROVE=1` to also
//! generate and natively verify the compressed proofs, and `ZIREN_SHRINK=1` to
//! additionally produce and export the compact-shrink (Keccak-256/WHIR) proof
//! the on-chain hash-based terminal verifies.
use myth_attest::batch_digest;
use zkm_sdk::{
    include_elf, HashableKey, ProverClient, ZKMProof, ZKMStdin, ZKMVerifyingKey,
};

const AGGREGATE_ELF: &[u8] = include_elf!("attest-ziren-guest");
const INNER_ELF: &[u8] = include_elf!("attest-ziren-inner-guest");

/// The 32-byte program id for a Ziren verifying key: its `programVKey`
/// (`vk.bytes32()`), the same value the on-chain compact-shrink verifier takes.
fn program_id(vk: &ZKMVerifyingKey) -> [u8; 32] {
    let s = vk.bytes32();
    let hex = s.trim_start_matches("0x");
    let mut out = [0u8; 32];
    for i in 0..32 {
        out[i] = u8::from_str_radix(&hex[2 * i..2 * i + 2], 16).expect("programVKey hex");
    }
    out
}

/// The aggregator witness: statement count plus each `(programId, digest)`.
fn aggregate_stdin(pairs: &[([u8; 32], [u8; 32])]) -> ZKMStdin {
    let mut s = ZKMStdin::new();
    s.write(&(pairs.len() as u64));
    for (id, digest) in pairs {
        s.write(&id.to_vec());
        s.write(&digest.to_vec());
    }
    s
}

fn main() {
    let client = ProverClient::new();
    let prove = std::env::var_os("ZIREN_PROVE").is_some();
    let shrink_mode = std::env::var_os("ZIREN_SHRINK").is_some();

    // Two inner statements: commit 7, commit 9 (same inner program).
    let (inner_pk, inner_vk) = client.setup(INNER_ELF);
    let mut inner_stdin = ZKMStdin::new();
    inner_stdin.write(&7u64);
    let (pv_a, _) = client.execute(INNER_ELF, &inner_stdin).run().expect("inner execute -1");
    let mut inner_stdin_b = ZKMStdin::new();
    inner_stdin_b.write(&9u64);
    let (pv_b, _) = client.execute(INNER_ELF, &inner_stdin_b).run().expect("inner execute -2");

    let digest_a: [u8; 32] = pv_a.hash();
    let digest_b: [u8; 32] = pv_b.hash();
    let pid = program_id(&inner_vk);
    let pairs = [(pid, digest_a), (pid, digest_b)];
    let expected = batch_digest(&pairs);
    println!("inner programId (programVKey): 0x{}", hex::encode(pid));
    println!("statement A digest: {}", hex::encode(digest_a));
    println!("statement B digest: {}", hex::encode(digest_b));
    println!("expected batch digest: {}", hex::encode(expected));

    let (agg_pk, agg_vk) = client.setup(AGGREGATE_ELF);
    println!("aggregator programId (programVKey): {}", agg_vk.bytes32());

    if !prove {
        // Execute only: the inner proofs are needed in the stream for the
        // executor to check the deferred proof calls.
        let proof_a = client.prove(&inner_pk, inner_stdin).compressed().run().expect("inner prove A");
        let proof_b = client.prove(&inner_pk, inner_stdin_b).compressed().run().expect("inner prove B");
        let ZKMProof::Compressed(pa) = proof_a.proof else { panic!("expected compressed A") };
        let ZKMProof::Compressed(pb) = proof_b.proof else { panic!("expected compressed B") };
        let mut stdin = aggregate_stdin(&pairs);
        stdin.write_proof(*pa, inner_vk.vk.clone());
        stdin.write_proof(*pb, inner_vk.vk.clone());
        let (pv, report) = client.execute(AGGREGATE_ELF, &stdin).run().expect("aggregate execute");
        assert_eq!(pv.to_vec(), expected.to_vec(), "aggregate committed the expected batch digest");
        println!(
            "aggregate executed: {} instructions; committed batch digest matches",
            report.total_instruction_count()
        );
        return;
    }

    // Prove the two inner statements once; clone their compressed proofs and
    // vkey for reuse by the compressed and shrink outer proofs.
    let proof_a = client.prove(&inner_pk, inner_stdin.clone()).compressed().run().expect("inner prove A");
    let proof_b = client.prove(&inner_pk, inner_stdin_b.clone()).compressed().run().expect("inner prove B");
    let ZKMProof::Compressed(pa) = proof_a.proof else { panic!("expected compressed A") };
    let ZKMProof::Compressed(pb) = proof_b.proof else { panic!("expected compressed B") };

    let mut stdin = aggregate_stdin(&pairs);
    stdin.write_proof((*pa).clone(), inner_vk.vk.clone());
    stdin.write_proof((*pb).clone(), inner_vk.vk.clone());
    let agg_proof = client.prove(&agg_pk, stdin).compressed().run().expect("aggregate prove");
    client.verify(&agg_proof, &agg_vk).expect("aggregate native verify");
    assert_eq!(agg_proof.public_values.to_vec(), expected.to_vec(), "committed digest");
    println!("aggregate compressed proof generated and natively verified; batch digest matches");

    if shrink_mode {
        use zkm_sdk::{CompactShrink, Keccak256Suite};
        let mut stdin = aggregate_stdin(&pairs);
        stdin.write_proof(*pa, inner_vk.vk.clone());
        stdin.write_proof(*pb, inner_vk.vk.clone());
        let shrink = client
            .prove(&agg_pk, stdin)
            .shrink_with::<CompactShrink<Keccak256Suite>>()
            .run()
            .expect("aggregate compact shrink");
        client.verify(&shrink, &agg_vk).expect("aggregate shrink native verify");
        assert_eq!(shrink.public_values.to_vec(), expected.to_vec(), "shrink digest");
        let out = std::env::var_os("ZIREN_EXPORT_DIR")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|| std::path::PathBuf::from("out"));
        std::fs::create_dir_all(&out).expect("export dir");
        shrink.save(out.join("aggregate_shrink.bin")).expect("save shrink proof");
        std::fs::write(out.join("aggregate_public_values.bin"), shrink.public_values.to_vec())
            .expect("save public values");
        std::fs::write(out.join("aggregate_vk.bin"), bincode::serialize(&agg_vk).expect("vk"))
            .expect("save aggregate verifying key");
        println!(
            "exported compact-shrink aggregate to {} (programVKey {}, publicValuesDigest 0x{})",
            out.display(),
            agg_vk.bytes32(),
            hex::encode(shrink.public_values.hash())
        );
    }
}
