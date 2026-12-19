// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IKeyVerifier} from "../IKeyVerifier.sol";

/// Test double for a key kind's possession verifier: accepts a proof equal to
/// `keccak256(abi.encode(digest, pubkey))`, so tests can assert that the
/// registry routes to the right verifier with the right digest.
contract MockKeyVerifier is IKeyVerifier {
    bool public lastResult = true;
    function setResult(bool v) external { lastResult = v; }
    function verify(bytes32 digest, bytes calldata pubkey, bytes calldata proof) external view returns (bool) {
        if (!lastResult) return false;
        return keccak256(abi.encode(digest, pubkey)) == bytes32(proof);
    }
    function expectedProof(bytes32 digest, bytes calldata pubkey) external pure returns (bytes memory) {
        return abi.encode(keccak256(abi.encode(digest, pubkey)));
    }
}
