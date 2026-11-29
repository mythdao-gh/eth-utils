# Donation routing + compartment modules (Hydra-model guard/reward system)

Status: DRAFT v1 (2026-11-02) — FOR REVIEW (user + qrly + worker).
Companion to PLAN-rust-apis-and-private.md (implemented). Covers the two
asks, their portability/compartment discipline, and the AGENTS.md
methodology carryover.

## Part 1 — Donation routing (cold wallet on Ethereum via swaps/bridges)

### Goal

A donation expressed in any token on any supported chain lands as
canonical assets in a cold wallet on Ethereum mainnet. The route (swap,
bridge, private rail) is a **GKE1 flow** — reviewable, deflatable,
drivable from Node or Rust.

### Destination policy (the cold wallet)

The cold wallet is an ADDRESS, not a hot signer. Routing terminates in
canonical holdings (native ETH or a spec-listed token allowlist). The
wallet never needs to sign for donations to arrive; consolidation and
security upgrades are separate concerns (Part 2's compartment guards).

### Route legs (reusing the swap/bridge/rail machinery)

- `swap(tokenIn→tokenOut, chainId)` — UniV2 exact-in / UniV3
  SwapRouter02+QuoterV2 (the gkgoat-worker funding.ts shapes are covered
  per the x402 supersession note) / any future venue.
- `bridge(sourceChain→destChain)` — intent bridges (deposit →
  await(Fill) via the multi-chain machinery's `<step:N.tx>` convention).
- `privateRail` — a shield/unshield leg (PrivateRail) inside the route
  when the donor wants source unlinkability.
- `settle(destination=coldWallet)` — the final transfer to the cold
  wallet on Ethereum.

A donation route is a **flow template** with a quoted route. Example
(USDC on Base → ETH on mainnet, cold wallet):

```jsonc
[
  { "kind": "sign", "data": { "$712": { "domain": { "name": "USDC", "chainId": 8453, "verifyingContract": "0xUSDC" },
      "types": { "TransferWithAuthorization": [ "…" ] },
      "message": { "from": "<me>", "to": "0xBRIDGE", "value": "<amount>", "nonce": "<nonce:bytes32>", "validBefore": "<deadline:600>" } } } },
  { "kind": "call", "chain": 8453, "to": "0xBRIDGE",
    "data": { "$abi": "depositForBurnOrBridge(address,uint256,bytes)", "args": ["<me>", "<amount>", "<sig:0>"] } },
  { "kind": "await", "chain": 1, "event": { "emitter": "0xBRIDGE_ETH", "topic0": "Filled(bytes32)", "match": { "topic1": "<step:1.tx>" } }, "timeout": 600 },
  { "kind": "call", "chain": 1, "to": "0xCOLD_WALLET",
    "data": { "$abi": "transfer(address,uint256)", "args": ["0xCOLD_WALLET", "<amount>"] } }
]
```

qrly's FlowBuilder gains `.route({ to: coldWallet, settleOn: 1 })`
composing these legs over its existing primitives; the eth side's
SwapProvider implementations provide the quotes.

## Part 2 — Compartment modules (Hydra-model guard/reward)

The model (per Hydra): N independent implementations of one functionality
all guard the same asset. A break of any subset (up to N-1) triggers the
**shutoff**: the guarded surface is disabled, the bounty unseals for the
breakers, and if repairable the compartment is re-enabled. The asset
survives unless ALL implementations fail simultaneously.

### The smart account example (the first compartment)

The guarded thing: an **account's funds**, held by a CompartmentGuard
contract. The compartment: M diverse smart-account implementations
(Safe, the eth stack's Cell/4337, the user's separate reimplementations
from the diversity machine, third-party systems) each authorized to move
funds. A break of one = its module is disabled, the breaker's bounty
unseals, the account keeps working on the remaining modules.

### Contracts (new `utils/guard/` package)

- **`CompartmentGuard`** — holds the guarded asset (an ERC-20 vault, or
  an account's native balance). Owns the module registry.
- **`ModuleRegistry`** — the compartment: `moduleId → { impl, state:
  Active | Disabled | Repairable, bounty }`. `disable(moduleId)` is
  permissionless-but-bonded (a break claim posts a bond; the unseal pays
  out on verification); `reenable(moduleId)` only after a repair proof
  (a new impl address, or an on-chain check).
- **BountyEscrow** — each module's bounty sealed at registration;
  unsealed to the breaker on a *verified* break. Verification v1: a
  break is a *demonstrated unauthorized state transition* — the registry
  challenges the module to a check the broken impl fails (or, for
  smart accounts, a signature/exec that shouldn't have been authorized).
- **Shutoff** — when `activeModules < quorum`, the guarded surface locks
  (no exec) until repair. The asset is never drained by a single break.

### Removable/portable discipline (the compartment methodology)

- **qrly's Ethereum package** (`qrly/eth/`) is a FULLY SEPARATE folder
  structure: self-contained package.json, no imports outside itself +
  its declared deps. It can be split out as its own repo with zero
  changes (a compartment boundary). The donation-routing builder lives
  there and consumes `@gkgo/flow-encoding` + `@gkgo/contract-api` as
  DEPENDENCIES, not sources.
- **eth's guard system** (`utils/guard/`) is specified by
  **API/ABI docs + the interface spec**, so the diversity machine's
  reimplementations are built FROM THE DOCS (not from reading this
  repo's source) — implementation diversity is the security property.
- **AGENTS.md carryover** (once this plan is approved): the methodology
  — a compartment is (a) a folder/package boundary that can be split out
  with zero changes, (b) a spec doc sufficient to reimplement it
  independently, (c) a guard/registry contract when it protects an asset
  — applies to greenfield and retroactive work in any project.

## Inventory (what lands where)

| Piece | Repo | Lang |
|---|---|---|
| Route legs (swap/bridge/rail/settle) | eth/utils (SwapProvider impls) | TS + Rust |
| `.route()` builder | qrly/eth/ | TS |
| CompartmentGuard / ModuleRegistry / BountyEscrow | eth/utils/guard/ | Solidity |
| Guard interface spec (API/ABI doc) | eth/utils/guard/SPEC.md | markdown |
| Diverse module impls (Safe adapter, Cell adapter, diversity-machine's) | each impl's own compartment | Solidity |
| AGENTS.md methodology section | ~/AGENTS.md | markdown |

## Milestones

- [ ] **D-1** SwapProvider implementations (UniV2/UniV3/CCTP-bridge)
  in contract-api + the Rust crate; quote→steps.
- [ ] **D-2** qrly `.route()` builder over the legs; a donation route
  template e2e (two-anvil: Base USDC → mainnet ETH to a cold wallet).
- [ ] **G-1** `utils/guard/`: CompartmentGuard + ModuleRegistry +
  BountyEscrow (Solidity), with the smart-account compartment as the
  first consumer.
- [ ] **G-2** the guard interface spec (SPEC.md) — sufficient for an
  independent reimplementation without reading this repo.
- [ ] **G-3** two DIVERSE module implementations guarding one account
  (Safe adapter + the stack's Cell adapter), a demonstrated break of one,
  and the shutoff/bounty/re-enable cycle e2e.
- [ ] **G-4** AGENTS.md methodology section (post-approval).

## Open questions

1. Break verification: v1 uses an on-chain challenge check; a stronger
   v2 could require a Steel zk proof that the module deviated. Lean: v1
   on-chain check; Steel proof verification is already available
   (SteelFlowExecutor's verifier seam) if needed.
2. Bounty sizing: fixed at registration, or a share of the guarded
   asset? Lean: fixed at registration (credible, bounded).
3. Quorum: default N-1 active required for exec (any single break locks
   exec until repair), or a lower threshold? Lean: lock on any break
   (safest default; re-enable after repair).
4. Whether the cold wallet itself sits behind a compartment guard.
   Lean: yes — the cold wallet is the canonical first guarded asset.

## Coordination

- qrly (t-0dbc, offline at writing — queued): the `qrly/eth/` package
  split and the `.route()` builder (D-2).
- gkgoat-worker (t-40cd): the worker consumes the launcher; the route
  machinery's x402 surface is the same SwapProvider set (already noted
  in the Rust plan).
- The diversity machine's reimplementations are built from SPEC.md (G-2)
  — no repo read needed.
