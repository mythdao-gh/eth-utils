// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// Minimal risc0 verifier surface (the router/groth16 verify entrypoint).
interface IRiscZeroVerifierLike {
    function verify(bytes calldata seal, bytes32 imageId, bytes32 journalDigest) external view;
}

/// IBatchVerifier adapter over a risc0 verifier. The proof is the seal; the
/// journal digest is sha256(journal), matching the guest's commit.
contract Risc0BatchVerifier {
    IRiscZeroVerifierLike public immutable verifier;

    constructor(address verifier_) {
        verifier = IRiscZeroVerifierLike(verifier_);
    }

    function verify(bytes calldata proof, bytes32 imageId, bytes32 journalDigest) external view {
        verifier.verify(proof, imageId, journalDigest);
    }
}
