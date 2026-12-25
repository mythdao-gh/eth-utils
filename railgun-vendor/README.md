# Vendored RAILGUN dependency chain

Vendored dist copies of the RAILGUN packages this repo depends on, patched onto
**attested** noble releases so the workspace passes `pnpm` supply-chain policy
(`trustPolicy: no-downgrade` in `../pnpm-workspace.yaml`).

## Why

`trustPolicy: no-downgrade` flagged three pins as trust downgrades (a newer
release lost the SLSA provenance an earlier one had — "possible package
takeover"), and **no attested version existed inside the parents' semver
ranges**:

- `@noble/ed25519@1.7.5` — required as `^1.7.1` by `@railgun-community/engine`
  9.9.1 and `@railgun-community/wallet` 11.3.5; the attested 2.x/3.x line is a
  breaking API.
- `@noble/secp256k1@1.7.2` — required as `^1.7.1` by `@waku/enr` 0.0.33; the
  attested 2.x line is a breaking API.
- `@railgun-community/waku-broadcaster-client-web@10.0.1` — latest release,
  itself unattested.

All parents were at their own latest releases, so bumping could not fix it.
These packages are now vendored here as workspace packages and wired in via
`overrides: workspace:*` (including for transitive consumers such as
`@waku/core` / `@waku/sdk`).

## What is vendored

| Dir | Upstream | Patch |
| --- | --- | --- |
| `engine` | `@railgun-community/engine@9.9.1` (MIT) | noble 1.x → `@noble/curves@2.5.1` + `@noble/hashes@2.5.1` |
| `wallet` | `@railgun-community/wallet@11.3.5` (MIT) | noble 1.x → curves/hashes 2.x |
| `shared-models` | `@railgun-community/shared-models@8.2.3` (MIT) | none (packaging only: peer pin relaxed to `^6.14.3`) |
| `waku-broadcaster-client-web` | `@railgun-community/waku-broadcaster-client-web@10.0.1` (MIT) | none (packaging: dropped `patch-package` postinstall, added missing `ethers` dep) |
| `waku-enr` | `@waku/enr@0.0.33` (MIT OR Apache-2.0) | `@noble/secp256k1` 1.x → `@noble/curves@2.5.1` |
| `noble-post-quantum` | `@noble/post-quantum@0.7.1` (MIT) | none — byte-identical copy; 0.7.1 is unattested and ts-mls peers on it |

Only `dist/` + manifest are vendored (no upstream src/tests/tooling). Package
versions are kept identical to upstream so peer ranges keep matching; the
packages are private to this workspace (never published).

## noble 1.x → 2.x API mapping (the actual code changes)

All changed lines are marked with `// VENDORED:` comments.

- `@noble/ed25519` → `{ ed25519 }` from `@noble/curves/ed25519.js`;
  `getPublicKey`/`sign`/`verify` are sync in 2.x.
- `ed25519.utils.sha512` → `sha512` from `@noble/hashes/sha2.js`
  (engine `keys-utils.js`).
- `ed25519.utils.invert` → `invert` from `@noble/curves/abstract/modular.js`.
- `ed25519.CURVE.l` / `.n` → `ed25519.Point.CURVE().n` (same subgroup order).
- `ed25519.utils.randomBytes(32)` → `ed25519.utils.randomSecretKey()`.
- `Point.fromHex(uint8Array)` → hex-string-strict in 2.x; byte inputs are
  converted with `bytesToHex` first (or `Point.fromBytes`).
- `point.toRawBytes()` → `point.toBytes()`.
- `ed.getSharedSecret(priv, pub)` (wallet `crypto.js`) →
  `x25519.getSharedSecret(ed25519.utils.toMontgomerySecret(priv),
  ed25519.utils.toMontgomery(pub))`.
- `@noble/hashes/sha256` subpath → `@noble/hashes/sha2.js`; 2.x hash functions
  require `Uint8Array` (1.x accepted strings), so string inputs go through
  `utf8ToBytes` (engine `x-cha-cha-20.js`).
- secp256k1 (waku-enr `crypto.js` / `v4.js`): `@noble/secp256k1` →
  `{ secp256k1 }` from `@noble/curves/secp256k1.js`; `sign` is sync,
  `{recovered: true, der: false}` → `{format: 'recovered', prehash: false}`
  with the recovery byte moved from first to last position to match the 1.x
  return layout; `verify` takes raw compact bytes with `{prehash: false}`;
  `Signature.fromCompact` → raw `signature.slice(0, 64)`.

## Verification

Outputs were compared byte-for-byte against the upstream packages installed
from npm (engine: viewing key derivation, private scalar, note blinding /
unblinding roundtrip, Ed25519 sign/verify, XChaCha20 decrypt roundtrip,
legacy blinding keys; waku-enr: sign byte-identical for a fixed key, verify
interop both directions, compressPublicKey, nodeId; wallet:
encrypt/decrypt-with-shared-key roundtrip). `contract-api` (82) and
`private-rail` (3) test suites pass, `tsc` typecheck passes, and
`pnpm install --frozen-lockfile` reports
`✓ Lockfile passes supply-chain policies` with only `undici-types@6.19.8`
remaining in `trustPolicyExclude`.
