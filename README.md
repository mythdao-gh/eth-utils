# utils — shared utilities for the gkgo eth stack

One repo, three packages:

| Package | What |
|---|---|
| `contract-api/` | `@gkgo/contract-api` — on-chain interaction contexts (direct, Multicall3, smart-wallet), counterfactual CREATE2 deploys, RAILGUN host plumbing, signers + **auth envelopes** (EIP-712 builders for every signer scheme), dispatch codegen, IPFS publish. |
| `batchcalls/` | Schema-driven typed batch-call generator: one `batchops.toml` → Rust (guest-safe) + JS + Solidity executors, headerless minimal-calldata programs, Steel/proof-guarded entrypoints, `runBatchWithAuthorization` authorized twin. |
| `auth/` | The authorization library: `AuthCore` (ERC-7201 EIP-712 domain + nonce registry, SignatureChecker-uniform verification — EOAs ecrecover, smart accounts answer 1271 with any scheme incl. 7,856-byte SLH-DSA) and `AuthToken` (EIP-3009-shaped `transferWithAuthorization` / `receiveWithAuthorization` / `approveWithAuthorization` / `cancelAuthorization`). |

History: `contract-api/` and `batchcalls/` were subtree-imported from their
standalone repos (full history preserved); those repos are archived.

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
  autolift-sites**: `@gkgo/contract-api` via `file:../utils/contract-api`.

## Notes for consumers of `auth/` from forge

- Add remapping `@gkgo-auth/=<path-to>/auth/src/` and (if the target is
  outside your project root) `allow_paths` for it — do NOT symlink into
  `lib/` (forge auto-detects lib symlinks as remapping prefixes and they
  shadow yours downstream).

Gas: `transferWithAuthorization` ≈ 100k vs direct `transfer` ≈ 37k
(EIP-712 hash + ecrecover/1271 + nonce slot) — in line with EIP-3009
tokens in the wild.
