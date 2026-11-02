// Emits the deflate differential vector for utils/flow's forge test:
// TS-computed EIP-712 digest + ethers-encoded expected calldata, against
// which the Solidity deflator is pinned. Run from utils/encoding.
import { writeFileSync, mkdirSync } from "node:fs";
import { Interface, TypedDataEncoder, getCreateAddress, keccak256, toUtf8Bytes } from "ethers";
import { INFLATED_FLOW_TYPES } from "../dist/inflate.js";

// forge test deploys FlowDeflator from anvil account 0 at nonce 0
const DEPLOYER = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const VERIFYING = getCreateAddress({ from: DEPLOYER, nonce: 0 });
const TOKEN = "0x2222222222222222222222222222222222222222";
const VAULT = "0x1111111111111111111111111111111111111111";
const BOB = "0x3333333333333333333333333333333333333333";

const sourceHash = keccak256(toUtf8Bytes("deflate vector flow"));
const steps = [
  {
    kind: "call",
    to: TOKEN,
    method: "transfer(address,uint256)",
    value: "0",
    chainId: 0,
    args: [
      { abiType: "address", value: BOB },
      { abiType: "uint256", value: "7" },
    ],
  },
  {
    kind: "call",
    to: VAULT,
    method: "runBatch(bytes)",
    value: "0",
    chainId: 0,
    args: [{ abiType: "bytes", value: "0xdeadbeef" }],
  },
  { kind: "send", to: BOB, method: "", value: "5", chainId: 0, args: [] },
  { kind: "sign", to: "", method: "", value: keccak256(toUtf8Bytes("the off-chain permit")), chainId: 0, args: [] },
];

const domain = { name: "GKE1-I InflatedFlow", version: "1", chainId: 31337, verifyingContract: VERIFYING };
const digest = TypedDataEncoder.hash(domain, INFLATED_FLOW_TYPES, { sourceHash, steps });

const erc20 = new Interface(["function transfer(address,uint256)"]);
const batcher = new Interface(["function runBatch(bytes)"]);

const vector = {
  deployer: DEPLOYER,
  verifyingContract: VERIFYING,
  chainId: 31337,
  token: TOKEN,
  vault: VAULT,
  bob: BOB,
  sourceHash,
  steps,
  digest,
  expectedCalldata: [
    erc20.encodeFunctionData("transfer", [BOB, 7n]),
    batcher.encodeFunctionData("runBatch", ["0xdeadbeef"]),
  ],
};

mkdirSync(new URL("../../flow/test/.vectors/", import.meta.url), { recursive: true });
writeFileSync(new URL("../../flow/test/.vectors/deflate.json", import.meta.url), JSON.stringify(vector, null, 2));
console.log("wrote deflate vector; verifying contract", VERIFYING, "digest", digest);
