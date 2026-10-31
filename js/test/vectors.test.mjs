// JS byte-identity gate: the generated JS encoder must produce exactly the
// Rust-emitted golden vector bytes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { encodeBatch } from "../generated-router.mjs";

const vectors = new URL("../../vectors/", import.meta.url);
const golden = readFileSync(new URL("reference.hex", vectors), "utf8").trim();
const spec = JSON.parse(readFileSync(new URL("reference.json", vectors), "utf8"));

test("JS encoder is byte-identical to the Rust golden vector", () => {
  assert.equal(encodeBatch(spec.ops), golden);
});

test("encoder rejects oversize payloads", () => {
  assert.throws(() =>
    encodeBatch([{ op: "note", tag: "0x" + "42".repeat(32), data: "0x" + "00".repeat(70000), flag: false }]),
  );
});
