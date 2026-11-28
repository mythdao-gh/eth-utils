import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

function sidecar() {
  const proc = spawn("node", ["src/cli.js"], { stdio: ["pipe", "pipe", "pipe"] });
  const lines = [];
  proc.stdout.on("data", (d) => String(d).split("\n").filter(Boolean).forEach((l) => lines.push(JSON.parse(l))));
  return { proc, lines };
}
async function send(proc, lines, msg) {
  proc.stdin.write(JSON.stringify(msg) + "\n");
  for (let i = 0; i < 50; i++) {
    const hit = lines.find((l) => l.id === msg.id);
    if (hit) return hit;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error("no response");
}

test("ping returns the schema version and chains", async () => {
  const { proc, lines } = sidecar();
  const res = await send(proc, lines, { id: 1, method: "ping", params: {} });
  assert.equal(res.result.version, 1);
  assert.equal(res.result.engine, "railgun");
  proc.kill();
});

test("unknown schema version fails closed", async () => {
  const { proc, lines } = sidecar();
  const res = await send(proc, lines, { id: 2, method: "ping", params: {}, schemaVersion: 99 });
  assert.equal(res.error.code, -32600);
  proc.kill();
});

test("unknown method errors", async () => {
  const { proc, lines } = sidecar();
  const res = await send(proc, lines, { id: 3, method: "nope", params: {} });
  assert.equal(res.error.code, -32601);
  proc.kill();
});
