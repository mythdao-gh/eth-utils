# @mythdao/flow-encoding — GKE1 flows, inflated forms, and the encoder

The shared format for "a flow of transactions and signatures a user
reviews": JSON-tagged recursive nodes with anti-phishing placeholder
rules, plus the derived typed-data-only form (GKE1-I) for cases where the
user MUST provably know what executes.

## Exports

- **`@mythdao/flow-encoding`** (`src/index.ts`) — the format core:
  `FlowExpr`/`FlowStep`/`Flow` types, `validateFlowExpr`/`validateFlow`/
  `validateSigRefs` (the anti-phishing gate), `parsePlaceholder`/
  `isPlaceholder`. Placeholders: `<me>`, `<amount[:label]>`, `<sig:N>`,
  `<deadline:SECONDS>`, `<nonce:bytes32>`, `<step:N.tx>`. Steps:
  `send` / `call` / `sign` / `await`, with optional per-step `chain`.
- **`@mythdao/flow-encoding/encode`** (`src/encode.ts`) — the encoder
  (ported from qrly's reference, byte-identity pinned by a vendored
  differential): `encodeNode`, `encodeNodeBytes`, and `verifyEncoding`
  (the wallet-side re-encode-and-compare re-verification rule).
- **`@mythdao/flow-encoding/inflate`** (`src/inflate.ts`) — GKE1 → GKE1-I:
  `$abi` calls become typed arg lists; `$bytes` blobs are decoded against
  the curated in-repo registry (unknown selectors FAIL inflation —
  must-review flows forbid opaque bytecode); `inflatedFlowMessage` +
  `INFLATED_FLOW_TYPES` produce the signable EIP-712 envelope;
  `subEnvelopeChains` lists the chains for per-chain sub-envelope signing.

## Siblings

The Rust inflator/deflator (byte-identical, golden-vector differential)
lives in `../batchcalls/crates/flow-inflate`; the on-chain deflators in
`../flow` (FlowDeflator, SteelFlowExecutor). Interpreter:
`../contract-api` (`resolveFlow`/`executeFlow`, multi-host multi-chain).

## Tests

`npm test` (zshy build + node:test) — validator rules, encoder
differential vs the qrly reference, inflate vectors, multi-chain step
validation.
