# @mythdao/governance — MultiBeacon, structures, signed votes, committees

One beacon, a set of contracts, a pluggable governance structure — plus the
signed-vote and committee machinery the futarchy uses to send transactions.

See `SPEC.md` (normative).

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
test/                          forge: 43 tests; js: 5 tests
```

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
forge test             # 43 tests
node --test js/test-read.mjs   # 3 tests
```
