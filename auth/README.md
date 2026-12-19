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

## Encryption key registry (PKI)

`KeyRegistry` is an on-chain directory of an account's **encryption** public
keys — keys others use to encrypt to that account. It is a key directory, not a
signature scheme: publishing, replacing, and revoking a key is an AuthCore
authorization (`SignatureChecker` → ecrecover for EOAs, ERC-1271 for smart
accounts), so Sphinc SLH-DSA wallets, Safes, and EOAs all authorize identically.

Design consequences:

- **The account cannot prove possession** of an encryption key (it usually does
  not hold the private half). Authorization is ownership; possession proof is
  optional and owned by the key kind's verifier.
- **Key kinds are pluggable**, identified by `keccak256(kind)`. The registry
  never interprets key bytes — each kind registers an `IKeyVerifier` that
  defines what "possession" means. Kinds with no verifier are still storable and
  discoverable; they simply cannot make a possession claim.
- **Scopes** (`bytes32 scope`, `bytes32(0)` = default) let an account publish
  keys for specific traffic — the addressable unit a group layer can use.
- **Discovery prefers the newest**: `recipientKeys` returns active keys newest
  first, so callers can encrypt to `keys[0]` safely.

Contracts: `KeyRegistry.sol`, `IKeyVerifier.sol`. Tests: `KeyRegistry.t.sol`
(12) — canonical kind ids, scope filtering, supersede-revokes-atomically,
revocation permanence, only-the-account, signature required, ERC-1271 contract
account, unknown kind storable-but-not-provable, verifier delegation, admin gate,
per-kind disable.

The TypeScript client is `@mythdao/contract-api` → `key-registry.ts`
(`domainSeparator` and `keyHash` pinned equal to the contract by
`tests/key-registry.test.mjs`).
