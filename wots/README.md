# @mythdao/wots-c — WOTS+C over Keccak-256 (standard)

One WOTS+C variant, one spec, four implementations that agree bit-for-bit.
See `spec/SPEC-wots-c.md` (normative) and `vectors/wots-c.json` (the pinned
cross-language vectors).

```
spec/SPEC-wots-c.md     parameters, encodings, vectors
src/WotsC.sol           library: tweakable hash, chain, leaf, verify (81,891 gas)
src/WotsCLinkable.sol   a contract configured ONCE, trustlessly, by a signature
src/WotsCAccount.sol    ERC-4337/1271 account whose key rotates every signature
src/WotsCRegistry.sol   pin a public key to a name, once, by signature
src/WotsCProxy.sol      ERC-1967 proxy (the upgradeable form; same targets)
src/WotsCFactory.sol    permissionless deploys (plain + proxy)
src/IWotsCVerifier.sol  the verify(publicKey, message, signature) seam
rust/                   reference signer/verifier (sha3 crate)
js/                     signer/verifier (@noble/hashes), browser-capable
vectors/                wots-c.json
test/                   17 forge tests: vectors, link, account, blob
```

## Uses

1. **Dependency-cycle links.** `WotsCLinkable`: a contract takes a pre-signed
   signature over `(role, address(this), counterpart)` at construction and
   registers the link once. The signature cannot be replayed or retargeted (the
   address is in the signed context), and a WOTS+C key signs once, so one key
   per directed edge.
2. **A stateful floret signer.** `WotsCAccount`: `validateUserOp` / ERC-1271
   verify against the current key, then pin the *next* public key from the
   signature. A leaked signature or key signs at most once.
3. **Build-time artifact signing** (`websites`).

## Both forms, permissionless

Every contract ships plain (constructor) and upgradeable (ERC-1967 proxy,
`initialize`). The proxy targets are the same implementation contracts; there
is no owner, no admin, and `initialize` can be called by anyone (the signature
is the permission).

## Tests

```sh
cd wots/rust && cargo test                       # 2 (vectors + roundtrip)
cd wots       && node --test js/test/            # 5 (cross-language vectors)
cd wots       && forge test                      # 17 (vectors, link, account, blob)
```
