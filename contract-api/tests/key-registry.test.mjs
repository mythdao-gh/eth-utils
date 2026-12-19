import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AbiCoder, TypedDataEncoder, keccak256, toUtf8Bytes } from "ethers";
import {
  DEFAULT_SCOPE,
  KNOWN_KEY_KINDS,
  accountKey,
  keyHashOf,
  keyRegistryDomain,
  kindId,
  kindName,
  PUBLISH_KEY_TYPES,
  REVOKE_KEY_TYPES,
} from "@mythdao/contract-api";

const REGISTRY = `0x${"11".repeat(20)}`;
const ACCOUNT = `0x${"22".repeat(20)}`;
const PUBKEY = "0xaa11bb22cc33";
const NONCE = `0x${"ab".repeat(32)}`;
const ZERO32 = `0x${"00".repeat(32)}`;
const coder = AbiCoder.defaultAbiCoder();

const keccak = (s) => keccak256(toUtf8Bytes(s));

const PUBLISH_SIG =
  "PublishKey(bytes32 account,bytes32 keyHash,bytes32 kindId,bytes32 scope,bytes32 supersedes,uint256 validAfter,uint256 validBefore,bytes32 nonce)";
const REVOKE_SIG = "RevokeKey(bytes32 account,bytes32 keyHash,uint256 validAfter,uint256 validBefore,bytes32 nonce)";

describe("typehashes are canonical", () => {
  it("matches keccak256 of the signature strings used by the contract", () => {
    assert.equal(keccak(PUBLISH_SIG), "0x5f5fa5d85251c5304524a79eb950cf8d62d05c022c978e01cde8c160bf32a0b0");
    assert.equal(keccak(REVOKE_SIG), "0xf72140c0fb34a074cefa0476f181f5950115e784fd8c13191fcc5591f329e63a");
  });

  it("declares fields in the same order as the signature string", () => {
    const sig = (name, fields) => `${name}(${fields.map((f) => `${f.type} ${f.name}`).join(",")})`;
    assert.equal(sig("PublishKey", PUBLISH_KEY_TYPES.PublishKey), PUBLISH_SIG);
    assert.equal(sig("RevokeKey", REVOKE_KEY_TYPES.RevokeKey), REVOKE_SIG);
  });
});

describe("kind identity is keccak of the pinned name", () => {
  it("uses keccak256(name) with no registry", () => {
    assert.equal(kindId("ml-kem-768.std.nist.fips.203"), keccak("ml-kem-768.std.nist.fips.203"));
  });

  it("makes the pin part of the identity", () => {
    assert.notEqual(kindId("ml-kem-768.std.nist.fips.203"), kindId("ml-kem-768.std.nist.fips.204"));
  });

  it("does not let two kinds share a keyHash for identical bytes", () => {
    assert.notEqual(keyHashOf(kindId("a.std.x"), PUBKEY), keyHashOf(kindId("b.std.x"), PUBKEY));
  });
});

describe("the naming convention", () => {
  it("builds scoped, pinned names for each provenance", () => {
    assert.equal(kindName.std("ml-kem-768", "nist.fips.203"), "ml-kem-768.std.nist.fips.203");
    assert.equal(kindName.pub("my-scheme", "0x9f2c"), "my-scheme.pub.0x9f2c");
    assert.equal(kindName.ar("cell-kem", "0x41ab"), "cell-kem-ar.0x41ab");
  });

  it("keeps the documented kinds convention-compliant", () => {
    for (const [origin, re] of [
      ["mlKem768", /\.std\./],
      ["x25519", /\.std\./],
      ["hpke", /\.std\./],
    ]) {
      assert.match(KNOWN_KEY_KINDS[origin], re, `${origin} must carry a .std. pin`);
    }
  });

  it("accepts any string as a kind (permissionless)", () => {
    // No allowlist: a brand-new autoresearched kind is usable immediately.
    assert.equal(kindId("totally-new.ar.0xdeadbeef"), keccak("totally-new.ar.0xdeadbeef"));
  });
});

describe("keyHashOf matches the contract's keyIdOf", () => {
  it("equals keccak256(abi.encode(kindId, pubkey))", () => {
    const KIND = kindId(KNOWN_KEY_KINDS.mlKem768);
    assert.equal(keyHashOf(KIND, PUBKEY), keccak256(coder.encode(["bytes32", "bytes"], [KIND, PUBKEY])));
  });
});

describe("accountKey matches the contract's address normalisation", () => {
  it("left-pads the 20-byte address to bytes32", () => {
    assert.equal(accountKey(ACCOUNT), `0x${"00".repeat(12)}${"22".repeat(20)}`);
    assert.equal(accountKey(ACCOUNT).length, 66);
  });
});

describe("publish digest matches what Solidity verifies", () => {
  it("reproduces the contract's PublishKey EIP-712 envelope", () => {
    const KIND = kindId(KNOWN_KEY_KINDS.mlKem768);
    const SCOPE = `0x${"33".repeat(32)}`;
    const SUPERSEDES = `0x${"44".repeat(32)}`;
    const domain = keyRegistryDomain(31337, REGISTRY);
    const value = {
      account: accountKey(ACCOUNT),
      keyHash: keyHashOf(KIND, PUBKEY),
      kindId: KIND,
      scope: SCOPE,
      supersedes: SUPERSEDES,
      validAfter: 0n,
      validBefore: 2n ** 256n - 1n,
      nonce: NONCE,
    };
    const tsDigest = TypedDataEncoder.hash(domain, PUBLISH_KEY_TYPES, value);

    const structHash = keccak256(
      coder.encode(
        ["bytes32", "bytes32", "bytes32", "bytes32", "bytes32", "bytes32", "uint256", "uint256", "bytes32"],
        [
          keccak(PUBLISH_SIG),
          value.account,
          value.keyHash,
          value.kindId,
          value.scope,
          value.supersedes,
          value.validAfter,
          value.validBefore,
          value.nonce,
        ],
      ),
    );
    const domainSeparator = keccak256(
      coder.encode(
        ["bytes32", "bytes32", "bytes32", "uint256", "address"],
        [
          keccak("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
          keccak("KeyRegistry"),
          keccak("1"),
          31337n,
          REGISTRY,
        ],
      ),
    );
    const solDigest = keccak256(`0x1901${domainSeparator.slice(2)}${structHash.slice(2)}`);
    assert.equal(tsDigest, solDigest);
  });
});

describe("revoke digest matches what Solidity verifies", () => {
  it("reproduces the contract's RevokeKey EIP-712 envelope", () => {
    const KEYHASH = `0x${"cd".repeat(32)}`;
    const domain = keyRegistryDomain(1, REGISTRY);
    const value = { account: accountKey(ACCOUNT), keyHash: KEYHASH, validAfter: 5n, validBefore: 10n, nonce: NONCE };
    const tsDigest = TypedDataEncoder.hash(domain, REVOKE_KEY_TYPES, value);

    const structHash = keccak256(
      coder.encode(
        ["bytes32", "bytes32", "bytes32", "uint256", "uint256", "bytes32"],
        [keccak(REVOKE_SIG), value.account, value.keyHash, value.validAfter, value.validBefore, value.nonce],
      ),
    );
    const domainSeparator = keccak256(
      coder.encode(
        ["bytes32", "bytes32", "bytes32", "uint256", "address"],
        [
          keccak("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
          keccak("KeyRegistry"),
          keccak("1"),
          1n,
          REGISTRY,
        ],
      ),
    );
    assert.equal(tsDigest, keccak256(`0x1901${domainSeparator.slice(2)}${structHash.slice(2)}`));
  });
});

describe("defaults", () => {
  it("uses bytes32(0) as the default scope", () => {
    assert.equal(DEFAULT_SCOPE, ZERO32);
  });
});