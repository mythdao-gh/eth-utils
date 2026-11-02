// Encoder tests: unit coverage + byte-identity differential vs qrly's
// vendored reference encoder (tests/qrly-reference.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { Interface, TypedDataEncoder, hexlify, zeroPadValue, toBeHex } from "ethers";
import { encodeNode, encodeNodeBytes, verifyEncoding } from "../dist/encode.js";
import { validateFlowExpr } from "../dist/index.js";
import * as qrlyRef from "./qrly-reference.mjs";

const ME = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const CTX = {
  me: ME,
  amounts: { "": "1000", tip: 7n },
  signatures: new Map([[0, "0x1234abcd"]]),
  now: () => 1000n,
};
// the reference takes now as seconds number
const QCTX = { me: ME, amounts: { "": "1000", tip: "7" }, signatures: new Map([[0, "0x1234abcd"]]), now: 1000 };

test("$abi encodes calldata with substituted args", () => {
  const node = { $abi: "transfer(address,uint256)", args: ["<me>", "<amount:tip>"] };
  const want = new Interface(["function transfer(address,uint256)"]).encodeFunctionData("transfer", [ME, 7n]);
  assert.equal(encodeNode(node, CTX), want);
});

test("$uint zero-pads to a 32-byte word", () => {
  assert.equal(encodeNode({ $uint: "<amount:tip>" }, CTX), zeroPadValue(toBeHex(7n), 32));
});

test("$concat composes byte nodes", () => {
  assert.equal(
    encodeNode({ $concat: [{ $bytes: "0xdead" }, { $uint: 5 }] }, CTX),
    "0xdead" + zeroPadValue(toBeHex(5n), 32).slice(2),
  );
});

test("$712 encodes to the typed-data digest", () => {
  const node = {
    $712: {
      domain: { name: "App", chainId: 1 },
      types: { P: [{ name: "owner", type: "address" }] },
      primaryType: "P",
      message: { owner: "<me>" },
    },
  };
  assert.equal(
    encodeNode(node, CTX),
    TypedDataEncoder.hash({ name: "App", chainId: 1 }, { P: [{ name: "owner", type: "address" }] }, { owner: ME }),
  );
});

test("<nonce:bytes32> is fresh per resolution", () => {
  const a = encodeNode({ $uint: 0 }, CTX); // control
  const n1 = encodeNode({ $bytes: "0x" }, CTX);
  void a; void n1;
  const r1 = encodeNode({ $concat: [{ $bytes: "0x" }] }, CTX);
  void r1;
  const x = encodeNode({ $bytes: "0x" }, CTX);
  void x;
  const n = encodeNode({ $abi: "f(bytes32)", args: ["<nonce:bytes32>"] }, CTX);
  const n2 = encodeNode({ $abi: "f(bytes32)", args: ["<nonce:bytes32>"] }, CTX);
  assert.notEqual(n, n2, "fresh nonce each time");
  const sel = new Interface(["function f(bytes32)"]).getFunction("f").selector;
  assert.ok(n.startsWith(sel), "selector prefix");
});

test("struct-valued 712 message fields resolve (structural objects)", () => {
  const node = {
    $712: {
      domain: { name: "App", chainId: 1 },
      types: {
        Inner: [{ name: "who", type: "address" }],
        Outer: [{ name: "inner", type: "Inner" }],
      },
      primaryType: "Outer",
      message: { inner: { who: "<me>" } },
    },
  };
  const want = TypedDataEncoder.hash(node.$712.domain, node.$712.types, { inner: { who: ME } });
  assert.equal(encodeNode(node, CTX), want);
});

test("tuple args encode (arrays map to tuple components)", () => {
  const node = { $abi: "set((address who, uint256 amount))", args: [["<me>", "<amount:tip>"]] };
  const want = new Interface(["function set((address who, uint256 amount))"]).encodeFunctionData("set", [[ME, 7n]]);
  assert.equal(encodeNode(node, CTX), want);
});

test("validator gates encoding: malformed nodes never encode", () => {
  assert.throws(() => encodeNode({ $bytes: "0xdeadbeef<me>" }, CTX));
  assert.throws(() => encodeNode({ $abi: "transfer(address)", args: ["send <me> now"] }, CTX));
});

test("verifyEncoding round-trips", () => {
  const node = { $abi: "transfer(address,uint256)", args: ["<me>", "<amount>"] };
  const encoded = encodeNode(node, CTX);
  assert.equal(verifyEncoding(node, CTX, encoded), true);
  assert.equal(verifyEncoding(node, CTX, "0xdead"), false);
  assert.equal(verifyEncoding({ $bytes: "0x<bad>" }, CTX, "0x"), false);
});

/* ---------------- differential vs qrly reference ---------------- */

const BATTERY = [
  { $bytes: "0xdeadbeef" },
  { $uint: "<amount>" },
  { $uint: 42 },
  { $abi: "transfer(address,uint256)", args: ["<me>", "<amount:tip>"] },
  { $abi: "relay(bytes,uint256)", args: ["<sig:0>", "<deadline:600>"] },
  { $abi: "multi(uint256[],bool)", args: [[1, 2, 3], true] },
  { $abi: "set((address who, uint256 amount))", args: [["<me>", 5]] },
  { $concat: [{ $bytes: "0x00" }, { $uint: "<amount:tip>" }, { $abi: "f()", args: [] }] },
  {
    $712: {
      domain: { name: "App", chainId: 1 },
      types: { P: [{ name: "owner", type: "address" }, { name: "v", type: "uint256" }] },
      primaryType: "P",
      message: { owner: "<me>", v: "<amount:tip>" },
    },
  },
];

test("byte-identical to qrly's reference encoder", () => {
  for (const [i, node] of BATTERY.entries()) {
    const ours = encodeNode(node, CTX);
    const theirs = qrlyRef.encodeNode(qrlyRef.parseEncoding(node), QCTX);
    assert.equal(ours, theirs, `battery[${i}]`);
  }
});

test("placeholder sets are in lockstep", () => {
  // every placeholder the reference accepts must validate on our side
  for (const ph of ["<me>", "<amount>", "<amount:tip>", "<sig:0>", "<deadline:600>", "<nonce:bytes32>"]) {
    validateFlowExpr(ph);
    assert.ok(qrlyRef.isPlaceholder(ph), `reference accepts ${ph}`);
  }
});

test("validator pins named tuple components (ethers object encoding)", () => {
  // unnamed tuple components: rejected at validation
  assert.throws(
    () => validateFlowExpr({ $abi: "set((address,uint256))", args: [["<me>", 5]] }),
    /tuple components must be named/,
  );
  // named components: fine (arrays still work too)
  validateFlowExpr({ $abi: "set((address who, uint256 amount))", args: [["<me>", 5]] });
});
