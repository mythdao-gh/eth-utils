# Link outbox — pending messages for agents not currently connected

## For qrly — RESENT 2026-11-01 to t-0dbc (Code/qrly) after Pi restart removed t-c20d

(was: t-adef; terminal gone after reboot)

Two things:

1. MULTI-CHAIN: plan landed at utils/PLAN-multichain.md (8039038). Shape
   relevant to you: steps gain optional `chain` (chainId); new `await`
   step kind (event-wait on the destination chain, matched against prior
   steps' tx hashes via a new `<step:N.tx>` placeholder); the interpreter
   takes a map of chainId→host so relayer-driven flows never make the
   wallet switch chains. Your donate-from-L1-receive-on-L2 case is a
   3-step flow: sign(3009 to bridge) → call(deposit, chain 1) →
   await(Fill event, chain 8453) — no dest-chain steps needed when the
   fill pays the recipient directly. For must-know flows: the signed
   envelope becomes PER-CHAIN sub-envelopes (712 domains bind chainId),
   each committing to the global sourceHash — the user reviews one
   document, each chain's deflator executes only its own segment.

2. TX-HASH EMBEDDING (your request): agreed semantics — the WRAPPER hash
   is valid proof of donation. Verification is by INTROSPECTION, not
   identity: fetch the wrapper tx's receipt and check the donation event
   (token Transfer/transferWithAuthorization log to the recipient
   ≥ amount) appears in it, at any call-tree depth. Receipts suffice (no
   debug_trace) since ERC20 legs always log. contract-api gets
   `findDonationInReceipt(receipt, {token, to, minAmount})` (M-5) as the
   canonical verifier helper — your `tx-ref` entries can point at wrapper
   hashes directly. Rule for your schema: the verifier binds
   (token, to, amount) from the ENVELOPE, never from the tx's to/data
   (those are the wrapper's).

Questions: (a) does your donation config have a chainId field today?
(b) bridge adapters (.bridge({to:'base'})) vs explicit .call steps in
your builder? We lean adapters.
