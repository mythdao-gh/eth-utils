# @mythdao/governance — MultiBeacon, structures, signed votes, committees

One beacon, a set of contracts, a pluggable governance structure — plus the
signed-vote and committee machinery the futarchy uses to send transactions.

See `spec/SPEC-governance.md` (normative).

```
src/MultiBeacon.sol            id => implementation; structure per id (or default); no owner
src/GovernedProxy.sol          ERC-1967 beacon slot + id slot; ctor(beacon, id, initData)
src/IGovernedProxy.sol         read shape: beacon(), id(), implementation()
src/IGovernanceStructure.sol   isAuthorized(id, caller, next, proof); canSetStructure(caller, proof)
src/structures/NullStructure.sol         "permissionless": never authorizes, can never be left
src/structures/OwnedStructure.sol        one owner address
src/structures/CommitteeStructure.sol    the committee (weighted signatures)
src/structures/FutarchyStructure.sol     the executor after a passed decision
src/structures/AuthorityStructure.sol    an IGovernanceAuthority-backed predicate
src/IGovernanceAuthority.sol   config seam: isAuthorized(core, caller, selector, data)
src/IGovernanceOwner.sol       owner shape: execute(to, value, data)
src/OwnedAuthority.sol         multi-tenant: one owner per core
src/AuthVote.sol               EIP-712 envelopes (vote + committee tx), 1271-uniform verification
src/Committee.sol              weighted signer set that signs and sends a batch
src/GovernanceExecutor.sol     the futarchy's outflow: propose(calls), execute(id) after pass
src/BeaconRegistry.sol         optional name => (beacon, id, proxy) log (admin-written; not a trust source)
src/BeaconResolver.sol         in-place UUPS -> MultiBeacon shim (keeps the address; never clear the impl slot)
src/Initializable7201.sol      per-core initializer helper (onlyInit/reinitializer/_disableInitializers/erc7201Slot)
src/GovernedProxyFactory.sol   CREATE2 deploys of GovernedProxy
js/readGovernedProxy.js        readGovernedProxy(provider, addr) + idOf(name)
spec/SPEC-governance.md        the normative description
test/                          forge: 40 tests; js: 5 tests
```

## Migrating a contract to the beacon proxy shape (the proven recipe)

Every wave-1/2 core in the link (markets, fakeable, sphinc-wallet, autolift,
sc, refuje, attest, flow, guard, blobs, corelay, steel-restole) was moved this
way — the steps are mechanical:

1. **core**: no owner, no in-core `upgradeTo`/`_authorizeUpgrade`. Storage →
   an ERC-7201 namespaced slot (compute the slot; never type a literal) +
   `initialize(...)`; the constructor locks the shared implementation
   (`_disableInitializers()`, or `Initializable7201`).
2. **config gate** (what used to be `onlyOwner`): an `authority` seam —
   `authority` + `bootstrapOwner`; `onlyOwner` normally checks
   `msg.sender == bootstrapOwner` while `authority == 0`, else
   `IGovernanceAuthority(authority).isAuthorized(address(this), msg.sender, msg.sig, msg.data)`.
   Add `setAuthority(address)` (owner-only, one-shot, refuse zero) and make
   `owner()` return 0 once the gate is handed over. `OwnedAuthority` is the
   bootstrap authority; in production it is a governance object (an executor or
   a committee).
3. **proxy**: `GovernedProxy(beacon, id, initData)`; `initData` is the
   `initialize(...)` call (atomic with the deploy). `id` =
   `keccak256(utf8("<repo>.<Contract>"))`.
4. **beacon**: `MultiBeacon(structure)`; `registerCore(id, impl, proof)` first
   (one-time, gated by the default structure's `canSetStructure`), then any
   proxy for that id. Register `bytes32(0)` → the same core if a legacy reader
   calls the no-arg `implementation()`.
5. **one beacon per contract** (a set is fine; never register one contract on
   two beacons).
6. **read path**: `readGovernedProxy(provider, addr)` → `{beacon, id,
   implementation, isProxy}` is function-first (`beacon()` 0x59659e90 / `id()`
   0xaf640d0f), slot fallback; `deploy check` and the Rust `read_gate_code`
   mirror it.
7. **address preservation**: only for a live address that must not move — install
   `BeaconResolver(beacon, id)` in the existing ERC-1967 implementation slot and
   **never clear it** (a codeless delegatecall succeeds with empty return). A
   legacy `upgradeTo` then reverts. Nothing deployed ⇒ use a fresh
   `GovernedProxy` and skip the shim.

The core's state survives a swap because it lives in the proxy; the
structure's `setImplementation(id, next, proof)` is the only upgrade path.

## Rules in one line each

- One `MultiBeacon` serves a **set** of contracts (ids), with a governance
  structure per id or a default.
- `registerCore` is one-time, gated by the default structure; `setImplementation`
  by `structureOf(id)`; `setStructure` by the **current** `structureOf(id)`
  (a `NullStructure` id is permanently frozen).
- `implementation()` (no-arg) is **id 0 only**; a non-zero-id proxy reads
  `implementation(id)`.
- "Permissionless" is a structure (`NullStructure`), not a beacon type; an
  *immutable contract* (nothing to govern) is not wrapped at all.
- A core has no owner/admin; per-proxy config is initialize-set ERC-7201
  storage; config goes through an injected `authority`.
- A vote / committee tx is an EIP-712 authorization verified with
  `SignatureChecker`-style 1271 support; a relayer sends it; the digest commits.
- Proof inputs: beacon + id + implementation (a pinned program hash sits
  alongside, not replaced).

## Test

```sh
forge test             # 40 tests
node --test js/test-read.mjs   # 5 tests
```
