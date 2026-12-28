# SPEC-governance — MultiBeacon, governance structures, signed votes

Version 1. Normative. An independent implementation can be built from this
document alone.

## 1. The id string

A contract's id in a beacon's set is `keccak256(utf8("<repo>.<Contract>"))`
(e.g. `blobvernance.DataRegistry`, `steel.BatchHard`, `markets.Event`). A
sub-family may use a path (`markets.futarchy.FutarchyDecision`). The id is a
**name**, not an address; a version is in the implementation address, not in
the id.

## 2. MultiBeacon

One beacon holds a **set** of contracts: `bytes32 id -> address implementation`,
plus a governance structure per id (or a default). It has **no owner**.

```
constructor(IGovernanceStructure defaultStructure)
implementation(bytes32 id) -> address      // the core for an id
implementation() -> address                // IBeacon compat: id 0 ONLY
ids() -> bytes32[]
structureOf(bytes32 id) -> IGovernanceStructure   // per-id override, else default
defaultStructure() -> IGovernanceStructure
registerCore(bytes32 id, address impl, bytes proof)
setImplementation(bytes32 id, address next, bytes proof)
setStructure(bytes32 id, IGovernanceStructure next, bytes proof)
setDefaultStructure(IGovernanceStructure next, bytes proof)
```

Rules (all MUST):

1. `implementation()` (no-arg) returns the **id-0** implementation only. A proxy
   whose id is non-zero MUST NOT rely on it.
2. `registerCore` is **one-time**: it reverts if `id` is already set (there is
   no overwrite path that bypasses `setImplementation`), and it is gated by the
   **default structure's** `canSetStructure`. A new id starts at the default
   structure.
3. `setImplementation` requires `structureOf(id).isAuthorized(id, msg.sender,
   next, proof)` and reverts for an unknown id.
4. `setStructure(id, …)` is gated by the **current** `structureOf(id)` (not the
   default), so a `NullStructure` id can never be re-governed.
5. `setDefaultStructure` is gated by the current default structure's
   `canSetStructure`.
6. Zero addresses revert everywhere.

## 3. Governance structures

```
interface IGovernanceStructure {
    function isAuthorized(bytes32 id, address caller, address next, bytes calldata proof) external view returns (bool);
    function canSetStructure(address caller, bytes calldata proof) external view returns (bool);
}
```

- **NullStructure** — "permissionless": always false for both; can never be
  left. An id with it is permanently frozen. This is distinct from an
  *immutable contract*, which is not wrapped at all.
- **OwnedStructure(owner)** — one address; `transferOwnership` is owner-only.
  Over an **authorization-critical** core (a verifier) the owner MUST NOT be an
  EOA, not even during bootstrap.
- **CommitteeStructure(committee)** — the caller must be the committee; the
  committee's own weighted signature gate is what authorizes the call.
- **FutarchyStructure(executor)** — the caller must be the executor (a passed
  futarchy decision's outflow); `setExecutor` is executor-only.
- **AuthorityStructure(authority, subject)** — `authority.isAuthorized(subject,
  caller, selector, proof)`; the selectors are `setImplementation(bytes32,
  address, bytes)` and `setStructure(bytes32, address, bytes)`.

## 4. GovernedProxy

A proxy that stores the beacon (ERC-1967 beacon slot
`keccak256("eip1967.proxy.beacon") - 1`) and its **id** (slot
`keccak256("mythdao.governance.proxy.id") - 1`).

```
constructor(address beacon, bytes32 id, bytes initData)   // initData delegatecalled atomically
beacon() -> address
id() -> bytes32
implementation() -> address          // beacon.implementation(id) — the read helper
fallback: delegatecall(beacon.implementation(id))
```

The proxy address is the identity: state, EIP-712 domain, CREATE2-derived
addresses, signed bindings, caches and proof inputs all use it. An init call is
atomic with the deploy (`constructor`); a missed initializer is an open door.

## 5. Cores

A core is the implementation behind a `GovernedProxy` for a contract that **can
have governance** (config, an authority, upgradeable state). Rules:

1. No `owner`, no `admin`, no `upgradeTo`, no `_authorizeUpgrade` in the core.
2. Per-proxy config is initialize-set storage (ERC-7201 namespaced slots with
   gaps), called atomically at deploy.
3. Config that used to be owner-gated consults an `authority`:
   `authority.isAuthorized(address(this), msg.sender, selector, data)` (the
   `IGovernanceAuthority` shape). `address(0)` means "no config".
4. A contract with **nothing to govern** is not wrapped: plain deployment, no
   core, no beacon.

## 6. AuthVote — signed votes

EIP-712 envelopes, `AuthCore` semantics (random 32-byte nonce, `validAfter` /
`validBefore`, consume-once, cancel), verified scheme-uniformly (EOA `ecrecover`
or ERC-1271 `isValidSignature` == `0x1626ba7e`).

```
VoteAuth(bytes32 proposalId, uint8 choice, uint256 amount, uint256 validAfter, uint256 validBefore, bytes32 nonce)
CommitteeTx(address committee, uint256 chainId, uint256 nonce, bytes32 callsHash)
```

- A signed vote is one-shot; `consume` marks the nonce used, `cancel` marks it 2.
- A relayer may submit; the digest commits to the exact choice/amount/round, so
  the relayer cannot change it.

## 7. Committee — weighted signers that send transactions

- Members carry `uint16 weightBps` summing to **10 000**; `thresholdBps` in
  `[5000, 10 000]`.
- `setRoster` / `setElector` are `elector`-only (the futarchy executor after a
  passed decision).
- `execute(targets, values, datas, Signed[] sigs)` — each signature is verified
  against `CommitteeTx(committee, chainId, nonce, keccak256(abi.encode(targets,
  values, datas)))`; a signer must be on the roster, appear once, and the summed
  weight must reach the threshold; the nonce increments and the batch runs
  (revert-all).
- `execute(to, value, data)` (the `IGovernanceOwner` shape) is `elector`-only.

## 8. GovernanceExecutor — the futarchy's outflow

- `propose(decider, Call[] calls)` registers a proposal (id = `keccak256(abi.
  encode(decider, calls, index, chainId, address(this)))`).
- `execute(id)` is permissionless **after** `decider.passed()` is true: it runs
  the batch atomically, once, and marks `executed`.
- The executor's address is the canonical governance owner (a
  `FutarchyStructure`'s executor, a `Committee`'s elector, an authority's
  governor).

## 9. Proof-input binding

A view re-derived from calldata + block header alone does not pin semantics once
the contract is a proxy. A proof/attestation over a proxy MUST include the
**beacon, the id, and the implementation (or its version)** as public inputs;
an upgrade is an explicit input change. A **pinned artifact/program hash** (a
zkVM image id, a program blob hash, a receipt verifier) is a *separate* input:
it survives an implementation upgrade and sits alongside beacon+id+impl, not
replaced by it.

## 10. Read helper

Solidity: `IGovernedProxy{beacon(), id(), implementation()}`.
JS: `readGovernedProxy(provider, addr) -> {beacon, id, implementation, isProxy}`
— a plain address answers `isProxy: false`; `idOf(name)` is
`keccak256(utf8(name))`.

## 11. Vectors

`test/MultiBeacon.t.sol` (12), `test/Committee.t.sol` (9),
`test/AuthVote.t.sol` (6), `test/GovernanceExecutor.t.sol` (7), and
`js/test-read.mjs` (3).
