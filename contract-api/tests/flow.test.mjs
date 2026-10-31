// F-1: GKE1 flow interpreter — substitution, sig-ref integrity, execution.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Interface } from "ethers";
import { resolveFlow, executeFlow } from "@gkgo/contract-api";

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
