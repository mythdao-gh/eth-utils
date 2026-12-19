// M-5: wrapper-hash donation verification, pinned to the shared vector
// (utils/contract-api/tests/vectors/donation-receipt.json — qrly's monitor
// runs the same vector for parity).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findDonationInReceipt } from "@mythdao/contract-api";

const vector = JSON.parse(readFileSync(new URL("./vectors/donation-receipt.json", import.meta.url), "utf8"));

test("findDonationInReceipt matches the shared vector exactly", () => {
  for (const [i, { query, expect }] of vector.queries.entries()) {
    const got = findDonationInReceipt(vector.receipt, {
      token: query.token,
      to: query.to,
      minAmount: BigInt(query.minAmount),
    });
    assert.deepEqual(
      { found: got.found, total: got.total.toString(), logIndexes: got.logIndexes },
      expect,
      `query ${i}`,
    );
  }
});

test("address matching is case-insensitive (EIP-55)", () => {
  const q = vector.queries[0].query;
  const upper = { token: q.token.toUpperCase().replace("0X", "0x"), to: q.to, minAmount: BigInt(q.minAmount) };
  const got = findDonationInReceipt(vector.receipt, upper);
  assert.equal(got.found, true);
});
