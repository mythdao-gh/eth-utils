# Multi-chain flows (GKE1-MC): contract-api + encoding support

Status: IMPLEMENTED v1 (2026-11-01). Extends PLAN-flow-encoding.md (implemented,
F-1..F-7). Nothing here is implemented yet.

## Purpose

GKE1 flows today are single-chain: every step executes on one chain, the
712 envelope has one `chainId`, the deflator executes within one chain's
state. Real flows cross chains — bridge-and-swap, donate-on-L2-from-L1,
shield-on-one-chain-act-on-another. This plan adds multi-chain support to:

1. **encoding** — chain-scoped steps, cross-chain ordering, per-chain
   inflation;
2. **contract-api** — the interpreter drives segments on their respective
   chains (multi-host), with bridge/wait primitives;
3. **the deflators** — per-chain execution bound to one globally-reviewed
   document.

## Format changes (encoding)

### Step-level chain scoping

```jsonc
{ "kind": "call", "chain": 1, "to": "0x…", "data": { "$abi": … } }
```

- `chain` (EIP-155 chainId) is OPTIONAL; absent = the flow's default chain.
- A flow's steps partition into **segments**: maximal runs of same-chain
  steps. Segments execute in order; steps within a segment keep existing
  semantics (sig refs, value, etc.).
- Validation additions: `chain` must be a positive integer; `<sig:N>`
  references still must be backward (N < i) — now possibly cross-chain
  (a signature produced while connected to chain A can be consumed by a
  calldata arg executed on chain B; this is fine — signatures are
  chain-agnostic bytes unless the signed 712 domain binds a chain).

### Sign steps and domains across chains

A `$712` sign step may declare `chain` explicitly; its domain's `chainId`
MUST equal that chain (or the flow default). Cross-chain gotcha: a
signature whose domain binds chain A is worthless on chain B — the
validator WARNS (hard error in must-know mode) when a `<sig:N>` produced
with `chainId: A` is consumed by a step on chain B.

### The await primitive (new step kind)

```jsonc
{ "kind": "await", "chain": 8453, "event": {
    "emitter": "0x…", "topic0": "DepositFilled(bytes32,…)",
    "match": { "depositId": "<step:2.tx>" } }, "timeout": 600 }
```

Cross-chain flows are asynchronous: the source chain confirms, a relayer
carries the message, the destination settles. `await` blocks the
interpreter until the destination-chain event confirms (or times out →
the flow fails loudly). `match` values may reference prior step results
(`<step:N.tx>` — new placeholder kind: the tx hash of step N; backward
references only, like `<sig:N>`).

### Examples

**Bridge + swap (L1 → Base)** — approve + deposit into an intent bridge
on mainnet, await the fill on Base, then swap:

```jsonc
[
  { "kind": "sign", "data": { "$712": {
      "domain": { "name": "USDC", "version": "1", "chainId": 1, "verifyingContract": "0xA0b8…" },
      "types": { "TransferWithAuthorization": [ … ] },
      "message": { "from": "<me>", "to": "0xBRIDGE", "value": "<amount>", "nonce": "<random>", … } } } },
  { "kind": "call", "chain": 1, "to": "0xBRIDGE",
    "data": { "$abi": "deposit(address,uint256,bytes)", "args": ["<me>", "<amount>", "<sig:0>"] } },
  { "kind": "await", "chain": 8453, "event": {
      "emitter": "0xBRIDGE_DEST", "topic0": "Filled(bytes32)",
      "match": { "depositId": "<step:1.tx>" } }, "timeout": 600 },
  { "kind": "call", "chain": 8453, "to": "0xSWAPPER",
    "data": { "$abi": "swapToUSDC(address,uint256)", "args": ["<me>", "<amount>"] } } ]
```

**Donate from L1, receive on L2** (qrly's shape): 3009 auth to the bridge
on L1; the recipient's address is a dest-chain address; await fill; no
dest-chain steps needed (fill pays the recipient directly).

**Shield on mainnet, act elsewhere**: RAILGUN shield on L1 (the
auth→executor→shield chain), await the indexer-visible commitment, then a
call on the action chain.

## contract-api interpreter changes

- **Multi-host execution**: `executeFlow(flow, sub, hosts: Map<chainId,
  FlowHost>)`. The interpreter picks the host per segment; a dApp wallet
  gets one `wallet_switchEthereumChain` per segment boundary (or the host
  is per-chain RPC + relayer key — relayer-driven flows never switch).
- **`await` execution**: poll `eth_getLogs` (or the chain's indexed
  equivalent) on the target chain with backoff until match or timeout;
  expose as a `FlowEvent { type: "awaiting", chain, since }` so UIs can
  show progress. Timeout = hard failure with the completed-segment
  receipts preserved for the report.
- **`<step:N.tx>` placeholder**: resolves from prior results (execution
  results already carry tx hashes).
- **Failure semantics**: segments are sequential transactions — a failed
  segment leaves earlier segments committed (no cross-chain atomicity
  exists; the display must say so — "partial completion possible after
  step N").

## Display changes (wallitify)

- Steps grouped under chain headers ("Ethereum mainnet", "Base"); segment
  boundaries get a visual break + the await step rendered as "wait for
  bridge fill on Base (up to 10 min)".
- A multi-chain flow banner: "This flow spans N chains — later chains
  execute after bridging; earlier transactions cannot be undone if a
  later step fails."
- The per-segment EIP-712 domains are displayed per sign step (already
  supported).

## Inflated format + deflators across chains

- `InflatedStep` gains `chainId` in the GKE1-I envelope types
  (`InflatedStep(..., uint256 chainId)` — additive; envelope version bumps
  to 2, both accepted during transition… no: per the versioning policy,
  the unused v1 shape is simply replaced — nothing is deployed).
- The envelope signature is verified per chain by that chain's deflator
  instance. Problem: the EIP-712 domain binds `chainId`, so one signature
  cannot verify on two chains. **Design: per-chain sub-envelopes** — the
  wallet signs ONE envelope per chain segment (each committing to the
  global `sourceHash`, so the user reviews one document and each
  signature is bound to the whole reviewed flow, not just its segment).
  The deflator executes only steps whose `chainId == block.chainid` and
  reverts if the segment's steps mismatch the envelope.
- Steel path unchanged in shape: the guest deflates; journals execute per
  chain through each chain's SteelFlowExecutor.

## Transaction-hash embedding (coordination with qrly)

Smart accounts and batch flows mean the DONATION's logical transaction
rarely equals the SUBMITTED transaction: a 4337 userOp wraps it (the
on-chain tx is the bundler's `handleOps`), a batchcalls program wraps it
(the tx is `runBatch`), a deflator wraps it (`executeInflated`). Donation
verification must accept the wrapper hash:

- **Verification by introspection, not identity**: given a tx hash, fetch
  the receipt + (if available) traces, and check the DONATION EVENT (the
  token's `Transfer`/`TransferWithAuthorization` log to the recipient, or
  the deflator's execution) appears in that tx — regardless of call-tree
  depth. The wrapper hash IS the valid proof of donation.
- **Encoding support**: `tx-ref` envelope entries may point at the
  wrapper; verifiers resolve the wrapper to its inner donation legs.
- contract-api provides `findDonationInReceipt(receipt, { token, to,
  minAmount })` (log scan; trace-free — works on any RPC with receipts)
  as the canonical verifier helper.

## Milestones

- [x] **M-1** encoding: `chain` on steps, `await` step kind,
  `<step:N.tx>` placeholder, cross-chain sig-consumption validation.
- [x] **M-2** contract-api: multi-host `executeFlow`, await polling,
  segment receipts, partial-completion reporting.
- [x] **M-3** wallitify display: chain-grouped steps, multi-chain banner,
  await rendering.
- [x] **M-4** GKE1-I v2 envelope (`chainId` per step) + per-chain
  sub-envelope signing in the interpreter + deflator segment filtering;
  three-language vectors updated.
- [x] **M-5** `findDonationInReceipt` in contract-api + qrly interop
  vectors (wrapper-hash acceptance).
- [x] **M-6** examples as tested fixtures: the bridge+swap flow drives a
  two-anvil test (mainnet-fork-ish sim: two local chains, mock bridge
  relaying between them).

## Open questions

1. **Await matching beyond events**: some bridges expose status APIs, not
   events. v1: events only; adapters for specific bridges later.
2. **Gas on the destination chain**: intent bridges bake it into the
   spread; naive flows need the destination host funded. Display should
   surface which chain pays gas per segment. Lean: document, don't
   automate in v1.
3. **Should `chain` be expressible as a placeholder** (`<chain:home>`)?
   Lean: no in v1 — chainIds are static in templates; viewer chain choice
   is a UI-level fork of the template, not a substitution.
