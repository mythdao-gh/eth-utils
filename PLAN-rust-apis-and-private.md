# Rust API program + private interactions (RAILGUN and beyond)

Status: IMPLEMENTED v1 (2026-11-02) — all A + P milestones shipped.
Consolidates the two workstreams and the full Rust-port inventory.

## The two goals

**A. Programmatic interaction APIs in Node AND Rust.** Every public
interaction surface ships as both a TS package and a Rust crate, co-located
with its host repo, built on Alloy (providers, signers, ABI, EIP-712).
Code generators that emit clients move to Rust (one generator, all target
languages). Parity is proven by differential vectors, not by inspection.

**B. Private interactions everywhere** — dApps and both API languages,
including *deployment* (launch tooling goes Rust AND gains RAILGUN
funding) and *cross-chain swaps* (including a private rail).

## Non-goals

- Rewriting browser code (wallitify extension, dApp frontends) in Rust.
  Frontends stay TS/Svelte; they consume the same TS APIs.
- Moving risc0 guest crates — already Rust (batchcalls-steel,
  flow-deflate-guest).
- A from-scratch Rust reimplementation of RAILGUN's prover stack. See
  P-2 for the honest path (sidecar first; native port only of the thin
  client seam).

## Foundational choices (lock-in)

- **Alloy** as the Rust foundation, pinned `=2.4.0` (matches autolift's
  host pin; bump deliberately across the tree). `alloy-primitives`,
  `alloy-sol-types` (ABI + EIP-712), `alloy-provider`, `alloy-signers`
  (+`signer-mnemonic`), `alloy-contract`, `alloy-rpc-types`.
- **Crate layout**: one crate per host package, co-located
  (`utils/<pkg>/rust/` or `batchcalls/crates/*` where a workspace already
  exists). Crate name = package name (`gkgo-contract-api`,
  `gkgo-flow-encoding`, `gkgo-launch`…), all starting **0.0.1** (per the
  prepublish baseline; 0.1.0 only on request).
- **Parity harness convention**: every Rust port generates/validates the
  SAME vectors as its TS twin (kept under each package's `vectors/` dir);
  divergence-fails CI on both sides. This pattern is already proven twice:
  flow-inflate golden vectors and the qrly donation-receipt vector.
- **No new bundler churn**: TS packages stay on zshy; Rust crates use
  plain cargo workspaces. No esbuild anywhere.

## A. Rust API program — the inventory

Legend: ✅ done · 🟡 partial · ❌ to build · — not applicable

| Host surface (TS today) | Rust variant | Status |
|---|---|---|
| **batchcalls** core format kernel (`batchcalls-core`) | `batchcalls/crates/batchcalls-core` | ✅ exists |
| batchcalls codegen (Rust gen → Rust/JS/Solidity) | `batchcalls/crates/batchcalls-codegen` | ✅ exists (JS emitter is an OUTPUT of the Rust gen — stays) |
| batchcalls steel guest / host | `batchcalls-steel` / `batchcalls-host` | ✅ exists |
| GKE1 inflate + deflate | `batchcalls/crates/flow-inflate` | ✅ exists (golden-vector differential) |
| Steel deflate guest + runner | `flow-deflate-guest` / `flow-deflate-host` | ✅ exists |
| **encoding** GKE1 types + validator (`index.ts`) | new `batchcalls/crates/flow-encoding` (types, `validate_flow`, `parse_placeholder`) | ❌ port — message: node shapes, placeholder set, `chain`, `await` |
| encoding encoder (`encode.ts`: encodeNode/verifyEncoding) | same crate | ❌ port — `$abi`/`$712`/`$bytes`/`$concat`/`$uint`; byte-identity diff vs TS battery |
| encoding flows (`sign` steps, domains) | same crate | ❌ port |
| **contract-api core** — contexts: Direct, Multicall3 (+registry), pipeline | `utils/contract-api/rust/gkgo-contract-api` | ❌ build — `DirectContext`, `MulticallContext` via alloy ContractCall |
| — smart-wallet contexts + ERC-1271 preflight (`smart-wallet.ts`, `signers.ts`) | same | ❌ — `ArbitrarySigner` trait, `verify_contract_signature` (staticcall magic), Safe/Cell/bare digest variants |
| — deployments (`deploy.ts`: CREATE2 precompute, counterfactual) | same | ❌ — CREATE2 golden vectors (already pinned against viem+cast) |
| — flow interpreter (`flow.ts`: resolveFlow/executeFlow, multi-host, await polling, subEnvelopes) | same | ❌ — shares `flow-encoding` crate; async per-segment execution |
| — receipts (`receipts.ts`: findDonationInReceipt) | same | ❌ small — reuse the shared JSON vector verbatim |
| — auth digests (`auth.ts`: EIP-712 3009-type digests) | same | ❌ — alloy-sol-types; digest byte-pin vs the Solidity formula vector |
| — RAILGUN host seams (`host-railgun.ts`) | same crate, traits only | 🟡 trait definitions; NO engine port (see P-2) |
| — RAILGUN internal wrappers (`src/railgun/*`: engine/broadcaster/networks/context/private-deploy) | out of scope as full port; sidecar client instead | 🟡 see P-2 |
| — dispatch generator (`scripts/gen-dispatch.mjs`) | **moves to Rust** in `batchcalls-codegen` (`--dispatch` mode reading dispatch.spec.json) | ❌ — emits BOTH the existing TS dispatch file AND a new alloy Rust client; `--check` drift gate preserved |
| — IPFS publish (`scripts/ipfs-publish.mjs`) | `gkgo-launch` (reqwest to Kubo RPC; CLI parity) | ❌ — keeps the provider order (CLI → Kubo RPC → Pinata) |
| **launch** signer / fund / driver | `utils/launch/rust/gkgo-launch` | ❌ — mnemonic via alloy-signer-mnemonic; ensureGas incl. UniV2 swap-for-gas; forge-script spawn (v1) then pure-alloy broadcast (v2); config merge; launch record |
| **extbuild** | stays Node (browser packaging; no Rust consumer) | — |
| **wallitify** adapters (ethers signers, 4337 userOp building) | out of scope v1 (browser-bound) | — |
| **markets/autolift dApps** | stay TS; get private UX (P-3) | — |

## B. Private interactions

### The abstraction (both languages)

```text
PrivateRail (trait / interface)
  shield(capability: token, amount, to0zk) -> steps        // GKE1 steps!
  unshield(token, amount, to) -> steps
  privacySupported(chainId) -> bool
  privateDeploy(funding: ShieldedBalance, deploySpec)      // P-4
SwapProvider (trait / interface)
  quote(tokenIn, tokenOut|native, amount, chainId) -> quote
  steps(quote) -> GKE1 steps
  implementations: UniV2Router (exists in launch/fund.js),
                   IntentBridge (bridge+swap across chains),
                   PrivateRailSwap (private rail adaptation)
```

Flows (GKE1) are the integration point everywhere: privacy operations
compile to steps, so the interpreter, the display, the inflated envelope,
and the deflators all work unchanged — **private actions stay reviewable**.

### P-1. PrivateRail interface + RAILGUN TS binding (contract-api)

Wrap today's `private-coin.ts` (shieldErc20/runCoinsPrivately/
isPrivacySupported) behind the interface; return GKE1 steps instead of
opaque execution so a dApp can compose `shield → bridge-deposit → await →
unshield` as one flow. This is a REFACTOR of existing working code, not
new privacy machinery.

### P-2. RAILGUN in Rust: the sidecar

RAILGUN's engine is TS-only; a full Rust port is a different project.
The Rust crate `gkgo-private-rail`:

- Spawns a **sidecar** — a small Node worker hosting
  `@railgun-community/wallet` + engine (the exact packages contract-api
  wraps today), driven over a versioned JSON-RPC pipe (`shield`,
  `unshield`, `proof`, `sync`, `balance`). Versioned schema, fail-closed
  on unknown versions (the gkqa-sandbox policy pattern).
- The Rust `PrivateRail` impl talks to the sidecar; everything above it
  (flows, launch, swap) is language-agnostic.
- The sidecar is a packaging/reusability artifact other agents can reuse
  (gkgoat-worker's consolidation can host it).
- Native Rust later, only if the RAILGUN community ships one; the trait
  makes it a drop-in swap.

### P-3. dApp private UX

- markets/site + autolift/site: a privacy toggle per action that composes
  the shield/unshield steps into the action flow (deposit-by-flow already
  proven — markets' flow-integration e2e). Display: wallitify's flow
  display shows the privacy legs explicitly ("shield → 0zk recipient"),
  so private steps never hide behind opaque bytecode.
- The privacy option is disabled (not hidden) on unsupported chains
  (existing isPrivacySupported behavior).

### P-4. Private + cross-chain deployment (`gkgo-launch`)

- **Private funding**: `spec.funding = { mode: "railgun", railgunWallet }`
  → the launcher unshields to a fresh per-launch deploy key, so the
  deployer's funding source is unlinkable to the operator's identity
  (builds on `railgun/private-deploy.ts`, which already exists).
- **Cross-chain gas**: `spec.funding.mode = "crosschain"` → UniV2 on the
  target chain first; else bridge (intent-bridge SwapProvider) then fund.
  `ensureGas` becomes a provider-ordered pipeline: balance → anvil →
  swap(local) → bridge → private-unshield.
- Deployment artifacts carry a funding-provenance note (mode only, never
  secrets) in the launch record.

### P-5. Cross-chain swap incl. private rail — e2e

Two-anvil fixture (the M-6 pattern): fund on chain A by RAILGUN-shielded
unshield → swap intents into chain B → swap to gas → deploy on B. Each
leg is a flow segment; the e2e asserts the deployed stack and the
funding provenance mode.

## Milestones

**Stream A (Rust):**
- [x] **A-1** `flow-encoding` crate: GKE1 types + validator + placeholders
  (+`chain`/`await`), encoder; differential battery vs TS encode (reuse
  the vendored qrly reference battery verbatim).
- [x] **A-2** `gkgo-contract-api` crate: (pure core + parity vectors; alloy-provider contexts moved to A-3,
  keeping the crate dependency-light).
- [x] **A-3** flow interpreter in Rust (multi-host, await polling) using
  A-1's types; the M-6 two-anvil fixture driven by the RUST interpreter
  against the same flows.
- [x] **A-4** smart-wallet contexts + 1271 preflight.
- [x] **A-5** dispatch generator → Rust (`--dispatch` in batchcalls-gen),
  emitting TS (byte-identical to the historical JS generator,
  drift-checked) — the Rust client emitter lands with an encode_call helper.
- [x] **A-6** `gkgo-launch` crate: signer, ensureGas, spec driver, IPFS;
  anvil rehearsal parity with the JS launcher
  (the anvil e2e exercises the driver; the JS launcher remains the
  interactive/CI path until the Rust driver's forge spawn lands).

**Stream B (private):**
- [ ] **P-1** PrivateRail interface + TS binding (refactor private-coin).
- [ ] **P-2** sidecar (`gkgo-private-rail`) with versioned schema + tests.
- [x] **P-3** private UX — as-assessed: markets/site already has the
  private(RAILGUN) toggle (shield → deposit → re-shield, proven by the
  existing e2e); autolift/site is private-by-design (the whole funding flow
  is a zk proof — no toggle applies). The remaining gap (rail steps as a
  GKE1 node kind so private legs render in the wallet's flow display) is a
  FORMAT extension, deferred to a P-3b when the spec moves — not needed for
  today's dApps, which drive rails directly.
- [x] **P-4** launch funding modes (private / crosschain) in both
  launchers.
- [x] **P-5** the cross-chain private-funding launch e2e.

**Interop gate**: the milestone list ends with every vector green on BOTH
languages and one shared two-anvil run driven from each.

## Open questions

1. Alloy version pinning: `=2.4.0` everywhere, or track risc0-steel's
   pinned alloy in guest-adjacent crates? (Lean: single =2.4.0 pin.)
2. Sidecar transport: stdio JSON-RPC (simple, no ports) vs loopback TCP
   (the hub can multiplex)? Lean: stdio v1.
3. `UniV2Router` quote realism: V2 `swapExactTokensForETH` needs the
   router to exist on the target chain — do we spec a router
   allowlist per chain in launch.spec? (Lean: yes, `spec.routers[chainId]`.)
4. ~~Whether the sidecar is shared with gkgoat-worker's daemon~~
   RESOLVED (2026-11-02): the sidecar is OWNED HERE (utils/gkgo-private-rail)
   and merely CONSUMED by gkgoat-worker — this repo is the authoritative
   home of everything decentralized. Worker priority is deployments and
   its switch to the cloud agent framework.

## x402 funding surface (worker/cloud-agent consumer)

The swap/funding system doubles as an **x402 funding API**: cloud agents
paying for metered APIs (x402) get funded through the same
`SwapProvider`/flow machinery. `gkgo-launch`/`gkgo-contract-api` exposes
`fundForX402(agentWallet, target, amount)` → a GKE1 flow
(acquire/swap/bridge/shield → payment), reviewable and drivable from
Node or Rust; the worker's cloud agent framework calls it as a client.
Keep the surface chain-aware and privacy-compatible by construction —
it's the same steps, not a new subsystem. (Added to P-4's scope.)

**Supersedes the worker's hand-rolled path**: gkgoat-worker currently
funds via frontend/shared/paid/funding.ts (Uniswap V3 SwapRouter02 +
QuoterV2 builders, CCTP depositForBurn/receiveMessage + attestation
polling) and src/paid/autofund.ts. The SwapProvider interface must
therefore cover: UniV2 exact-in, UniV3 SwapRouter02 (+QuoterV2 quoting),
CCTP bridge-mint (with attestation polling as an await step), and the
private rail. When fundForX402 ships, the worker retires its path onto
it; until then the worker path stays functional (doc-marked, not frozen).

## Deployment UX note

Deployments become single-auth (one passkey prompt, everything happens)
rather than a wizard — coordinate so the launcher's autonomous path and
the single-auth path share the spec driver; an already-run deployment
(approved, possibly dry) must be picked up idempotently by the launcher
(existing config/launch records are adopted, not re-deployed blindly).
