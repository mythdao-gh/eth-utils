// M-1: multi-chain step validation — chain fields, await steps,
// <step:N.tx> references, cross-chain signature rules.
import { test } from "node:test";
import assert from "node:assert/strict";
import { validateFlow, validateSigRefs, parsePlaceholder } from "../dist/index.js";

const TOKEN = "0x2222222222222222222222222222222222222222";
const SIGHASH = "0x" + "ab".repeat(32);

test("chain field: positive integers only", () => {
  validateFlow([{ kind: "send", chain: 8453, to: TOKEN, value: 5 }]);
  validateFlow([{ kind: "send", to: TOKEN, value: 5 }]); // optional
  for (const bad of [0, -1, 1.5, "8453"]) {
    assert.throws(
      () => validateFlow([{ kind: "send", chain: bad, to: TOKEN, value: 5 }]),
      /chainId must be a positive integer/,
    );
  }
});

test("await step: emitter/topic0/match/timeout validation", () => {
  validateFlow([
    { kind: "call", to: TOKEN, data: { $bytes: "0x" } },
    {
      kind: "await",
      chain: 8453,
      event: { emitter: TOKEN, topic0: SIGHASH, match: { topic1: "<step:0.tx>" } },
      timeout: 600,
    },
  ]);
  assert.throws(
    () => validateFlow([{ kind: "await", event: { emitter: TOKEN, topic0: "0x1234" } }]),
    /topic0: must be a bytes32/,
  );
  assert.throws(
    () => validateFlow([{ kind: "await", event: { emitter: TOKEN, topic0: SIGHASH, match: { data: "0x00" } } }]),
    /only indexed topic1\.\.3/,
  );
  assert.throws(
    () => validateFlow([{ kind: "await", event: { emitter: TOKEN, topic0: SIGHASH }, timeout: -1 }]),
    /timeout: positive seconds/,
  );
});

test("<step:N.tx> parses and validates backward-only, tx-producing steps", () => {
  assert.deepEqual(parsePlaceholder("<step:2.tx>"), { kind: "step", step: 2, field: "tx" });
  assert.throws(() => parsePlaceholder("<step:2.log>"), /non-negative integer|step:N/);
  // forward reference
  assert.throws(
    () => validateSigRefs([{ kind: "await", event: { emitter: TOKEN, topic0: SIGHASH, match: { topic1: "<step:1.tx>" } } }]),
    /earlier step/,
  );
  // reference to a sign step (no tx)
  assert.throws(
    () =>
      validateSigRefs([
        { kind: "sign", data: { $bytes: "0x" } },
        { kind: "await", event: { emitter: TOKEN, topic0: SIGHASH, match: { topic1: "<step:0.tx>" } } },
      ]),
    /produces no transaction/,
  );
});

test("cross-chain signature consumption is rejected", () => {
  const signOnMainnet = {
    kind: "sign",
    data: {
      $712: {
        domain: { name: "T", chainId: 1 },
        types: { P: [{ name: "v", type: "uint256" }] },
        message: { v: 5 },
      },
    },
  };
  const bad = [
    signOnMainnet,
    { kind: "call", chain: 8453, to: TOKEN, data: { $abi: "relay(bytes)", args: ["<sig:0>"] } },
  ];
  assert.throws(() => (validateFlow(bad), validateSigRefs(bad)), /chainId 1 but consumed on chain 8453/);
  // same chain: fine
  const ok = [
    signOnMainnet,
    { kind: "call", chain: 1, to: TOKEN, data: { $abi: "relay(bytes)", args: ["<sig:0>"] } },
  ];
  validateFlow(ok);
  validateSigRefs(ok);
});
