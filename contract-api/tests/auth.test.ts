// Auth envelope tests: the TS digest builders must byte-match the Solidity
// formula (keccak256(abi.encode(typehash, params)) inside the 0x1901
// envelope) — this is the funds-data-v2 lesson applied to auth.
import { test } from "node:test";
import assert from "node:assert/strict";
import { AbiCoder, Wallet, keccak256, concat, recoverAddress, TypedDataEncoder } from "ethers";
import {
  authDomain,
  transferAuthDigest,
  signTransferAuth,
  TRANSFER_AUTH_TYPES,
} from "@mythdao/contract-api";

const TOKEN = "0x" + "aa".repeat(20);
const FROM = "0x" + "a1".repeat(20);
const TO = "0x" + "b0".repeat(20);
const NONCE = "0x" + "42".repeat(32);

const domain = authDomain(31337, TOKEN, "AuthMock");
const auth = { from: FROM, to: TO, value: 300n, validAfter: 0n, validBefore: 2n ** 256n - 1n, nonce: NONCE };

test("digest matches the Solidity struct-hash formula exactly", () => {
  const typehash = keccak256(
    new TextEncoder().encode(
      "TransferWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)",
    ),
  );
  const structHash = keccak256(
    AbiCoder.defaultAbiCoder().encode(
      ["bytes32", "address", "address", "uint256", "uint256", "uint256", "bytes32"],
      [typehash, FROM, TO, 300n, 0n, 2n ** 256n - 1n, NONCE],
    ),
  );
  const domainSep = keccak256(
    AbiCoder.defaultAbiCoder().encode(
      ["bytes32", "bytes32", "bytes32", "uint256", "address"],
      [
        keccak256(
          new TextEncoder().encode(
            "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)",
          ),
        ),
        keccak256(new TextEncoder().encode("AuthMock")),
        keccak256(new TextEncoder().encode("1")),
        31337n,
        TOKEN,
      ],
    ),
  );
  const expected = keccak256(concat(["0x1901", domainSep, structHash]));
  assert.equal(transferAuthDigest(domain, auth), expected);
  // And TypedDataEncoder.hash agrees with our manual construction.
  assert.equal(TypedDataEncoder.hash(domain, TRANSFER_AUTH_TYPES, auth), expected);
});

test("EOA signTypedData recovers the signer", async () => {
  const w = new Wallet("0x" + "11".repeat(32));
  const sig = await signTransferAuth(w, domain, { ...auth, from: w.address });
  const digest = transferAuthDigest(domain, { ...auth, from: w.address });
  assert.equal(recoverAddress(digest, sig), w.address);
});

test("ArbitrarySigner path signs the digest raw", async () => {
  const seen: string[] = [];
  const fake = {
    address: "0x" + "cc".repeat(20),
    sign: async (digest: string) => {
      seen.push(digest);
      return "0xdead" as const;
    },
  };
  const sig = await signTransferAuth(fake as never, domain, auth);
  assert.equal(sig, "0xdead");
  assert.equal(seen[0], transferAuthDigest(domain, auth));
});
