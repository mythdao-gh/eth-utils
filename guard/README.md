# @mythdao/guard — compartment guard (Hydra model)

N diverse implementations of a functionality all guard one asset. A break
of any module disables it, unseals its sealed bounty to the breaker, and
locks exec until repair. The asset survives unless ALL modules fail.

- `src/CompartmentGuard.sol` — the guard + module registry + bounty escrow.
- `SPEC.md` — the self-contained interface doc (hydra compartment):
  reimplement a module (or the guard) from the spec alone.
- `test/Guard.t.sol` — the two-module break → shutoff → bounty →
  repair-from-locked cycle (the first compartment: smart accounts).

Run: `forge test`.
