# batchcalls

Shared **typed batch-call generator** for this stack: one `batchops.toml`
schema per contract generates four byte-agreeing artifacts — a Rust
encoder/decoder (`no_std`, zkVM-guest-safe), a JS/TS encoder (zero-dep,
vendored), and a Solidity decode-execute executor contract. Not a generic
multicall (Multicall3 stays); this is VM-like typed batches whose point is
**calldata minimality**: u8 discriminants derived stably from method
signatures, packed inline operands, u16be length prefixes, and shared
operands hoisted into a deduplicated prefix referenced by 1-byte indexes.

## Usage

```bash
# In a consumer repo (e.g. autolift/, markets/):
./scripts/gen-batchops.sh          # regenerate all targets
./scripts/gen-batchops.sh --check  # CI drift gate
```

Schema sketch (see `solidity/reference.batchops.toml` for the full reference):

```toml
[contract]
name = "TokenBatchRouter"

[batch]
continue_mode = true          # also emit _runBatchContinue
guards = ["steelSuffix"]      # + "proofVerify" for the IBatchVerifier path

[[method]]
name = "transferMany"
handler = "hook"              # or "snippet" with inline Solidity
guard = "amount > 0"          # emitted as a virtual _guardTransferMany hook
guard_steel_skippable = false # true: skip when the batch is Steel-verified
operands = [
  { name = "token", type = "address", hoist = "always" }, # prefix-deduped
  { name = "to", type = "address" },
  { name = "amount", type = "uint256" },
]
```

Types: `address`, `bool`, `uint8…uint256`, `bytes1…bytes32`, `bytes`,
`string`, `T[]` (fixed-size `T`). Hoisting: fixed-size, non-bool operands
only; >255 distinct values per batch is rejected by design.

## Wire format (headerless)

```
batch := prefix* op*            # no magic/version/mode — minimal calldata
prefix := (u8 count ‖ value×count) per hoisted operand, schema order
op    := u8 discriminant ‖ packed operands
discriminant := keccak256("Contract.method(types)")[0], collisions scan forward
```

## Guards

- **Steel**: `[program ‖ steelCommit(96B)]` via `_runBatchSteel`; the
  consumer implements `_checkSteelCommit`; steel-skippable guards skip.
- **Proof**: `_runBatchProven(journal, proof, verifier, imageId)` verifies
  ONE proof over `sha256(journal)` through an `IBatchVerifier` adapter
  (`solidity/src/guards/Risc0BatchVerifier.sol` ships the risc0 one), then
  executes.
- **Inline**: `_guard<Method>` virtual hooks, always or steel-skippable.

## Layout

- `crates/batchcalls-core` — format kernel (discriminants, cursor, prefix)
- `crates/batchcalls-codegen` — the generator (`batchcalls-gen` CLI)
- `crates/batchcalls-steel` — guest journal builder (pending Steel checks)
- `crates/batchcalls-host` — journal assembly (commit suffix, sha256 digest)
- `crates/reference-batch`, `crates/reference-guarded` — reference consumers
- `solidity/` — reference executors + forge tests (golden-vector gate)
- `js/` — JS client golden-vector tests (`node --test`)
- `vectors/` — the shared golden vectors

## Gates

`cargo test --workspace` · `cd solidity && forge test` · `cd js && node --test`
· drift: regenerate and `--check`.

## Consumers

- **autolift**: `ApplyCoreBatch` (generated executor replaces the
  hand-rolled `applyActions` opcode stream; legacy ALB1 paths stay live).
  Settle-flow gas is ~0.6% *under* the hand-rolled interpreter.
- **markets**: `EventBatcher` (deposit-many/redeem in one program).
