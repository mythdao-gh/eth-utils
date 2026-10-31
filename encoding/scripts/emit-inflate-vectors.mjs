// Emits golden inflate vectors for the Rust flow-inflate differential test.
// Run from utils/encoding: node scripts/emit-inflate-vectors.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import { Interface } from "ethers";
import { inflateFlow, inflatedFlowMessage, canonicalJson } from "../dist/inflate.js";

const TOKEN = "0x2222222222222222222222222222222222222222";
const VAULT = "0x1111111111111111111111111111111111111111";

const approveData = new Interface(["function approve(address,uint256)"]).encodeFunctionData("approve", [
  "0xabababababababababababababababababababab",
  9n,
]);

const flows = [
  {
    name: "sign-call-send",
    flow: [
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
      { kind: "call", to: TOKEN, data: { $abi: "transfer(address,uint256)", args: ["<me>", "<amount:tip>"] } },
      { kind: "send", to: "<me>", value: 5 },
    ],
  },
  {
    name: "bytes-decoded-against-registry",
    flow: [{ kind: "call", to: TOKEN, data: { $bytes: approveData } }],
  },
  {
    name: "call-with-value",
    flow: [{ kind: "call", to: VAULT, data: { $abi: "runBatch(bytes)", args: ["0xdeadbeef"] }, value: 7 }],
  },
];

const vectors = flows.map(({ name, flow }) => {
  const inflated = inflateFlow(flow);
  const message = inflatedFlowMessage(inflated);
  return { name, flow, inflatedCanonical: canonicalJson(inflated), messageCanonical: canonicalJson(message) };
});

mkdirSync(new URL("../../batchcalls/crates/flow-inflate/vectors/", import.meta.url), { recursive: true });
writeFileSync(
  new URL("../../batchcalls/crates/flow-inflate/vectors/inflate-vectors.json", import.meta.url),
  JSON.stringify(vectors, null, 2),
);
console.log(`wrote ${vectors.length} vectors`);
