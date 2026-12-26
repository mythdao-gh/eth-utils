// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ValidatorBase} from "./ValidatorBase.sol";

interface IERC1271Like {
    function isValidSignature(bytes32 hash, bytes calldata signature) external view returns (bytes4);
}

/// @title Erc1271Validator — any contract signer as a validator (both backends)
/// @notice Lets a 1271-capable contract (e.g. another Safe-shaped account) be
///         the signer of this account, on either backend.
contract Erc1271Validator is ValidatorBase {
    address public immutable signer;

    constructor(address signer_) {
        signer = signer_;
    }

    function _verify(bytes32 digest, bytes memory data) internal view override returns (bool) {
        try IERC1271Like(signer).isValidSignature(digest, data) returns (bytes4 magic) {
            return magic == bytes4(0x1626ba7e);
        } catch {
            return false;
        }
    }
}
