# utils — shared utilities for the gkgo eth stack

One repo, three packages:

| Package | What |
|---|---|
| `contract-api/` | `@mythdao/contract-api` — on-chain interaction contexts (direct, Multicall3, smart-wallet), counterfactual CREATE2 deploys, RAILGUN host plumbing, signers + **auth envelopes** (EIP-712 builders for every signer scheme), dispatch codegen, IPFS publish. |
| `batchcalls/` | Schema-driven typed batch-call generator: one `batchops.toml` → Rust (guest-safe) + JS + Solidity executors, headerless minimal-calldata programs, Steel/proof-guarded entrypoints, `runBatchWithAuthorization` authorized twin. |
| `account/` | A thin, user-mutable smart-account shell: one switchable validation backend (`FramesBackend` = EIP-8141/ERC-8286, `Erc4337Backend` = ERC-4337), shared components (ERC-7579 modules, validators including WOTS+C, execution, ERC-7710 delegation, hooks), and an opcode seam (`IFrameOps`) that keeps the frames logic testable on stock Foundry. Specs in `spec/`. |
| `wots/` | WOTS+C one-time signatures (leanXMSS parameters) over Keccak-256: the `WotsC` verifier, `WotsCLinkable` (a dependency-cycle link configured once by a signature), `WotsCAccount` (a rotating-key ERC-4337/1271 signer), a registry, and plain + proxy permissionless factories. Rust/JS/Solidity agree on one vector set. |
| `attest/` | Generic proof batching + attestation: `AttestationHub` (one outer proof attests a set of statements), `IAttestationVerifier` adapters (Ziren compact-shrink, leanVM stage-3), `AttestationGate` for consumers, the canonical `batchDigest` in Solidity/JS/Rust, and a Ziren aggregate-proof guest/host. Hash-based throughout. |
| `governance/` | MultiBeacon (one beacon, a set of contracts, pluggable governance structures), GovernedProxy, signed-vote/committee EIP-712 envelopes, the futarchy executor, and the read helper (`readGovernedProxy`). See `spec/SPEC-governance.md`. |
| `auth/` | The authorization library: `AuthCore` (ERC-7201 EIP-712 domain + nonce registry, SignatureChecker-uniform verification — EOAs ecrecover, smart accounts answer 1271 with any scheme incl. 7,856-byte SLH-DSA) and `AuthToken` (EIP-3009-shaped `transferWithAuthorization` / `receiveWithAuthorization` / `approveWithAuthorization` / `cancelAuthorization`). |

History: `contract-api/` and `batchcalls/` were subtree-imported from their
standalone repos (full history preserved); those repos are archived.

## Clean checkout

Build artifacts and `node_modules` are not in this repository's history. Install
and build before running the suites, and compile the forge projects that the
e2e tests read artifacts from:

```sh
(cd encoding && npm ci --legacy-peer-deps && npm run build)
(cd contract-api && npm ci --legacy-peer-deps && npm run build)
(cd flow && forge build)   # contract-api multichain/route e2e tests read flow/out
```

The Rust crates under `contract-api/rust` and `launch/rust` build with their own
`cargo test`; set `CARGO_TARGET_DIR` to keep `target/` out of the tree.

## Gates

`scripts/gate.sh` runs everything: contract-api `node --test` (45),
batchcalls cargo (15 suites) + forge (11) + JS vectors, auth forge (12).

## Consumers

- **fakeable**: `FakeableERC20` extends `AuthToken` — authorized transfers
  move real+fake legs proportionally, identical to direct; fake never
  becomes redeemable via auth. (fakeable `b3e82d0`)
- **markets**: `OutcomeToken` inherits the surface from fakeable.
- **autolift**: `ApplyCoreBatch` runs batchcalls programs; `Cell` signs auth
  envelopes through its Store-authorized 1271 registry (proven end-to-end:
  `test/CellAuth.t.sol`).
- **sc / refuje / sphinc-wallet / wallitify / markets-site /
  autolift-sites**: `@mythdao/contract-api` via `file:../utils/contract-api`.

## Notes for consumers of `auth/` from forge

- Add remapping `@mythdao-auth/=<path-to>/auth/src/` and (if the target is
  outside your project root) `allow_paths` for it — do NOT symlink into
  `lib/` (forge auto-detects lib symlinks as remapping prefixes and they
  shadow yours downstream).

Gas: `transferWithAuthorization` ≈ 100k vs direct `transfer` ≈ 37k
(EIP-712 hash + ecrecover/1271 + nonce slot) — in line with EIP-3009
tokens in the wild.
