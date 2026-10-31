import { test } from "node:test";
import assert from "node:assert/strict";
import { validateFlowExpr, parsePlaceholder, isPlaceholder } from "../src/index.ts";

test("valid flow passes", () => {
  validateFlowExpr({
    $abi: "transfer(address,uint256)",
    args: ["<me>", "<amount:tip>"],
  });
  validateFlowExpr({
    $concat: [
      { $bytes: "0x6080" },
      { $abi: "constructor(address)", args: ["<me>"] },
    ],
  });
  validateFlowExpr({
    $712: {
      domain: { name: "T" },
      types: {},
      message: { from: "<me>", nonce: 5, ok: true },
    },
  });
});

test("embedded placeholders are rejected", () => {
  assert.throws(
    () => validateFlowExpr("send to <me> please"),
    /embedded in a longer string/,
  );
});

test("placeholders inside $bytes are rejected", () => {
  assert.throws(
    () => validateFlowExpr({ $bytes: "0x<me>" }),
    /\$bytes: must be even-length 0x hex/,
  );
});

test("unknown placeholder kinds are rejected", () => {
  assert.throws(() => parsePlaceholder("<admin>"), /unknown placeholder kind/);
  assert.throws(() => parsePlaceholder("<sig:-1>"), /non-negative/);
  assert.throws(() => parsePlaceholder("<deadline:0>"), /positive/);
  assert.throws(() => parsePlaceholder("<me:extra>"), /takes no parameter/);
});

test("isPlaceholder is exact-match only", () => {
  assert.equal(isPlaceholder("<me>"), true);
  assert.equal(isPlaceholder(" <me>"), false);
  assert.equal(isPlaceholder("<me><me>"), false);
});

test("unknown node shapes are rejected", () => {
  assert.throws(() => validateFlowExpr({ $eval: "1+1" }), /unknown node shape/);
});
