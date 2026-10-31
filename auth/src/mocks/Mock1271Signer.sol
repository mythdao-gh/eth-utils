// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// A mock ERC-1271 contract signer: accepts signatures of the form
/// `bytes32(expectedDigest)` — i.e. it "signs" by being preloaded with the
/// digest it will accept (test double for the Cell/Safe 1271 path).
contract Mock1271Signer {
    bytes4 internal constant MAGIC = 0x1626ba7e;
    bytes32 public accepted;

    function accept(bytes32 digest) external {
        accepted = digest;
    }

    function isValidSignature(bytes32 hash, bytes calldata sig) external view returns (bytes4) {
        return (sig.length == 32 && bytes32(sig) == accepted && hash == accepted) ? MAGIC : bytes4(0xffffffff);
    }
}
