# Batchcalls — shared batch-call generator (Rust + Solidity)

Status: DRAFT v1 (2026-10-30). Planning document; implementation has not started.

## Problem

Several contracts in this stack already interpret *typed* batch programs:

- autolift's `ApplyCore.applyActions` walks an opcode stream (`0x0` mintSig,
  `0x1/0x3` per-request ops with `transferFrom` / `compelledCall` sub-ops) —
  hand-rolled, byte-packed, proven correct by 83 forge tests but not reusable.
- autolift's batch journals (`ALB1`) bind many users' policy-attested actions
  into one proof and one on-chain execution.
- Multicall3 covers *generic* call-anything batching (contract-api contexts).
  It stays. This project is the other thing: **typed, enumerated, VM-like
  batch operations** — not arbitrary calldata — where every op is declared in
  a schema and the interpreter is *generated*.

Every consumer hand-rolls this today. The encoder (Rust guest/host) and the
decoder/executor (Solidity) must agree byte-for-byte, and today that
agreement is maintained by hand — exactly the failure mode codegen exists
to kill.

## Goal

One source of truth — an **op schema** — from which we generate:

1. **Rust**: typed encoders/decoders (`no_std` core for zkVM guests, incl.
   Steel; host-side journal assembly).
2. **Solidity**: a decoder + dispatch executor library a consumer contract
   inherits/overrides, performing *internal* batch operations
   (`transferFrom` many, `approve` many, `transfer` many, native sends,
   consumer-defined internal ops).
3. **Batch-proof plumbing**: proof-system-flexible verification where **the
   journal of a proof IS a batch program** — verify the proof, then execute
   the journal as a batch. A batch may itself contain proof-verification
   ops whose journals induce further batch operations (nested batches,
   depth-capped).

Non-goals:

- Generic call-anything batching (Multicall3's job; it stays as-is).
- Replacing contract-api's *off-chain* contexts (direct/Multicall3). Those
  can later consume batchcalls encodings, but nothing here depends on that.

## Design

### 1. Canonical program format

```
program := MAGIC(4) ‖ version(u8) ‖ mode(u8) ‖ opCount(u16be) ‖ op*
op      := opcode(u16be) ‖ operands        (operand layout fixed by schema)
```

- `MAGIC` = `"BCG1"` (autolift's `ALB1` journals migrate to this; the old
  format stays readable by legacy ApplyCore until B-6 swaps it).
- `mode` (bitflags): `0x01 ATOMIC` (any op failure reverts the whole batch —
  the default, matching ApplyCore) · `0x02 CONTINUE` (per-op failure is
  caught, emits `OpFailed(index, reason)`, execution proceeds).
- Operands are **packed** (no ABI padding — like ApplyCore's stream), with
  the layout fixed per opcode by the schema: `address`=20B, `uint256`=32B,
  `bytes`=u32be length prefix + payload, `bytes32`=32B. Journals live in
  calldata and proofs commit to their digest, so bytes are money.
- `opCount` bounds the decode loop up front (DoS hygiene; decoder reverts
  on trailing garbage).

### 2. Opcode namespace

u16 space, two ranges:

- `0x0000–0x00FF` **standard ops** (reserved globally, stable forever):
  - `0x0001 ERC20_TRANSFER {token, to, amount}`
  - `0x0002 ERC20_TRANSFER_FROM {token, from, to, amount}`
  - `0x0003 ERC20_APPROVE {token, spender, amount}`
  - `0x0004 NATIVE_SEND {to, amount}`
  - `0x0010 VERIFY_EXEC {verifier, imageId, journalBytes}` — verify a batch
    proof, then execute its journal as a nested batch (see §4).
  - `0x0011 EXPECT_STATE {kind, key, value}` — guard op (autolift's
    pubkey/assertion checks generalize: revert unless the consumer's hook
    confirms key→value; used for Steel-verified reads on-chain).
- `0x0100–0xFFFF` **consumer ops**, defined in the consumer's own schema
  file (per-consumer ids; no global registry — collisions are impossible
  because each generated executor only accepts its own schema's ids).
  Standard ops may be *redeclared* in a consumer schema to attach custom
  hooks, but their ids and encodings never change.

### 3. Schema format (single source of truth)

`batchops.toml` per consumer (the repo ships `standard.toml` for the
reserved range):

```toml
version = 1

[[op]]
id = 0x0100
name = "COMPELLED_CALL"
operands = [{name="cell", type="address"}, {name="target", type="address"},
            {name="data", type="bytes"}]
handler = "hook"      # "builtin" (standard impl) | "hook" (virtual fn)
solidity_return = "bytes"   # optional; hooks may return values for later ops
```

The generator (`batchcalls-codegen`, Rust CLI + lib) emits:

- **Rust** (`batchcalls-core` consumer module): `pub enum Op { … }`,
  `encode(&mut Vec<u8>)`, `Decoder` iterator over `&[u8]`, `#[cfg(test)]`
  roundtrip. `no_std`, no allocation in the decoder (zero-copy slices).
- **Solidity**: `abstract contract <Name>BatchExec` with a generated
  `_runBatch(bytes calldata program)` dispatch loop: builtins execute inline
  (as `address(this)`); `handler = "hook"` ops call a generated virtual
  `_op<Name>(operands…) internal virtual returns (…)` the consumer
  overrides. This is ApplyCore's if-chain, generated, with the byte math
  written once in the generator and audited once.

### 4. Batch proofs (proof-system flexible)

- Verification goes through a narrow adapter, so proof systems stay
  pluggable:

  ```solidity
  interface IBatchVerifier {
      function verify(bytes calldata proof, bytes32 imageId, bytes32 journalDigest) external view;
  }
  ```

  Shipped adapters: risc0 (Groth16 via the verifier router, sha256 journal
  digest, matching autolift today). Others (SP1, etc.) are new adapters,
  not format changes. The digest function is a property of the adapter, not
  the program format (risc0 = sha256).
- `VERIFY_EXEC` semantics: `verifier.verify(proof, imageId, digest(journal))`
  → then `_runBatch(journal)` with depth+1. **Depth cap 4**, global per
  top-level call; exceeding it reverts. "Parallel" induction lives in the
  *proof domain* (many proofs aggregated off-chain, their journals
  concatenated into one execution batch — the `ALB1` pattern of many
  (policyId, root) pairs under one proof generalizes to many journals);
  on-chain execution is always sequential and deterministic.
- Policy binding (autolift's Merkle-root registers) is a *consumer* concern:
  it stays an autolift hook (`EXPECT_STATE`-style guard ops), not part of
  the shared format.

### 5. Steel support

- Guests use `batchcalls-core` (no_std) to build the journal op-by-op, with
  a Steel helper (`batchcalls-steel`) that defers on-chain reads into the
  guest's pending-check accumulation (the statement-v2 pattern) and appends
  the 96-byte Steel commitment as a program *suffix*: `[program ‖
  steelCommit(96B)]`. The Solidity entrypoint strips + validates the
  commitment (consumer-provided `checkSteelCommit` hook) before dispatch.
- `EXPECT_STATE` ops let a Steel-verified guest assert facts the chain
  trusts via the commitment instead of re-reading state on-chain (autolift
  op `0x2`'s `steel ||` branch, generalized).

### 6. Failure, reentrancy, and size budgets

- ATOMIC/CONTINUE per §1. CONTINUE is for settlement-style batches
  (autolift's idempotent-settle insight: a settled statement shouldn't fail
  the batch).
- The executor is nonReentrant-compatible: consumers that hold funds
  compose it with their guard; builtins never hold callbacks across ops.
- Budgets: generated Solidity interpreter ≤ 8 KiB for the standard ops
  (ApplyCore's hand-rolled chain is ~1.2 KiB; generation must not bloat);
  codegen asserts a program-size sanity bound (opCount ≤ 4096); Solidity
  cursor walks are bounds-checked per operand read (revert on truncation).

### 7. Differential testing (the point of the exercise)

- Rust encoder emits **golden vectors** (JSON: program bytes + expected op
  decode + expected effects under a mock world).
- A forge test decodes the identical bytes with the generated Solidity and
  asserts: decode equality, state deltas, event streams, revert-vs-continue
  per mode. Byte-identity is tested, not assumed (the funds-data-v2 /
  wallitify-e2e lesson).
- `forge` invariant/fuzz over the executor with a handler-driven harness
  (the markets Invariant.t.sol pattern).

## Repo layout (this repo: `batchcalls/`, own git repo, eth/.gitignore'd)

```
batchcalls/
  PLAN.md                     # this file
  Cargo.toml                  # workspace
  crates/
    batchcalls-core/          # no_std: format, standard ops, encode/decode
    batchcalls-codegen/       # schema.toml → Rust + Solidity (CLI + lib)
    batchcalls-steel/         # guest helpers: journal build, pending checks
    batchcalls-host/          # host journal assembly, multi-proof merge
  solidity/
    foundry.toml  src/  test/  standard.toml
    src/batchcalls/…          # checked-in generated output (drift-tested)
  vectors/                    # golden vectors shared by Rust and forge tests
```

Consumers either (a) depend on the crates + copy generated Solidity into
their repo with a `--check` drift test (the contract-api gen-dispatch
pattern), or (b) add this repo as a submodule and regenerate at build time.
autolift takes (a); markets can take (b) via its existing submodule habit.

## Milestones

- [ ] **B-0** Repo scaffold: workspace, forge submodules (OZ + forge-std),
  eth/.gitignore, CI-shaped local gates (`cargo test`, `forge test`).
- [ ] **B-1** `batchcalls-core`: format, standard ops, encoder/decoder,
  roundtrip + malformed-input tests. Includes the mode byte semantics.
- [ ] **B-2** `batchcalls-codegen`: schema parser, Rust emitter, Solidity
  emitter (dispatch + cursor + builtins + hook stubs). Generated output
  compiles under both toolchains; `--check` drift mode.
- [ ] **B-3** Solidity executor base + standard-op builtins + forge tests
  against B-1 golden vectors (byte-identity gate).
- [ ] **B-4** Proof plumbing: `IBatchVerifier`, risc0 adapter, VERIFY_EXEC
  nested execution with depth cap + digest rules; multi-journal merge in
  `batchcalls-host`.
- [ ] **B-5** `batchcalls-steel`: guest journal builder + pending-check
  accumulation + commitment suffix; `EXPECT_STATE` wiring.
- [ ] **B-6** Adopter migration: autolift `ApplyCore.applyActions` swapped to
  the generated executor behind a flag (legacy ALB1 reader stays until the
  cutover is proven; 83-test suite must stay green); markets batch
  deposit/redeem as the second consumer.
- [ ] **B-7** Fuzz + invariant suite, gas report vs ApplyCore's hand-rolled
  chain (must be ≤ +15%), README + schema-authoring docs.

## Open questions

1. **Opcode stability vs evolution**: standard ids are frozen, but new
   standard ops need a home — reserve `0x0080–0x00FF` as "provisional
   standard" that consumers can pin before promotion? (Lean: yes.)
2. **Hook return values**: ApplyCore's compelledCall feeds a result-hash
   check. Do hooks get to push values onto a small per-program stack for
   later ops (tiny VM), or is result-hashing a consumer op? (Lean: keep the
   format stackless; autolift's check becomes a consumer op pair. Revisit
   if a second consumer needs value flow.)
3. **CONTINUE-mode failure surface**: events only, or also a return blob of
   failed indices? (Lean: events; return data is for the top-level caller
   and batches are usually called by EOAs/routers that want the receipt.)
4. **Where the generated Solidity *lives* for markets**: submodule +
   build-time regen (its habit) vs copied + drift test (contract-api's
   habit). Decide at B-6.
5. **Should `VERIFY_EXEC` allow `imageId = 0` to mean "skip verification,
   just execute"** (trusted-self composition) or must that be a separate
   op? (Lean: separate op if ever needed; keep VERIFY_EXEC pure.)

## Coordination notes

- Independent of the worker's gkqa tracks; no shared files. If contract-api
  later wants off-chain batch *encodings* for its contexts, that's a thin
  TS port of `batchcalls-core`'s encoder — relay before starting it.
- Autolift migration (B-6) must not touch the live ALB1 path until the
  generated executor is golden-vector green against the existing 83-test
  suite.
