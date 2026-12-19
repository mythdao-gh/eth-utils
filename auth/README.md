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

`KeyRegistry` is a **permissionless** on-chain directory of an account's
**encryption** public keys — keys others use to encrypt to that account. It is a
key directory, not a signature scheme: publishing, replacing, and revoking a key
is an AuthCore authorization (`SignatureChecker` → ecrecover for EOAs, ERC-1271
for smart accounts), so Sphinc SLH-DSA wallets, Safes, and EOAs all authorize
identically.

Permissionless by design — there is **no admin, no verifier registry, and no
kind allowlist**. Only the account itself may publish for itself or revoke its
own keys. That is the whole authority model:

- The registry is a bulletin board, not a trust anchor. It records what an
  account says its keys are; readers decide what to encrypt to.
- A key kind cannot be verified by the chain in general: encryption keys have no
  chain-checkable possession property (the account does not hold the private
  half), so a verifier hook would only cover the checkable subset while
  implying the rest are vetted. That implication is the hazard, so the hook is
  absent.
- Autoresearched schemes are first-class: a new scheme is usable the moment its
  naming convention is agreed — no admin action, no upgrade, no gatekeeping.
- Registering bogus keys is outside the threat model, exactly like publishing a
  bogus address: it only affects people who chose to encrypt to that account.

### Kinds are scoped and pinned by convention

A kind name is a canonical string; its on-chain id is `keccak256(name)`. The
name carries its provenance and an exact pin, so two tools that follow the
convention agree on the id without sharing a registry:

| Origin            | Suffix         | Example                        |
| ----------------- | -------------- | ------------------------------ |
| a standard        | `.std.<hash>`  | `ml-kem-768.std.nist.fips.203` |
| a published paper | `.pub.<hash>`  | `my-scheme.pub.0x9f2c…`        |
| autoresearch      | `.ar.<commit>` | `cell-kem-ar.0x41ab…`          |

The pin names the exact revision of the standard, paper, or commit whose key
encoding the bytes follow. The registry does not parse or enforce the
convention — it only hashes the name — but a consumer that cares checks the pin
itself. (Note the `.ar.` form is hyphenated: `<scheme>-ar.<commit>`.)

### Scopes

Every key names the traffic it serves (`scope`; `bytes32(0)` = the account
default). Scope is the addressable unit other layers build on — a group
conversation publishes a key under the conversation's scope, an inbox uses the
default. Superseding a key retires it atomically, so a reader that always takes
the newest key never encrypts to a retired one.

Contracts: `KeyRegistry.sol`. Tests: `KeyRegistry.t.sol` (15) — canonical kind
ids, the pin as part of identity, any kind publishable with no admin,
scope filtering, supersede-revokes-atomically, revocation permanence,
no-cross-account writes, signature required, ERC-1271 contract account, empty
key/kind rejection, duplicate rejection, expired authorization.

The TypeScript client is `@mythdao/contract-api` → `key-registry.ts`
(`kindName.std/pub/ar` helpers, `domainSeparator`/`kindIdOf`/`keyHash` pinned
equal to the contract by `tests/key-registry.test.mjs`).
