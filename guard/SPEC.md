# Compartment Guard — interface spec (hydra compartment)

This document is SELF-CONTAINED. An independent implementation of a
guard MODULE (or of the guard itself) can be built from this spec alone,
without reading the reference implementation's source. Implementation
diversity is the security property; this doc is the breakaway artifact.

## Model

A **CompartmentGuard** holds a guarded asset (ETH in v1) and a registry
of N **modules** — DIVERSE implementations of one functionality (e.g. an
execution path for a smart account). All active modules may `exec` the
asset. A demonstrated **break** of any module disables it, pays its
sealed bounty to the breaker, and **locks `exec` globally** until the
broken module is repaired. The asset survives any break of < N modules.

## Module interface (what a diverse implementation MUST expose)

A module is a contract at `impl` with:

```solidity
/// Execute the guarded action through this module's own mechanism.
/// The guard calls this with (to, data, value). MUST move `value` wei
/// of the module's OWN funds to `to` with calldata `data`, or revert.
function execute(address to, bytes calldata data, uint256 value) external;

/// Self-check. The guard calls this during a break claim with arbitrary
/// `evidence`. A HEALTHY module returns true; a module that has deviated
/// (e.g. would execute an unauthorized action) returns false or reverts.
function challenge(bytes calldata evidence) external view returns (bool);
```

A module is DIVERSE when its `execute` path is independent of the other
registered modules' (different account system, different signer scheme,
different code lineage). Two modules sharing a bug are not diverse.

## Guard interface

```solidity
struct GuardModule { address impl; uint8 state; uint256 bounty; address breaker; }
// state: 0 = Active, 1 = Disabled (broken), 2 = Repairable

function registerModule(bytes32 id, address impl) external payable;  // admin; msg.value seals the bounty
function exec(bytes32 id, address to, bytes calldata data, uint256 value) external;  // any caller, ACTIVE module, exec unlocked
function claimBreak(bytes32 id, bytes calldata evidence) external;   // permissionless
function repair(bytes32 id, address newImpl) external;               // admin; works from the locked state
function modules(bytes32 id) external view returns (GuardModule);
function moduleCount() external view returns (uint256);
function execLocked() external view returns (bool);
```

### Semantics

- `exec(id, to, data, value)` — reverts `ExecLockedError` if
  `execLocked`; reverts `ModuleNotActive` unless `modules[id].state == 0`;
  otherwise calls `impl.execute(to, data, value)` and requires success.
- `claimBreak(id, evidence)` — the module must be Active. The guard calls
  `impl.challenge(evidence)`; if it returns `true` (healthy), reverts
  `BreakNotVerified`. Otherwise: state → Disabled, `breaker` → caller,
  `execLocked` → true, the sealed `bounty` transfers to the caller.
- `repair(id, newImpl)` — admin only; the module must NOT be Active.
  Sets `impl = newImpl`, state → Active, clears `breaker`. `execLocked`
  clears only if NO module remains non-Active (repair-from-locked is
  allowed; exec re-enables once everything is repaired).

## Guarantees (the security property)

- A single break cannot drain the asset: it disables one module and
  locks exec for all.
- A break is PERMISSIONLESS to claim but must be VERIFIED (the on-chain
  challenge) — an unbroken module rejects the claim.
- The bounty is sealed at registration (credible) and paid only on a
  verified break (bounded).
- Repair is always possible from the locked state; the asset is
  recoverable, never bricked by a break.

## v1 scope / v2 extension

- v1 break verification is the on-chain `challenge` self-check. A v2 MAY
  require a zk proof of deviation (a Steel-style verifier seam) for
  breaks the module cannot self-detect.
- v1 guards native ETH. An ERC-20 variant holds the token and passes an
  allowance to `execute`.

## Reference vectors

- Register two modules with 1 ETH bounties; fund the guard with the
  asset. `exec` through module A succeeds.
- `claimBreak` on a module whose `challenge` returns false: bounty
  transfers to the caller, `execLocked` becomes true, `exec` through the
  OTHER module reverts `ExecLockedError`.
- `repair(id, freshImpl)`: `execLocked` clears; `exec` through the
  repaired module succeeds.
