// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice The minimal WOTS+C verification seam: a pinned public key, a 32-byte
///         message, and a signature.
interface IWotsCVerifier {
    /// @param publicKey 32 bytes (publicParam ‖ leaf)
    /// @param message the 32-byte message the signature commits to
    /// @param signature abi.encode(WotsC.Signature)
    function verify(bytes32 publicKey, bytes32 message, bytes calldata signature) external view returns (bool);
}
