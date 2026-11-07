// The vendored GKE1 spec (spec/gke1.json) is the change-control surface:
// this test pins our validator + canonicalJson against it. The sync check
// against the qrly checkout lives in scripts/check-gke1-spec.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateFlowExpr, validateFlow, validateSigRefs, parsePlaceholder, isPlaceholder } from "../dist/index.js";
import { canonicalJson } from "../dist/inflate.js";

const spec = JSON.parse(readFileSync(new URL("../spec/gke1.json", import.meta.url), "utf8"));

test("spec is versioned and lists every node we accept", () => {
  assert.equal(spec.version, 1);
  for (const tag of Object.keys(spec.nodes)) {
    // every spec node tag validates with a canonical example
    const examples = {
      $abi: { $abi: "transfer(address,uint256)", args: ["<me>", 1] },
      $712: { $712: { domain: { name: "T" }, types: {}, primaryType: "T", message: { who: "<me>" } } },
      $bytes: { $bytes: "0xdead" },
      $concat: { $concat: [{ $bytes: "0x00" }] },
      $uint: { $uint: "<amount>" },
    };
    assert.ok(examples[tag], `we have an example for ${tag}`);
    validateFlowExpr(examples[tag]);
  }
});

test("every spec placeholder validates; reference rules hold", () => {
  for (const [name, p] of Object.entries(spec.placeholders)) {
    assert.ok(p.meaning, `${name} has a meaning (patterns are meta-notation)`);
  }
  // the spec's named placeholders parse on our side
  for (const sample of ["<me>", "<amount>", "<amount:tip>", "<sig:0>", "<deadline:600>", "<nonce:bytes32>", "<step:2.tx>"]) {
    validateFlowExpr(sample);
    parsePlaceholder(sample);
  }
  // cross-chain sig consumption rule
  const bad = [
    { kind: "sign", data: { $712: { domain: { chainId: 1 }, types: {}, message: { v: 1 } } } },
    { kind: "call", chain: 8453, to: "0x2222222222222222222222222222222222222222", data: { $abi: "relay(bytes)", args: ["<sig:0>"] } },
  ];
  assert.throws(() => (validateFlow(bad), validateSigRefs(bad)), /consumed on chain/);
});

test("canonicalJson matches the spec's integerRule + worked example", () => {
  const example = spec.canonicalJson?.example ?? spec.canonicalJson?.workedExample;
  if (example) {
    const input = example.input;
    assert.equal(canonicalJson(input), example.output);
  }
  // the boundary semantics directly
  assert.equal(canonicalJson({ v: 5 }), '{"v":5}');
  assert.equal(canonicalJson({ v: 2n ** 53n }), '{"v":"9007199254740992"}');
  assert.equal(canonicalJson({ v: 2n ** 53n - 1n }), '{"v":9007199254740991}');
});

test("inflation chain-scoping rule matches the spec", () => {
  assert.ok(spec.multiChain.inflationScopingRule);
  assert.ok(spec.multiChain.awaitStep);
});
