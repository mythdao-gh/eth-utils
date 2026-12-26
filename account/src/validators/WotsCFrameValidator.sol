// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ValidatorBase} from "./ValidatorBase.sol";
import {WotsC} from "wots/src/WotsC.sol";

/// @title WotsCFrameValidator — a rotating WOTS+C key as a validator (both backends)
/// @notice Our own post-quantum one-time signer. A WOTS+C key signs once; the
///         validator holds the *current* public key (configured at install) and
///         the account rotates it in an executed (SENDER) frame, because a
///         VERIFY frame is static and cannot write storage.
///
/// @dev The signature envelope is
///        abi.encode(bytes32 digest, bytes32 nextPublicKey, WotsC.Signature sig)
///      where `digest` is the message the account validated (a UserOp hash or
///      the frame's signature hash). Verify against `currentPublicKey`.
contract WotsCFrameValidator is ValidatorBase {
    /// @notice the key allowed to sign the next operation
    bytes32 public currentPublicKey;

    constructor(bytes32 initialPublicKey) {
        currentPublicKey = initialPublicKey;
    }

    /// @dev Rotate the key — only the account may call (reached by an executed
    ///      action, so msg.sender is the account).
    function rotate(bytes32 nextPublicKey) external {
        currentPublicKey = nextPublicKey;
    }

    function _splitEnvelope(bytes calldata data)
        internal
        pure
        override
        returns (bytes32 digest, bytes memory sig)
    {
        // keep the whole envelope: `_verify` decodes the two leading words + sig
        digest = bytes32(data[0:32]);
        sig = data;
    }

    function _verify(bytes32 digest, bytes memory data) internal view override returns (bool) {
        // data = abi.encode(bytes32 digest, bytes32 nextPublicKey, WotsC.Signature)
        (bytes32 d, , WotsC.Signature memory s) = abi.decode(data, (bytes32, bytes32, WotsC.Signature));
        if (d != digest) return false;
        (bytes16 pp, bytes16 leaf) = WotsC.unpackPublicKey(currentPublicKey);
        return WotsC.verify(pp, 0, 0, digest, s, leaf);
    }
}
