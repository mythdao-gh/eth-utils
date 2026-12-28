// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IGovernanceStructure} from "../IGovernanceStructure.sol";

/// @title NullStructure — "permissionless": nobody may ever upgrade
/// @notice Always refuses, and refuses every attempt to replace itself. An id
///         whose structure is a NullStructure is permanently frozen — that is
///         the point. A governable contract whose governance says "no one may
///         ever upgrade" is a GovernedProxy over a MultiBeacon with this
///         structure (distinct from an *immutable contract*, which is not
///         wrapped at all).
contract NullStructure is IGovernanceStructure {
    function isAuthorized(bytes32, address, address, bytes calldata) external pure returns (bool) {
        return false;
    }

    function canSetStructure(bytes32, address, bytes calldata) external pure returns (bool) {
        return false;
    }
}
