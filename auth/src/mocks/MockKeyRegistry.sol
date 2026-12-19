// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {KeyRegistry} from "../KeyRegistry.sol";

/// Concrete KeyRegistry for the test suite: names the AuthCore EIP-712 domain
/// and exposes the envelope digest so tests sign exactly what is verified.
contract MockKeyRegistry is KeyRegistry {
    constructor() {
        _initAuthDomain("KeyRegistry");
    }

    function digestForTest(bytes32 structHash) external view returns (bytes32) {
        return _authDigest(structHash);
    }

    function accountKeyOf(address account) external pure returns (bytes32) {
        return _account(account);
    }
}
