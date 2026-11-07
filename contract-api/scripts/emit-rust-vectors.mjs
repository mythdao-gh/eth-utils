// Parity vectors for the Rust gkgo-contract-api crate (A-2).
import { writeFileSync, mkdirSync } from "node:fs";
import { Interface, TypedDataEncoder, getCreate2Address, keccak256, concat } from "ethers";
import { authDomain, TRANSFER_AUTH_TYPES, transferAuthDigest } from "../dist/core/auth.js";
import { CANONICAL_CREATE2_FACTORY } from "../dist/core/deploy.js";
import { findDonationInReceipt } from "../dist/core/receipts.js";

const out = new URL("../rust/vectors/", import.meta.url);
mkdirSync(out, { recursive: true });

// multicall3 aggregate3 encoding + selector
const MC = new Interface([
  "function aggregate3((address target, bool allowFailure, bytes callData)[] calls) returns ((bool success, bytes returnData)[])",
]);
const mcData = MC.encodeFunctionData("aggregate3", [[
  { target: "0x2222222222222222222222222222222222222222", allowFailure: true, callData: "0xdeadbeef" },
  { target: "0x3333333333333333333333333333333333333333", allowFailure: false, callData: "0x" },
]]);

// create2 golden vector (cast-verified)
const SALT = "0x000000000000000000000000000000000000000000000000000000000000002a";
const INITCODE = "0x60006000";
const create2 = getCreate2Address(CANONICAL_CREATE2_FACTORY, SALT, keccak256(INITCODE));

// deployCall data for the canonical factory: salt ‖ initCode
const deployData = concat([SALT, INITCODE]);

// EIP-712 transfer auth digest (Solidity-formula pinned in the TS tests)
const domain = authDomain(31337, "0x2222222222222222222222222222222222222222", "Test Token");
const message = {
  from: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
  to: "0x3333333333333333333333333333333333333333",
  value: 1000n,
  validAfter: 0n,
  validBefore: 4102444800n,
  nonce: "0x" + "11".repeat(32),
};
const digest = TypedDataEncoder.hash(domain, TRANSFER_AUTH_TYPES, message);
const approveDigest = TypedDataEncoder.hash(
  authDomain(1, "0x4444444444444444444444444444444444444444", "Test Token"),
  { ApproveWithAuthorization: [
    { name: "owner", type: "address" }, { name: "spender", type: "address" }, { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" }, { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" },
  ] },
  { owner: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266", spender: "0x3333333333333333333333333333333333333333", value: 5n, validAfter: 1n, validBefore: 2n, nonce: "0x" + "22".repeat(32) },
);

// donation receipt vector (shared with qrly)
const donation = JSON.parse((await import("node:fs")).readFileSync(new URL("../tests/vectors/donation-receipt.json", import.meta.url), "utf8"));

const vectors = {
  multicall3: { selector: "0x82ad56cb", encoded: mcData },
  create2: { deployer: CANONICAL_CREATE2_FACTORY, salt: SALT, initCode: INITCODE, expected: create2 },
  deployCall: { salt: SALT, initCode: INITCODE, data: deployData },
  auth712: {
    domain,
    types: TRANSFER_AUTH_TYPES,
    message: { ...message, value: message.value.toString(), validAfter: "0", validBefore: "4102444800" },
    digest,
    approve: {
      domain: { name: "Test Token", version: "1", chainId: 1, verifyingContract: "0x4444444444444444444444444444444444444444" },
      primaryType: "ApproveWithAuthorization",
      types: { ApproveWithAuthorization: [
        { name: "owner", type: "address" }, { name: "spender", type: "address" }, { name: "value", type: "uint256" },
        { name: "validAfter", type: "uint256" }, { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" },
      ] },
      message: { owner: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266", spender: "0x3333333333333333333333333333333333333333", value: "5", validAfter: "1", validBefore: "2", nonce: "0x" + "22".repeat(32) },
      digest: approveDigest,
    },
  },
  donation,
};
writeFileSync(new URL("contract-api.json", out), JSON.stringify(vectors, null, 2));
console.log("wrote contract-api vectors; multicall selector", mcData.slice(0, 10), "| create2", create2);
