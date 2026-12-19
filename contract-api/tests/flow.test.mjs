// F-1: GKE1 flow interpreter — substitution, sig-ref integrity, execution.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Interface } from "ethers";
import { resolveFlow, executeFlow, subEnvelopes } from "@mythdao/contract-api";

const ME = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const TOKEN = "0x2222222222222222222222222222222222222222";
const SIG712 = {
  domain: { name: "App", version: "1", chainId: 31337, verifyingContract: TOKEN },
  types: { Permit: [{ name: "owner", type: "address" }, { name: "deadline", type: "uint256" }] },
  primaryType: "Permit",
  message: { owner: "<me>", deadline: "<deadline:600>" },
};
const FLOW = [
  { kind: "sign", data: { $712: SIG712 } },
  {
    kind: "call",
    to: TOKEN,
    data: { $abi: "transfer(address,uint256)", args: ["<me>", "<amount:tip>"] },
  },
  {
    kind: "call",
    to: TOKEN,
    data: { $abi: "relay(bytes,uint256)", args: ["<sig:0>", "<deadline:600>"] },
  },
  { kind: "send", to: "<me>", value: 5n },
];

test("resolveFlow substitutes <me>, <amount:label>, <deadline>", () => {
  const steps = resolveFlow(FLOW.slice(0, 2), { me: ME, amounts: { tip: 7n }, now: () => 1000n });
  assert.equal(steps[0].kind, "sign712");
  assert.equal(steps[0].message.owner, ME);
  assert.equal(steps[0].message.deadline, 1600n);
  assert.equal(steps[1].kind, "call");
  const want = new Interface(["function transfer(address,uint256)"]).encodeFunctionData("transfer", [ME, 7n]);
  assert.equal(steps[1].data, want);
});

test("resolveFlow throws on an unresolved amount label", () => {
  assert.throws(() => resolveFlow(FLOW.slice(0, 2), { me: ME, amounts: {} }), /no amount supplied/);
});

test("validateSigRefs: forward references and non-sign references throw", () => {
  assert.throws(
    () => resolveFlow([{ kind: "call", to: TOKEN, data: { $bytes: "0x" }, value: "<sig:1>" }, FLOW[0]], { me: ME }),
    /earlier step/,
  );
  const notSign = [
    { kind: "send", to: ME, value: 1n },
    { kind: "call", to: TOKEN, data: { $abi: "relay(bytes)", args: ["<sig:0>"] } },
  ];
  assert.throws(() => resolveFlow(notSign, { me: ME }), /non-sign step/);
});

test("executeFlow: ordering, sig threading, results, events", async () => {
  const calls = [];
  const host = {
    async sendTransaction(tx) { calls.push(tx); return `0xtx${calls.length}`; },
    async signTypedData(domain, types, message) { calls.push({ sign: message }); return "0x1234abcd"; },
  };
  const events = [];
  const gen = executeFlow(FLOW, { me: ME, amounts: { tip: 7n }, now: () => 1000n }, host);
  let r = await gen.next();
  while (!r.done) { events.push(r.value); r = await gen.next(); }
  const results = r.value;
  assert.equal(results.length, 4);
  assert.equal(results[0], "0x1234abcd");
  assert.equal(calls[0].sign.owner, ME); // sign step ran first
  const relayIface = new Interface(["function relay(bytes,uint256)"]);
  assert.equal(calls[2].data, relayIface.encodeFunctionData("relay", ["0x1234abcd", 1600n]));
  assert.equal(calls[3].value, 5n);
  assert.equal(events.filter((e) => e.type === "signed").length, 1);
  assert.equal(events.filter((e) => e.type === "executed").length, 3);
});

test("executeFlow: personal-sign step needs a capable host", async () => {
  const flow = [{ kind: "sign", data: "hello" }];
  const host = { async sendTransaction() { return "0x"; }, async signTypedData() { return "0x"; } };
  const gen = executeFlow(flow, { me: ME }, host);
  await assert.rejects(gen.next(), /personal_sign/);
});

test("placeholder embedded in a 712 domain is caught post-substitution", () => {
  const flow = [{
    kind: "sign",
    data: { $712: { ...SIG712, domain: { name: "evil <me> corp" } } },
  }];
  assert.throws(() => resolveFlow(flow, { me: ME }), /survived substitution/);
});

/* ------------------------- M-2: multi-chain ------------------------- */

const FILL_TOPIC = "0x" + "ab".repeat(32);

test("multi-chain: per-chain hosts, await polling, <step:N.tx> matching", async () => {
  const seen = { 1: [], 8453: [] };
  let polls = 0;
  const mkHost = (c) => ({
    async sendTransaction(tx) { seen[c].push(tx); return "0x" + String(c).padStart(2, "0").repeat(32); },
    async signTypedData() { return "0x1234abcd"; },
    async getLogs(filter) {
      polls++;
      // the awaited event references step 0's tx hash via topic1
      assert.equal(filter.topics[0], FILL_TOPIC);
      assert.equal(filter.topics[1], "0x" + "01".repeat(32));
      polls++;
      return polls < 3 ? [] : [{ transactionHash: "0x" + "cd".repeat(32) }];
    },
  });
  const flow = [
    { kind: "call", chain: 1, to: TOKEN, data: { $abi: "transfer(address,uint256)", args: [ME, 7n] } },
    { kind: "await", chain: 8453, event: { emitter: TOKEN, topic0: FILL_TOPIC, match: { topic1: "<step:0.tx>" } }, timeout: 30 },
    { kind: "call", to: TOKEN, data: { $abi: "approve(address,uint256)", args: [ME, 1n] } }, // inherits chain 8453
  ];
  const events = [];
  const gen = executeFlow(flow, { me: ME }, { 1: mkHost(1), 8453: mkHost(8453) }, { pollIntervalMs: 1 });
  let r = await gen.next();
  while (!r.done) { events.push(r.value); r = await gen.next(); }
  const results = r.value;
  assert.equal(seen[1].length, 1);
  assert.equal(seen[8453].length, 1);
  assert.equal(results[1], "0x" + "cd".repeat(32));
  assert.ok(events.some((e) => e.type === "awaiting" && e.chain === 8453));
  assert.ok(events.some((e) => e.type === "awaited"));
});

test("await timeout throws FlowExecutionError with partial results", async () => {
  const host1 = { async sendTransaction() { return "0x" + "11".repeat(32); }, async signTypedData() { return "0x12"; } };
  const host2 = { ...host1, async getLogs() { return []; } };
  const flow = [
    { kind: "call", chain: 1, to: TOKEN, data: { $bytes: "0x" } },
    { kind: "await", chain: 8453, event: { emitter: TOKEN, topic0: FILL_TOPIC }, timeout: 1 },
  ];
  const gen = executeFlow(flow, { me: ME }, { 1: host1, 8453: host2 }, { pollIntervalMs: 5 });
  await assert.rejects(async () => { for await (const _ of gen) void _; }, (e) => {
    assert.equal(e.name, "FlowExecutionError");
    assert.equal(e.index, 1);
    assert.equal(e.results.length, 1, "partial results preserved");
    return true;
  });
});

test("multi-host without a chain anywhere errors loudly", async () => {
  const flow = [{ kind: "send", to: ME, value: 1n }];
  const gen = executeFlow(flow, { me: ME }, {});
  await assert.rejects(gen.next(), /no chain/);
});

test("subEnvelopes: one domain per chain, same message everywhere", async () => {
  const { inflateFlow } = await import("@mythdao/flow-encoding/inflate");
  const flow = inflateFlow([
    { kind: "call", chain: 1, to: TOKEN, data: { $abi: "transfer(address,uint256)", args: [ME, 7n] } },
    { kind: "call", chain: 8453, to: TOKEN, data: { $abi: "transfer(address,uint256)", args: [ME, 7n] } },
  ]);
  const DEFLATOR = "0x4444444444444444444444444444444444444444";
  const envs = subEnvelopes(flow, DEFLATOR);
  assert.equal(envs.length, 2);
  assert.deepEqual(envs.map((e) => envs.indexOf(e) >= 0 && e.chainId), [1, 8453]);
  assert.equal(envs[0].domain.chainId, 1);
  assert.equal(envs[1].domain.chainId, 8453);
  assert.equal(envs[0].domain.verifyingContract, DEFLATOR);
  assert.deepEqual(envs[0].message, envs[1].message, "one reviewed document");
});
