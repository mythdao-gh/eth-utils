# Flow-encoding system (GKE1): display, interpreters, and the inflated format

Status: IMPLEMENTED v1 (2026-10-31). Builds on `@mythdao/flow-encoding` (the GKE1
format + validator, utils 7ad1a6e). Nothing here is implemented yet.

## Purpose

GKE1 templates are compact and machine-friendly — which makes them opaque
at exactly the moment that matters most: a user (or their smart account) is
about to sign/execute a pre-rendered flow they did not write. The rule this
system implements: **the user must always be able to know what is going on
— and when the stakes demand it, the wallet must be able to PROVE the
reviewed thing is the executed thing.**

Four components:

1. **Display** — wallitify renders a GKE1 flow for human review, next to
   the typed-data/personal-sign displays.
2. **contract-api interpreter** — executes a GKE1 flow off-chain:
   substitute placeholders, produce calls and signatures, drive them
   through the contexts (direct / Multicall3 / batchcalls).
3. **Solidity interpreter** — executes the INFLATED form on-chain.
4. **The inflated format + deflator** — a derived, typed-data-only
   representation of a flow, produced by inflators (Rust + TS), consumed by
   a Solidity deflator that reconstructs the execution in-contract or
   inside a Steel zkVM proof.

The inflated path is the high-assurance one: the user signs typed data they
can read; the deflator PROVES (in-contract or in-guest) that the typed data
they read corresponds to the executable program that runs.

## Component 1 — Display (wallitify)

A `FlowDisplay` alongside the existing signing displays
(`extension/src/ui/approval/signing-display.ts` pattern):

- Renders a flow as an ordered step list: each step's kind (send / call /
  sign), decoded ABI call (method name + named args from the `$abi`
  signature), typed-data steps via the existing `formatTypedData`, and
  `$bytes`/`$concat` as hex with a "raw bytecode" label.
- Placeholders rendered as their RESOLVED values with the source labeled
  (`<me>` → the account address, `<amount:tip>` → the entered amount +
  label, `<sig:N>` → "signature from step N").
- Every display carries the flow's canonical-JSON hash (the binding the
  stream/dApp verifies) so a reviewer can cross-check out-of-band.
- UNSUBSTITUTED templates get a distinct "template — values not yet bound"
  presentation (placeholders highlighted), because reviewing a template and
  reviewing an instance are different acts.

## Component 2 — contract-api interpreter

`src/core/flow.ts`:

```ts
executeFlow(flow: FlowExpr[], ctx: SubstitutionContext, exec: Context): AsyncGenerator<FlowEvent>
```

- Substitution: `{ me: Address, amounts: Record<string, bigint>,
  signatures: Map<number, Hex>, now: () => bigint }` — resolves every
  placeholder per the validator's rules; unresolved or extra placeholders
  are hard errors.
- Produces `ContractCall[]` + sign requests in flow order; `<sig:N>` forces
  ordering (step N's signature is collected before any step referencing it
  executes); drives them through the caller's chosen context (direct,
  Multicall3, or a batchcalls program — GKE1 `$abi` nodes map onto
  batchcalls ops when the target has a generated executor).
- The interpreter NEVER substitutes inside `$bytes` (validator-enforced)
  and re-validates the flow after substitution (a resolved template must
  still be a valid flow — no placeholder may survive).

## Component 3+4 — the inflated format and the deflator

### The problem

A GKE1 flow containing `$bytes` (pre-encoded calldata) cannot be reviewed
field-by-field — the user sees hex. For cases where the user MUST know
exactly what happens (large amounts, unfamiliar dApps, smart-account
authorizations), opacity is disqualifying.

### The inflated format (GKE1-I)

A derived representation in which **everything is EIP-712 typed data** —
no `$bytes`, no `$concat`, no `$abi`-encoded blobs:

- Every `$abi` call inflates to a typed-data struct: a `Call` type with
  `{ target, selector, args: Typed[] }` where args are fully typed per the
  method signature.
- `$bytes` nodes are FORBIDDEN to inflate opaquely: inflation requires
  decoding them against a known interface; an undecodable `$bytes` fails
  inflation (which is the correct behavior — an opaque blob must not reach
  a must-review flow).
- The flow becomes one typed-data document: `Flow{ steps: Step[] }` with
  `Step = Call | Sign | Send`. This is what the user signs (one signature
  authorizes the reviewed flow) and what wallitify's typed-data display
  renders natively.

### Inflators (Rust + TS, differential)

- TS: `encoding/src/inflate.ts` — GKE1 → GKE1-I. Uses an interface
  registry (method selector → canonical types) so `$bytes` decode into
  typed args.
- Rust: `batchcalls`-adjacent `crates/flow-inflate` — the same transform,
  used by hosts (and inside guests where useful). Golden-vector identity
  between the two inflators is the differential gate (the funds-data-v2
  lesson: byte-identity is tested, not assumed).

### The deflator (Solidity / Steel)

The inverse: GKE1-I → the executable program.

- **Solidity deflator** (`auth/` or a new `flow/` package): decodes the
  inflated typed-data struct and reconstructs the exact calldata per step
  (re-encoding args per the declared types), then executes (or emits the
  calls for an executor context). The correctness claim is a BIDIRECTIONAL
  identity: `deflate(inflate(flow)) ≡ flow` as executed effects — proven by
  differential tests, not by construction.
- **Steel deflator**: the same reconstruction inside a risc0 guest; the
  journal carries the calls; the chain verifies one proof and executes —
  the batchcalls guarded path (`_runBatchSteel` / `_runBatchProven`) is
  exactly this shape. This is for when even the deflator's gas or
  on-chain code size is disqualifying.
- The deflator NEVER trusts the inflated form's `selector` field blindly:
  it re-derives the selector from the declared types and requires equality
  (a mismatched selector/types pair is an inflation forgery).

### When each path is used

| Need | Path |
|---|---|
| Efficient execution, trusted/template-known flow | contract-api interpreter (Component 2) |
| User review, wallet-side | Display (Component 1) over the raw flow |
| User MUST provably know, on-chain enforcement | Inflate → user signs typed data → Solidity deflator executes |
| Same but gas/size-constrained or privacy-relevant | Inflate → Steel deflator in-guest → proof-guarded batch |

## Security rules (load-bearing)

1. The validator (already landed) gates every parser entry point —
   templates AND inflated forms.
2. Inflation refuses opaque `$bytes` — a must-review flow cannot contain
   undecodable bytecode.
3. The deflator re-derives selectors; selector/typehash mismatch reverts.
4. Differential gates: TS inflator ≡ Rust inflator (byte-identity on
   golden flows); deflate(inflate(x)) executes with effects ≡ x on golden
   flows; wallitify display digests match the contract-api interpreter's
   canonical hash.
5. `<sig:N>` references must be acyclic and forward-only (step N < current
   step) — enforced at validation.

## Milestones

- [x] **F-1** contract-api interpreter (`src/core/flow.ts`): substitution +
  execution over contexts; placeholder-resolution errors; `<sig:N>`
  ordering. Unit tests incl. ordering and failure modes.
- [x] **F-2** wallitify FlowDisplay component (template + instance modes,
  canonical hash line), unit tests. DEVIATION: approval-page integration
  moves to F-7 — the router has no flow request kind yet; the component
  and formatter are ready for it.
- [x] **F-3** TS inflator + interface registry + golden vectors.
- [x] **F-4** Rust inflator (`crates/flow-inflate` in batchcalls) +
  byte-identity differential vs TS.
- [x] **F-5** Solidity deflator (re-encode + selector re-derivation +
  execute) + forge differential suite (deflate(inflate(x)) ≡ x effects).
- [x] **F-6** Steel path: guest-side `flow_inflate::deflate_steps` (pure
  Rust, differential-pinned byte-identical against the TS+Solidity vector)
  + `SteelFlowExecutor` (proof-gated: one proof over sha256(journal) of
  abi.encode(sourceHash, tos, datas, values), then atomic execution).
  RESOLVED (post-v1): a real guest image now exists — flow-deflate-guest
  (risc0, deflates via flow-inflate and commits the executor journal) +
  flow-deflate-host (ExecutorEnv runner); the forge gate executes the
  guest-produced journal through SteelFlowExecutor and pins the journal
  round-trip byte-identically.
- [x] **F-7** wallitify "must-know" path: the signing approval detects a
  GKE1-I payload, renders it, and shows the deflator binding (the
  program-hash the signature authorizes).

## Open questions

1. ~~**Interface registry scope**~~ RESOLVED: curated in-repo table;
   unknown selector = inflation failure. Scope can be expanded later.
2. **GKE1-I signing domain**: one domain per verifying contract (the
   deflator's address) vs a flow-specific domain? Lean: deflator-contract
   domain — the deflator is the thing being authorized.
3. **Does inflation preserve `<me>` as a typed field or resolve it?** Lean:
   GKE1-I keeps placeholders as typed fields with a sentinel value + the
   wallet fills at signing (the user reviews the RESOLVED display but signs
   the template-typed data with their address bound in the domain? no — in
   a `signer` field). Decide at F-3.
4. **Steel deflator journal shape**: batchcalls program directly (lean) vs
   a flow-specific op set.

## Coordination

- qrly (t-adef): the reference encoder plugs into `utils/encoding` behind
  the validator; their flow steps compile to GKE1 and (for must-review
  donations) to GKE1-I.
- The Steel deflator (F-6) reuses autolift's risc0 harness; no new proving
  infra.
