# Batchcalls — shared batch-call generator (Rust + JS + Solidity + guests)

Status: IMPLEMENTED v2 (2026-10-30), milestones B-0..B-7 complete. Supersedes v1: the standard-op registry is
GONE — the generator derives the whole typed batch format from each
consumer's method set. Planning document; implementation has not started.

## Problem

Contracts in this stack interpret typed batch programs (autolift's
`ApplyCore.applyActions` opcode stream; its `ALB1` journals binding many
attested actions under one proof). Every consumer hand-rolls an encoder
(Rust guest/host side) and a decoder/executor (Solidity side), and their
byte-level agreement is maintained by hand. Multicall3 covers generic
call-anything batching and stays; this project is the typed, VM-like
alternative whose entire reason to exist is **calldata minimality** —
batching saves gas only if the batch encoding is smaller than the calls it
replaces.

## Goal

Given a consumer's declared set of internal/external methods, generate:

1. **The packed batch format** for that set (below), plus its
   encoder/decoder.
2. **A Solidity executor**: an inline decode-execute loop the consumer
   contract inherits.
3. **Rust client**: typed builder/encoder (guest-safe `no_std` core + host
   helpers), plus the zkVM guest scaffolding that produces journals in this
   format.
4. **JS/TS client**: typed encoder for dApps (ethers-era, no viem
   dependency).
5. **Guard plumbing**: a whole batch may be authorized by ONE Steel-based
   proof (the journal digest is proven once, per-op checks skipped), by
   inline on-chain guards (generated per-op or per-batch checks), or both.

Non-goals: generic call-anything batching (Multicall3), off-chain
transaction contexts (contract-api), a shared/standard opcode registry
(deleted in v2 — no cross-consumer opcodes exist at all).

## The generated format (headerless, minimal-calldata)

No magic, no version, no mode byte, no global op count — **headers are
dropped entirely**. The generated contract knows its own schema; everything
the decoder needs is either implicit in the schema or carried in the
smallest possible field:

```
batch   := prefix? op* suffix?
prefix  := one section per hoisted operand kind, in schema-declared order:
           u8 count ‖ entry×count          (entries fixed-size per kind)
op      := discriminant ‖ operands
suffix  := steelCommit(96B)               (present iff the batch is
                                           Steel-guarded — known from the
                                           entrypoint, not a flag byte)
```

- **Smallest possible discriminants**: the discriminant width is derived
  from the op count — u8 for ≤256 methods (the common case; u16 only beyond
  that). Discriminants are **stable**: assigned as
  `keccak256("Contract.method(type,type,...)")[0]` (first byte for u8
  width), with deterministic collision resolution (next free value scanning
  forward, wrapping) and an optional schema-side pin for overrides. Adding
  a method never renumbers existing ones; the generator's `--check` mode
  diffs the assignment and fails CI on drift.
- **Inline operands**: packed directly after the discriminant, no ABI
  padding: `address`=20B, `uint256`=32B, smaller ints at their exact width,
  `bool`=1B, `bytesN`=NB, `bytes`/`string`/arrays = **u16be length prefix +
  payload** (u16, not u32 — a single op's byte blob over 64 KiB is not a
  case worth 2 extra bytes per op).
- **Shared operands hoisted**: operands the schema marks `hoist` (e.g. the
  token address in a transfer-many batch, the `from` in a transferFrom-many
  batch) are collected into the prefix and referenced by index:
  - fixed-size hoisted values (`address`, `uint256`, `bytes32`): prefix
    section is `u8 count ‖ value×count`; an operand that would repeat is
    encoded as a **u8 prefix index** on the wire (1 byte vs 20/32).
  - the schema decides reference vs inline per operand
    (`hoist = "always" | "never" | "auto"`); `auto` inlines the first
    occurrence… no — v2 keeps it simple: `auto` = hoist always; dedup in
    the encoder, index-reference on the wire. The decoder resolves indexes
    against the prefix table in O(1) (calldata offset arithmetic, no
    copies).
- **Inline decode-execute loop**: the Solidity executor reads a
  discriminant, decodes that op's operands (bounds-checked cursor walks,
  revert on truncation), and dispatches straight to the handler — no
  intermediate op AST in memory. This is ApplyCore's hand-rolled loop with
  the byte math written and audited once, in the generator.
- **Atomicity is an entrypoint property, not a header field**: the
  generator emits `_runBatch(bytes)` (atomic: any revert reverts all) and,
  if the schema opts in, `_runBatchContinue(bytes)` (per-op try/catch,
  `OpFailed(index)` event, execution proceeds — the settlement-batch
  pattern). Calldata carries neither.

Workstation of record for size: a 50-op `transferFrom`-many batch over one
token is `prefix(1 + 20) + 50 × (1 + 1 + 20 + 32)` ≈ **2.7 KB** vs ~7.8 KB
for ABI-encoded per-call arguments — the hoisted-prefix + u8-discriminant
combination is where the gas is saved.

## Guards

A batch is authorized in one of three composable ways, chosen per
entrypoint (not per batch — no flag bytes):

1. **Single Steel-based proof**: the batch is a proof journal; the
   entrypoint verifies ONE proof (adapter-narrow, below) over the journal
   digest and validates the Steel commitment suffix, then runs the ops
   without re-checking state the guest already checked. Use when the checks
   are expensive or private.
2. **Inline on-chain guards**: the schema attaches guard expressions to ops
   or to the batch (e.g. `require(registry.isEvent(msg.sender))`,
   `require(allowance[x][token] >= amount)`) — generated as Solidity
   `require`s inside the dispatch loop / entrypoint prologue. Use when the
   checks are cheap and public.
3. **Both**: guest-proven facts for the expensive half, inline guards for
   the cheap half (autolift's `steel || keccak256(...) == key` branch,
   generalized: the generator emits the inline check guarded by
   `if (!steelVerified)`).

Proof-system flexibility stays narrow: `IBatchVerifier { verify(bytes
proof, bytes32 imageId, bytes32 journalDigest) }` adapters (risc0/Groth16
first, sha256 digest to match autolift; others are new adapters, never
format changes). Policy/register binding (autolift's Merkle roots) remains
a consumer-side guard, not format machinery.

There is **no built-in VERIFY_EXEC nesting op**: a consumer that wants
proof-guarded sub-batches declares a method whose handler verifies +
re-enters `_runBatch`, and the depth discipline is theirs. (v1's reserved
op died with the registry.)

## Codegen architecture

One Rust generator crate (`batchcalls-codegen`), schema input:

```toml
[contract]
name = "ApplyCore"

[batch]
guards = ["steelSuffix"]            # entrypoint-level machinery
continue_mode = true                # also emit _runBatchContinue

[[method]]
name = "compelTransfer"
discriminant = "auto"               # keccak-derived, stable; or pin a byte
signature = "compelTransfer(bytes32,bytes32,(address,uint256)[])"
operands = [
  { name = "requestId", type = "bytes32" },
  { name = "fundsHash", type = "bytes32" },
  { name = "moves",     type = "(address,uint256)[]", hoist = "auto" },
]
handler = "hook"                    # virtual fn the consumer overrides
guard = "reqIdKnown(requestId)"     # optional inline guard expression
```

Emitters (all four from the same schema, all with `--check` drift mode):

| Target | Output |
|---|---|
| Rust core | `no_std` encoder + cursor decoder (`&[u8]`, zero-copy) |
| Rust guest | journal-builder scaffolding (Steel pending-check accumulation) |
| JS/TS | typed `encodeBatch(ops: Op[]): Hex` (ethers v6 compatible, dep-free byte ops) |
| Solidity | `abstract contract` with prefix decode, dispatch loop, builtin guards, virtual hooks |

## Differential testing (the point of the exercise)

- The Rust encoder emits golden vectors (program bytes + decoded op trace +
  expected effects). Forge tests run the identical bytes through the
  generated Solidity and assert byte-identity + state deltas + event
  streams. The JS encoder is tested against the same vectors in `node
  --test`. Three implementations, one vector set, no assumed agreement.
- Discriminant-stability test: a pinned method list must regenerate the
  identical discriminant table forever.
- Forge invariant/fuzz over the executor (markets' Invariant.t.sol
  handler pattern).

## Repo layout (this repo: `batchcalls/`, own git repo, eth/.gitignore'd)

```
batchcalls/
  PLAN.md
  Cargo.toml                       # workspace: core / codegen / steel / host
  crates/
    batchcalls-core/               # no_std format kernel used by guests
    batchcalls-codegen/            # schema → all four targets (CLI + lib)
    batchcalls-steel/              # guest journal helpers + commit suffix
    batchcalls-host/               # host assembly, proof-request building
  js/                              # generated-client runtime + vector tests
  solidity/
    foundry.toml  src/  test/      # reference consumer + generated output
  vectors/                         # shared golden vectors
```

Consumers copy generated Solidity into their repo with a drift test
(contract-api's gen-dispatch pattern) or submodule-regenerate (markets'
habit). Autolift takes the former.

## Milestones

- [x] **B-0** Repo scaffold: cargo workspace, forge submodules, JS test
  harness, gates.
- [x] **B-1** `batchcalls-core`: headerless format kernel — discriminant
  derivation + collision resolution, packed operand encode/decode, prefix
  hoisting, cursor decoder. Malformed-input and truncation tests.
- [x] **B-2** `batchcalls-codegen`: schema parser + all four emitters +
  `--check`. Generated Rust compiles under `no_std`; generated Solidity
  compiles under via_ir.
- [x] **B-3** Reference consumer (`solidity/`): a transfer/transferFrom/
  approve-many contract on the generated executor; golden-vector
  differential gate (Rust + JS + Solidity over one vector set).
- [x] **B-4** Guard plumbing: IBatchVerifier adapter (risc0), Steel
  commitment suffix handling, inline guard codegen, `steelVerified`
  skip-path.
- [x] **B-5** `batchcalls-steel` guest builder + host assembly; journal =
  batch format end-to-end in a risc0 guest test.
- [x] **B-6** Autolift migration: ApplyCore's hand-rolled loop swapped for
  the generated executor behind a flag; legacy ALB1 reader stays until the
  83-test suite is green on the swap; markets batch deposit/redeem as
  consumer #2.
- [x] **B-7** Fuzz + invariants, gas report vs ApplyCore's hand-rolled loop
  (target: ≤ hand-rolled, since the header is gone and discriminants
  shrank), README + schema docs.

## As-built deviations from this plan

- Guards compile to virtual `_guard<Method>(operands) returns (bool)` hooks
  rather than inline expressions — the base contract cannot see derived
  state variables (found in B-4; the schema text is preserved as the hook's
  documented default).
- The risc0 end-to-end guest test (B-5's tail) rides autolift's existing
  live e2e instead of a risc0 dev-dep here; statement-v2 now ships the
  generated `batchops` module and the guest-encoded golden vector
  (test/vectors/applycorebatch.hex) executes on-chain in
  ApplyCoreBatch.t.sol.
- Malformed-input behavior: out-of-range reads revert via Panic(0x32)
  (bounds) — pinned by the B-7 fuzz suite, which bans arithmetic/assert
  panics from the decoder.
- Gas: generated executor is ~0.6% UNDER the hand-rolled ApplyCore chain on
  the settle flow (133,427 vs 134,243) — headerlessness paid off.

## Open questions

1. **Discriminant width beyond 256 methods**: u16, or fail and tell the
   consumer to split the contract? (Lean: u16 with a generator warning over
   128 ops — a contract with 256 batchable methods has other problems.)
2. **Hoisted prefix index overflow**: >255 distinct values for one hoisted
   operand in one batch → u8 index overflows. (Lean: encoder errors; a
   batch needing 256 distinct token addresses should be several batches.)
3. **Guard expression language**: free-form Solidity snippets in the schema
   (powerful, unauditable) vs a tiny predicate DSL (auditable, limited)?
   (Lean: snippets for ops, DSL later if a second consumer needs sharing.)
4. **JS client packaging**: standalone `@mythdao/batchcalls` runtime vs
   emit-everything-into-the-consumer (no runtime dep at all)? (Lean: fully
   generated, zero-runtime — the encoder is small enough to vendor.)
5. **CONTINUE-mode failure surface**: events only (lean) vs an on-chain
   return blob.

## Coordination notes

- Independent of the worker's gkqa tracks; no shared files.
- If contract-api later wants these encodings for its off-chain contexts,
  the JS client IS that — relay before starting so the generator's TS
  emitter grows the right export shape.
- Autolift migration (B-6) must not touch the live ALB1 path until the
  generated executor is golden-vector green against the existing suite.
