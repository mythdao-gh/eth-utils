# @mythdao/attest — generic proof batching and attestation

One generic, messaging-agnostic outer proof attests a **set of statements**;
one Ethereum contract records the set; consumer contracts trust the hub.
Users submit through one shared batcher, so attribution on chain is to the
batcher, not the individual prover.

Everything is **hash-based**: the outer proof is a Ziren compact shrink
(WHIR/Keccak-256, no pairing, no trusted setup) or a leanVM stage-3 proof
(Keccak-GKR / LogUp-GKR / WHIR over a prime field). No Groth16, no PLONK, no
trusted setup anywhere in this package.

## Model

```
statement   = (programId: bytes32, statementDigest: bytes32)
statementId = keccak256(abi.encode(programId, statementDigest))
batchDigest = keccak256(abi.encode(BATCH_DOMAIN, sorted(unique(statementId))))
BATCH_DOMAIN = keccak256("mythdao.attest.batch.v1")
```

- `programId` names the backend program. For Ziren it **is** the program's
  `programVKey` (`vk.bytes32()`, 248 bits in a 32-byte word) — the same value
  the on-chain compact-shrink terminal takes — so there is one identifier
  across the hub, the attestation adapter, and the verifier argument.
- `statementDigest` is the 32-byte digest of what the inner proof attests to.
- `batchDigest` is a set commitment: sorted and deduplicated, so order and
  repetition do not matter and two batchers over the same set agree.

The **same digest** is computed by:

| Language | File | Function |
| --- | --- | --- |
| Solidity | `src/AttestationHub.sol` | `batchDigestOf(Statement[])` |
| JS/TS | `js/index.mjs` | `batchDigest(statements)` |
| Rust (no_std) | `rust/attest-core` | `myth_attest::batch_digest` |

A pinned cross-language vector guards all three:
`programId = 0x11…11`, digests `0xaa…aa` / `0xbb…bb` →
`batchDigest = 0xc8f0d0702b3db37e8f3dc52b6a89563f39182e659170ccb9e2b7d8af8be91aef`.

## Contracts (`src/`)

- `IAttestationVerifier` — the pluggable seam: `verify(batchDigest, attestation) → bool`
  (a `view`; hash-based backends only).
- `AttestationHub` — `attest(batchDigest, statements, attestation)`:
  verifies through the configured backend, recomputes the digest from the
  supplied set (so the recorded set is exactly what the proof proves), and
  records every statement as attested. `isAttested(programId, statementDigest)`,
  `recordOf`, `batchDigestOf`, `statementId2`. Owner can switch the backend.
- `AttestationGate` — a base for consumer contracts: `_requireAttested(digest)`
  against the configured `(hub, programId)`. With no hub configured the gate is
  open (fail-open to the current committed-list behaviour, K-4 style).
- `ZirenCompactShrinkAttestationVerifier` — Ziren backend adapter: calls the
  measured compact-shrink terminal with `programVKey` and
  `sha256(batchDigest)` (the aggregator guest commits the 32 raw bytes with
  `commit_slice`, so Ziren's public-values digest is `sha256(batchDigest)`).
- `LeanVmStage3AttestationVerifier` — leanVM backend adapter (interface only;
  leanVMSolidity's repository has no LICENSE file, so the deployed verifier
  address is config). `pubIn0/pubIn1 = le_u128(keccak256(iv || batchDigest))`
  halves (relaned's convention, verified on the dev16k fixture). Reverts from
  `verifyStage3` are treated as "not attested". Roots and IV are pinned config.

## Rust aggregator (Ziren backend)

`rust/attest-ziren-guest` + `rust/attest-ziren-host`:

- Guest reads `Vec<(programId, statementDigest)>` and calls
  `verify_zkm_proof` for each (the deferred-proof syscall folds each
  `(vk_hash, pv_digest)` into `DEFERRED_PROOFS_DIGEST`; the recursion layer
  cryptographically checks every carried compressed proof against its vkey and
  committed-value digest), then commits the 32-byte `batchDigest` with
  `commit_slice`.
- Host builds the stdin (`write_proof` for each inner compressed proof), runs
  the aggregator, and — with `ZIREN_PROVE=1` — proves and natively verifies the
  compressed aggregate proof.

Run:

```sh
. ~/.zkm-toolchain/env
cd rust/attest-ziren-host && cargo run --release            # execute only
ZIREN_PROVE=1 cargo run --release                           # prove + verify
```

Measured: the aggregate guest executed 413,497 instructions over two inner
Ziren proofs and committed the expected `batchDigest`. `ZIREN_SHRINK=1`
additionally produces and exports the hash-based on-chain proof: compact shrink
over WHIR with Keccak-256 (`CompactShrink<Keccak256Suite>`), written to
`ZIREN_EXPORT_DIR/aggregate_shrink.bin`. That path is heavy (~48 min wall, ~20 cores). Ziren is pinned to `rev = a9322c2` in
the three Cargo manifests (the revision the OPSuccinct verifier is built against).

Measured aggregate proof (two inner proofs, batch digest
`ce088fae…44d7ca`, aggregator programVKey
`0x0098ef1c…63996c4`):

| step | result |
| --- | --- |
| execute | 413,497 instructions |
| compressed prove | natively verified |
| compact shrink (Keccak-256/WHIR) | natively verified, 398,054-byte packet (`vectors/aggregate_shrink.bin`) |
| public values | exactly the 32-byte batch digest |
| `sha256(public values)` | `0x587539dd19834163c70c07ece5af3f79d58bc75a3e8d23c23ee8441686e99784` — what the adapter passes as outputDigest |

## On-chain verification (measured, 2026-12-25)

The aggregate packet verifies on chain through the hash-based terminal
(ProjectZKM/OPSuccinct `contracts/ziren-shrink-verifier`, 37 native kernels +
WHIR tail + closing module; Ziren pinned to the same `a9322c2` revision the
verifier is built against). Built with `scripts/build-native.py`
(solc 0.8.30, Python 3.11+ with pycryptodome), measured on a local Osaka Anvil
with the EIP-7825 cap enforced (`--hardfork osaka --enable-tx-gas-limit`):

| Step | Value |
| --- | --- |
| programVKey | `0x00a7da8129a96e35b4dc920850114baed780d22f19b890a1717cb6f0edeb1e70` |
| output digest (`sha256(batchDigest)`) | `0x587539dd…99784` |
| packet | 246,750 bytes (raw), 43 contracts deployed |
| **one-transaction verify** | **15,315,571 gas** (91.3% of the 16,777,216 cap; fits mainnet) |
| deployment, all modules | 141,407,940 gas |
| `eth_call` verify | ~19 ms |
| tx hash | `0x35821a27…bbec` |

Negative checks on the same deployment: tampered packet, wrong `programVKey`
(`WrongProgramVKey`), and wrong `outputDigest` all revert; the genuine packet
returns 1 via `eth_call`. The `outputDigest` the on-chain terminal accepted is
exactly `sha256(batchDigest)`, which is what
`ZirenCompactShrinkAttestationVerifier.verify` computes from the hub's digest
— so the adapter's binding is confirmed end to end against a real proof.

Reproduction needs the OPSuccinct checkout (not vendored here; the verifier
build is generated per proof profile). Recipe: `ziren-shrink-export`'s
`export_fixture replay <replay-dir> <out> --derived` (the replay dir's
`shrink.bin`/`application_vk.bin`/`public_values.bin` come from the host's
export; `src/bin/export-replay.rs` converts the SDK wrapper into that layout),
then `compile-machine.py`, `scripts/build-native.py --solc <0.8.30>`, and
`native/measure.py --capped-osaka`.

## A leanVM backend (pluggable sibling)

`LeanVmStage3AttestationVerifier` accepts a leanVM stage-3 proof whose free
public input is `(pubIn0, pubIn1)` derived from `batchDigest` as `pi`. The
prover pipeline (leanVMSolidity's `prove_stage3`, ~4.5 min locally) and the
vendored verifier live in `relaned`'s risc0-verify work; this repo holds only
the interface and adapter. The wrapped inner program's shape is fixed at
kbc=6/64 slots, which is enough for a generic batch statement because only the
`pi` slot is used.

## Messaging integration

`@mythdao/messaging` (separate repo) has the K-4 `ProofConfig` /
`onchainProofGate`. A hub-backed gate is a thin variant: instead of verifying a
wire directly, it asks `hub.isAttested(programId, statementDigest)` where
`statementDigest` is the K-4 statement digest (`sha256(encodeBatchStatement)`).
`GroupRegistry` can gain an optional `(hub, programId)` config so
`commitFullBatch` requires the statement attested; a zero config keeps the
current path. Neither is required for the generic layer to work.

## Binding (why a batcher cannot lie)

- The hub recomputes `batchDigestOf(statements)` and requires it equal the
  proven `batchDigest`, so the recorded `(programId, statementDigest)` list is
  exactly what the outer proof commits to.
- In the Ziren aggregator the guest derives `vk_words` from each statement's
  `programId` (`ziren_vk_words`, the inverse of Ziren's `koalabears_to_bn254`)
  and calls `verify_zkm_proof(vk_words, statementDigest)`. The recursion layer
  then checks each carried proof's vkey hash equals `vk_words` and its
  committed-value digest equals `statementDigest`; a mismatched pair fails the
  outer proof, not just the guest's own word.
- `AttestationHub` is permissionless (anyone may submit), so the proof — not
  the submitter — is the trust anchor. The owner only sets the verifier.

## Tests

```sh
cd attest && forge test           # 14 Solidity tests
cd attest/js && node --test test/ # 4 JS tests (needs ethers resolvable)
cd attest/rust && cargo test      # 4 Rust core tests (incl. vk words inverse)
```

The leanVM adapter's real end-to-end test lives beside the verifier it tests,
in relaned: `tools/risc0-verify/evm/test/AttestAdapter.t.sol` deploys the real
`Stage3Verifier` (relaned) with the real 145 KB `s3_stmt.bin` fixture and
checks the adapter accepts the proven statement
(`0x0a9eee0d…4eb62f`) and refuses any other (`forge test --match-path
test/AttestAdapter.t.sol`, ~7.56M gas). Keeping the adapter test there avoids
vendoring leanVMSolidity's unlicensed source into this repo.
