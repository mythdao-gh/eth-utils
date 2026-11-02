// F-3: GKE1 → GKE1-I inflation, curated registry, signable envelope.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Interface, keccak256, toUtf8Bytes } from "ethers";
import { inflateFlow, inflatedFlowMessage, INFLATED_FLOW_TYPES, canonicalJson, registryLookup, subEnvelopeChains } from "../dist/inflate.js";

const ME = "<me>";
const TOKEN = "0x2222222222222222222222222222222222222222";

const FLOW = [
  {
    kind: "sign",
    data: {
      $712: {
        domain: { name: "App", chainId: 31337 },
        types: { Permit: [{ name: "owner", type: "address" }] },
        primaryType: "Permit",
        message: { owner: "<me>" },
      },
    },
  },
  {
    kind: "call",
    to: TOKEN,
    data: { $abi: "transfer(address,uint256)", args: [ME, "<amount:tip>"] },
  },
  { kind: "send", to: ME, value: 5n },
];

test("inflateFlow: $abi → typed args with selector", () => {
  const inf = inflateFlow(FLOW);
  assert.equal(inf.format, "GKE1-I");
  const call = inf.steps[1];
  assert.equal(call.kind, "call");
  assert.equal(call.method, "transfer(address,uint256)");
  assert.equal(call.selector, "0xa9059cbb");
  assert.deepEqual(call.args, [
    { type: "address", value: "<me>" },
    { type: "uint256", value: "<amount:tip>" },
  ]);
  assert.equal(inf.steps[2].kind, "send");
  assert.equal(inf.steps[0].kind, "sign");
  assert.ok(/^0x[0-9a-f]{64}$/.test(inf.sourceHash));
});

test("inflateFlow: $bytes decodes against the curated registry", () => {
  const data = new Interface(["function approve(address,uint256)"]).encodeFunctionData("approve", [TOKEN, 9n]);
  const inf = inflateFlow([{ kind: "call", to: TOKEN, data: { $bytes: data } }]);
  const call = inf.steps[0];
  assert.equal(call.selector, "0x095ea7b3");
  assert.equal(call.args[1].value, "9");
});

test("inflateFlow: unknown selector fails (opaque bytecode is forbidden)", () => {
  assert.throws(
    () => inflateFlow([{ kind: "call", to: TOKEN, data: { $bytes: "0xdeadbeef00000000" } }]),
    /opaque bytecode/,
  );
});

test("inflateFlow: personal_sign steps cannot inflate", () => {
  assert.throws(() => inflateFlow([{ kind: "sign", data: "hello" }]), /only \$712 sign steps/);
});

test("inflateFlow: $concat call data cannot inflate", () => {
  assert.throws(
    () => inflateFlow([{ kind: "call", to: TOKEN, data: { $concat: [{ $bytes: "0x12" }] } }]),
    /\$concat cannot inflate/,
  );
});

test("inflatedFlowMessage: signable envelope commits to source + steps", () => {
  const inf = inflateFlow(FLOW);
  const msg = inflatedFlowMessage(inf);
  assert.equal(msg.sourceHash, inf.sourceHash);
  assert.equal(msg.steps.length, 3);
  assert.equal(msg.steps[1].to, TOKEN);
  assert.equal(msg.steps[1].args[1].value, "<amount:tip>");
  // sign step committed as canonical hash of its typed-data tree
  const tdHash = keccak256(toUtf8Bytes(canonicalJson(FLOW[0].data.$712)));
  assert.equal(msg.steps[0].value, tdHash);
  // the envelope types exist and reference the step/arg structs
  assert.ok(INFLATED_FLOW_TYPES.InflatedFlow);
  assert.ok(registryLookup("0xa9059cbb").method.startsWith("transfer"));
});

test("sourceHash is key-order independent", () => {
  const a = [{ kind: "send", to: "0x0000000000000000000000000000000000000001", value: 5 }];
  const b = [{ value: 5, to: "0x0000000000000000000000000000000000000001", kind: "send" }];
  assert.equal(inflateFlow(a).sourceHash, inflateFlow(b).sourceHash);
});

test("mixed chain scoping is rejected; uniform scoping carries chainId", () => {
  const mixed = inflateSafe => inflateSafe([
    { kind: "call", chain: 1, to: TOKEN, data: { $bytes: "0x095ea7b3" + "00".repeat(64) } },
    { kind: "send", to: "<me>", value: 5 },
  ]);
  assert.throws(() => mixed(inflateFlow), /mixed chain scoping/);
  const uniform = inflateFlow([
    { kind: "call", chain: 1, to: TOKEN, data: { $bytes: "0x095ea7b3" + "00".repeat(64) } },
    { kind: "send", chain: 1, to: "<me>", value: 5 },
  ]);
  assert.equal(uniform.steps[0].chainId, 1);
  assert.equal(uniform.steps[1].chainId, 1);
  assert.equal(subEnvelopeChains(uniform)[0], 1);
});

test("multi-chain envelope: every step carries chainId; sub-envelope chains sorted", async () => {
  const { subEnvelopeChains } = await import("../dist/inflate.js");
  const flow = inflateFlow([
    { kind: "call", chain: 8453, to: TOKEN, data: { $bytes: "0x095ea7b3" + "00".repeat(64) } },
    { kind: "await", chain: 1, event: { emitter: TOKEN, topic0: "0x" + "ab".repeat(32) } },
    { kind: "call", chain: 1, to: TOKEN, data: { $bytes: "0x095ea7b3" + "00".repeat(64) } },
  ]);
  const msg = inflatedFlowMessage(flow);
  assert.deepEqual(msg.steps.map((s) => s.chainId), [8453, 1, 1]);
  assert.equal(msg.steps[1].kind, "await");
  assert.deepEqual(subEnvelopeChains(flow), [1, 8453]);
});
