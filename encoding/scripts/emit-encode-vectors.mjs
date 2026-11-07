// Encode battery vectors for the Rust flow-encoding differential (A-1).
// Deterministic only: <nonce:bytes32> is random per resolution and is
// excluded by design (its rule is freshness, pinned by a TS-side test).
import { writeFileSync } from "node:fs";
import { encodeNode } from "../dist/encode.js";

const ME = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const CTX = { me: ME, amounts: { "": "1000", tip: "7" }, signatures: new Map([[0, "0x1234abcd"]]), now: () => 1000n };

const BATTERY = [
  ["bytes", { $bytes: "0xdeadbeef" }],
  ["uint-placeholder", { $uint: "<amount>" }],
  ["uint-literal", { $uint: 42 }],
  ["abi-transfer", { $abi: "transfer(address,uint256)", args: ["<me>", "<amount:tip>"] }],
  ["abi-relay-sig", { $abi: "relay(bytes,uint256)", args: ["<sig:0>", "<deadline:600>"] }],
  ["abi-array-bool", { $abi: "multi(uint256[],bool)", args: [[1, 2, 3], true] }],
  ["abi-tuple", { $abi: "set((address who, uint256 amount))", args: [["<me>", 5]] }],
  ["abi-tuple-object", { $abi: "set((address who, uint256 amount))", args: [{ who: "<me>", amount: 5 }] }],
  ["concat", { $concat: [{ $bytes: "0x00" }, { $uint: "<amount:tip>" }, { $abi: "f()", args: [] }] }],
  ["digest-712", {
    $712: {
      domain: { name: "App", chainId: 1 },
      types: { P: [{ name: "owner", type: "address" }, { name: "v", type: "uint256" }] },
      primaryType: "P",
      message: { owner: "<me>", v: "<amount:tip>" },
    },
  }],
  ["digest-712-nested-struct", {
    $712: {
      domain: { name: "App", chainId: 1 },
      types: { Inner: [{ name: "who", type: "address" }], Outer: [{ name: "inner", type: "Inner" }] },
      primaryType: "Outer",
      message: { inner: { who: "<me>" } },
    },
  }],
];

const ctx = { me: CTX.me, amounts: CTX.amounts, signatures: Object.fromEntries(CTX.signatures), now: 1000 };
const vectors = BATTERY.map(([name, node]) => ({
  name, node, ctx,
  expected: encodeNode(node, { ...CTX, signatures: CTX.signatures }),
}));
writeFileSync(new URL("../spec/encode-battery.json", import.meta.url), JSON.stringify(vectors, null, 2));
console.log(`wrote ${vectors.length} encode vectors`);
