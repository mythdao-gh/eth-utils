//! Host for the generic Ziren aggregate-proof: prove inner statements, then
//! prove the aggregator that verifies them all and commits the batch digest.
//!
//! Runs without proving by default (execute only); set `ZIREN_PROVE=1` to also
//! generate and natively verify the compressed proofs.
use myth_attest::batch_digest;
use zkm_sdk::{include_elf, HashableKey, ProverClient, ZKMProof, ZKMStdin, ZKMVerifyingKey};

const AGGREGATE_ELF: &[u8] = include_elf!("attest-ziren-guest");
const INNER_ELF: &[u8] = include_elf!("attest-ziren-inner-guest");

/// The 32-byte program id for a Ziren verifying key: its `hash_u32()` words in
/// little-endian byte order (the guest rebuilds the same u32 words).
fn program_id(vk: &ZKMVerifyingKey) -> [u8; 32] {
    let mut out = [0u8; 32];
    for (i, w) in vk.hash_u32().iter().enumerate() {
        out[4 * i..4 * (i + 1)].copy_from_slice(&w.to_le_bytes());
    }
    out
}

fn main() {
    let client = ProverClient::new();
    let prove = std::env::var_os("ZIREN_PROVE").is_some();

    // Two inner statements: commit 7, commit 9 (same inner program).
    let (inner_pk, inner_vk) = client.setup(INNER_ELF);
    let mut inner_stdin = ZKMStdin::new();
    inner_stdin.write(&7u64);
    let (pv_a, _) = client.execute(INNER_ELF, &inner_stdin).run().expect("inner execute -1");
    let mut inner_stdin_b = ZKMStdin::new();
    inner_stdin_b.write(&9u64);
    let (pv_b, _) = client.execute(INNER_ELF, &inner_stdin_b).run().expect("inner execute -2");

    let digest_a: [u8; 32] = {
        let mut h = [0u8; 32];
        // Ziren public-values digest is sha256 over the committed buffer.
        // Use the SDK's own hash to avoid reimplementing it here.
        let pv = pv_a.clone();
        h.copy_from_slice(&pv.hash());
        h
    };
    let digest_b: [u8; 32] = {
        let mut h = [0u8; 32];
        let pv = pv_b.clone();
        h.copy_from_slice(&pv.hash());
        h
    };
    let pid = program_id(&inner_vk);
    let pairs = [(pid, digest_a), (pid, digest_b)];
    let expected = batch_digest(&pairs);
    println!("statement A digest: {}", hex::encode(digest_a));
    println!("statement B digest: {}", hex::encode(digest_b));
    println!("expected batch digest: {}", hex::encode(expected));

    // Outer: aggregator with the two statements and their (compressed) proofs.
    let (agg_pk, agg_vk) = client.setup(AGGREGATE_ELF);
    let mut agg_stdin = ZKMStdin::new();
    agg_stdin.write(&(pairs.len() as u64));
    for (program_id, statement_digest) in &pairs {
        agg_stdin.write(&program_id.to_vec());
        agg_stdin.write(&statement_digest.to_vec());
    }
    if prove {
        let proof_a = client.prove(&inner_pk, inner_stdin).compressed().run().expect("inner prove A");
        let proof_b = client.prove(&inner_pk, inner_stdin_b).compressed().run().expect("inner prove B");
        let ZKMProof::Compressed(pa) = proof_a.proof else { panic!("expected compressed A") };
        let ZKMProof::Compressed(pb) = proof_b.proof else { panic!("expected compressed B") };
        agg_stdin.write_proof(*pa, inner_vk.vk.clone());
        agg_stdin.write_proof(*pb, inner_vk.vk.clone());
        let agg_proof = client.prove(&agg_pk, agg_stdin).compressed().run().expect("aggregate prove");
        client.verify(&agg_proof, &agg_vk).expect("aggregate native verify");
        let got = agg_proof.public_values.to_vec();
        assert_eq!(got, expected.to_vec(), "aggregate committed the expected batch digest");
        println!("aggregate proof generated and natively verified; batch digest matches");
    } else {
        // Execute only: needs the deferred proofs in the stream for the executor
        // to check; without ZIREN_PROVE we prove them compressed anyway for execution.
        let proof_a = client.prove(&inner_pk, inner_stdin).compressed().run().expect("inner prove A");
        let proof_b = client.prove(&inner_pk, inner_stdin_b).compressed().run().expect("inner prove B");
        let ZKMProof::Compressed(pa) = proof_a.proof else { panic!("expected compressed A") };
        let ZKMProof::Compressed(pb) = proof_b.proof else { panic!("expected compressed B") };
        agg_stdin.write_proof(*pa, inner_vk.vk.clone());
        agg_stdin.write_proof(*pb, inner_vk.vk.clone());
        let (pv, report) = client.execute(AGGREGATE_ELF, &agg_stdin).run().expect("aggregate execute");
        assert_eq!(pv.to_vec(), expected.to_vec(), "aggregate committed the expected batch digest");
        println!("aggregate executed: {} instructions; committed batch digest matches", report.total_instruction_count());
    }
}
