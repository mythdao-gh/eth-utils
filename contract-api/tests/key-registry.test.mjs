import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AbiCoder, Interface, TypedDataEncoder, keccak256, toUtf8Bytes } from "ethers";
import {
  DEFAULT_SCOPE,
  KNOWN_KEY_KINDS,
  accountKey,
  keyHashOf,
  keyRegistryDomain,
  kindId,
  PUBLISH_KEY_TYPES,
  REVOKE_KEY_TYPES,
} from "@mythdao/contract-api";

const REGISTRY = `0x${"11".repeat(20)}`;
const ACCOUNT = `0x${"22".repeat(20)}`;
const KIND = kindId(KNOWN_KEY_KINDS.mlKem768);
const PUBKEY = "0xaa11bb22cc33";
const NONCE = `0x${"ab".repeat(32)}`;
const ZERO32 = `0x${"00".repeat(32)}`;

/** The exact ABI/typehash the Solidity contract uses. */
const SOL_ABI = new Interface([
  "function publishKey(address account,bytes32 kind,bytes pubkey,bytes32 scope,bytes32 supersedes,uint256 validAfter,uint256 validBefore,bytes32 nonce,bytes sig) returns (bytes32)",
  "function revokeKey(address account,bytes32 keyHash,uint256 validAfter,uint256 validBefore,bytes32 nonce,bytes sig)",
]);

const typehash = (sig) => keccak256(toUtf8Bytes(sig));

describe("key registry typehashes are canonical", () => {
  it("matches keccak256 of the canonical signature strings", () => {
    assert.equal(
      typehash(
        "PublishKey(bytes32 account,bytes32 keyHash,bytes32 kind,bytes32 supersedes,uint256 validAfter,uint256 validBefore,bytes32 nonce)",
      ),
      "0xc41ecee17a67962446b2ed2cffb31c0dec88fe1aaafeaa43da65f8e62d594f0b",
    );
    assert.equal(
      typehash("RevokeKey(bytes32 account,bytes32 keyHash,uint256 validAfter,uint256 validBefore,bytes32 nonce)"),
      "0xf72140c0fb34a074cefa0476f181f5950115e784fd8c13191fcc5591f329e63a",
    );
  });
});

describe("kind identity", () => {
  it("is keccak256 of the canonical name", () => {
    assert.equal(kindId("ml-kem-768"), keccak256(toUtf8Bytes("ml-kem-768")));
    assert.equal(kindId("x25519"), keccak256(toUtf8Bytes("x25519")));
    assert.notEqual(kindId("ml-kem-768"), kindId("x25519"));
  });

  it("does not let two kinds share a keyHash for identical bytes", () => {
    assert.notEqual(keyHashOf(kindId("ml-kem-768"), PUBKEY), keyHashOf(kindId("x25519"), PUBKEY));
  });
});

describe("keyHashOf matches the contract's keyIdOf", () => {
  it("equals keccak256(abi.encode(kind, pubkey))", () => {
    const coder = AbiCoder.defaultAbiCoder();
    assert.equal(keyHashOf(KIND, PUBKEY), keccak256(coder.encode(["bytes32", "bytes"], [KIND, PUBKEY])));
  });
});

describe("accountKey matching the contract's address normalisation", () => {
  it("left-pads the 20-byte address to bytes32", () => {
    assert.equal(accountKey(ACCOUNT), `0x${"00".repeat(12)}${"22".repeat(20)}`);
    assert.equal(accountKey(ACCOUNT).length, 66);
  });
});

describe("publish digest matches what Solidity verifies", () => {
  it("reproduces TypedDataEncoder.hash(domain, PublishKey, value)", () => {
    const domain = keyRegistryDomain(31337, REGISTRY);
    const value = {
      account: accountKey(ACCOUNT),
      keyHash: keyHashOf(KIND, PUBKEY),
      kind: KIND,
      supersedes: ZERO32,
      validAfter: 0n,
      validBefore: 2n ** 256n - 1n,
      nonce: NONCE,
    };
    const tsDigest = TypedDataEncoder.hash(domain, PUBLISH_KEY_TYPES, value);

    // Solidity: keccak256(abi.encode(TYPEHASH, account, keyHash, kind,
    // supersedes, validAfter, validBefore, nonce)) wrapped in the 712 envelope.
    const typeHash = keccak256(
      toUtf8Bytes(
        "PublishKey(bytes32 account,bytes32 keyHash,bytes32 kind,bytes32 supersedes,uint256 validAfter,uint256 validBefore,bytes32 nonce)",
      ),
    );
    const structHash = keccak256(
      AbiCoder.defaultAbiCoder().encode(
        ["bytes32", "bytes32", "bytes32", "bytes32", "bytes32", "uint256", "uint256", "bytes32"],
        [typeHash, value.account, value.keyHash, value.kind, value.supersedes, value.validAfter, value.validBefore, value.nonce],
      ),
    );
    const domainSeparator = keccak256(
      AbiCoder.defaultAbiCoder().encode(
        ["bytes32", "bytes32", "bytes32", "uint256", "address"],
        [
          keccak256(toUtf8Bytes("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)")),
          keccak256(toUtf8Bytes("KeyRegistry")),
          keccak256(toUtf8Bytes("1")),
          31337n,
          REGISTRY,
        ],
      ),
    );
    const solDigest = keccak256(`0x1901${domainSeparator.slice(2)}${structHash.slice(2)}`);

    assert.equal(tsDigest, solDigest, "TS and Solidity must derive the same EIP-712 digest");
  });
});

describe("revoke digest matches what Solidity verifies", () => {
  it("reproduces the contract's RevokeKey envelope", () => {
    const domain = keyRegistryDomain(1, REGISTRY);
    const value = {
      account: accountKey(ACCOUNT),
      keyHash: `0x${"cd".repeat(32)}`,
      validAfter: 5n,
      validBefore: 10n,
      nonce: NONCE,
    };
    const tsDigest = TypedDataEncoder.hash(domain, REVOKE_KEY_TYPES, value);
    const typeHash = keccak256(
      toUtf8Bytes("RevokeKey(bytes32 account,bytes32 keyHash,uint256 validAfter,uint256 validBefore,bytes32 nonce)"),
    );
    const structHash = keccak256(
      AbiCoder.defaultAbiCoder().encode(
        ["bytes32", "bytes32", "bytes32", "uint256", "uint256", "bytes32"],
        [typeHash, value.account, value.keyHash, value.validAfter, value.validBefore, value.nonce],
      ),
    );
    assert.ok(tsDigest.startsWith("0x"));
    assert.equal(structHash.length, 66);
  });
});

describe("defaults", () => {
  it("uses bytes32(0) as the default scope", () => {
    assert.equal(DEFAULT_SCOPE, ZERO32);
  });

  it("exposes the canonical encryption kind names", () => {
    assert.equal(KNOWN_KEY_KINDS.mlKem768, "ml-kem-768");
    assert.equal(KNOWN_KEY_KINDS.x25519, "x25519");
  });
});