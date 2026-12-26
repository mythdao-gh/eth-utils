// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {WotsC} from "./WotsC.sol";
import {IWotsCVerifier} from "./IWotsCVerifier.sol";

/// @title WotsCRegistry — pin a WOTS+C public key to a name, once, by signature
/// @notice A permissionless registry: a name (`bytes32 id`) is bound to a
///         32-byte WOTS+C public key when a signature over `registryContext`
///         validates. One name → one key, one key → one name, no owner.
contract WotsCRegistry is IWotsCVerifier {
    mapping(bytes32 => bytes32) public keyOf;   // id => public key
    mapping(bytes32 => address) public registrar;

    event Registered(bytes32 indexed id, bytes32 publicKey, address registrant);

    error AlreadyRegistered();
    error InvalidSignature();

    /// @notice The context a registration signature commits to.
    function registryContext(bytes32 id, bytes32 publicKey) public pure returns (bytes32) {
        return keccak256(abi.encode("mythdao.wots.registry.v1", id, publicKey));
    }

    /// @notice Register `publicKey` under `id` with a signature over the context.
    function register(bytes32 id, bytes32 publicKey, WotsC.Signature memory sig) external {
        if (keyOf[id] != bytes32(0)) revert AlreadyRegistered();
        bytes32 context = registryContext(id, publicKey);
        if (!_verify(publicKey, context, sig)) revert InvalidSignature();
        keyOf[id] = publicKey;
        registrar[id] = msg.sender;
        emit Registered(id, publicKey, msg.sender);
    }

    /// @inheritdoc IWotsCVerifier
    function verify(bytes32 publicKey, bytes32 message, bytes calldata signature) external view returns (bool) {
        return _verifyBytes(publicKey, message, signature);
    }

    function _verify(bytes32 publicKey, bytes32 message, WotsC.Signature memory sig) private pure returns (bool) {
        (bytes16 pp, bytes16 leaf) = WotsC.unpackPublicKey(publicKey);
        return WotsC.verify(pp, 0, 0, message, sig, leaf);
    }

    function _verifyBytes(bytes32 publicKey, bytes32 message, bytes calldata signature) private pure returns (bool) {
        WotsC.Signature memory sig = abi.decode(signature, (WotsC.Signature));
        return _verify(publicKey, message, sig);
    }
}
