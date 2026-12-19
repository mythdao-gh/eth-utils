# @mythdao/auth — token-native authorizations

`transferWithAuthorization`-style methods for the stack's ERC-20s. Smart
accounts make Permit2 unusable (Permit2 verifies via `ecrecover`-shaped
assumptions), so authorization lives in the token itself, verified via
`SignatureChecker.isValidSignatureNow` — EOAs and ERC-1271 contracts
(including SLH-DSA Cells) work with zero special-casing.

## Contracts

- **`AuthCore`** — the base: ERC-7201-storage EIP-712 domain
  (proxy-safe — the domain propagates through beacon proxies, unlike OZ's
  immutable-domain `EIP712`), nonce state `unused/used/canceled`, strict
  EIP-3009 window semantics (`validAfter`/`validBefore`), and
  `cancelAuthorization`.
- **`AuthToken`** — the ERC-20 surface: `transferWithAuthorization`,
  `receiveWithAuthorization` (payee-only), `approveWithAuthorization`,
  `cancelAuthorization`, with virtual `_authTransfer`/`_authApprove` hooks
  (fakeable routes `_authTransfer` through its real+fake proportional
  move). Typehashes are canonical EIP-3009 — qrly's `eip3009` envelope
  kind works verbatim.

Domain: `name` = the token's ERC-20 name, `version` = "1",
`verifyingContract` = the (proxy) address — per instance; never cache
domain separators by token name.

## Tests

`forge test` — 12 tests: EOA + 1271 paths, replay, window bounds, cancel
permanence, payee-only receive, domain binding, and the differential fuzz
(authorized ≡ direct end state; garbage auth never moves funds).
