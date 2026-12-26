// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ValidatorBase} from "./ValidatorBase.sol";

/// @title EcdsaValidator — an EOA key as a validator (both backends)
/// @notice The simplest useful validator: one secp256k1 signer, installed once,
///         serves `validateUserOp` (4337) and `validateFrame` (frames).
contract EcdsaValidator is ValidatorBase {
    address public immutable signer;

    constructor(address signer_) {
        signer = signer_;
    }

    function _verify(bytes32 digest, bytes memory data) internal view override returns (bool) {
        if (data.length != 65) return false;
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly ("memory-safe") {
            r := mload(add(data, 0x20))
            s := mload(add(data, 0x40))
            v := byte(0, mload(add(data, 0x60)))
        }
        if (v < 27) v += 27;
        address recovered = ecrecover(digest, v, r, s);
        return recovered != address(0) && recovered == signer;
    }
}
