// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IMultiBeacon} from "./IMultiBeacon.sol";

/// @title BeaconResolver — an in-place UUPS → MultiBeacon shim
/// @notice For a proxy whose address must be preserved (it holds state, a
///         CREATE2-derived identity, a signed binding) and which today resolves
///         its implementation from the ERC-1967 implementation slot (UUPS).
///
///         Migrate with the existing upgrade path:
///           1. `upgradeTo(address(resolver))` (or `upgradeToAndCall`) authorized
///              by the CURRENT logic's `authorizeUpgrade` — the old owner signs
///              the transition;
///           2. from then on every call hits this resolver: it reads `beacon` and
///              `id` (constructor immutables) and delegatecalls
///              `beacon.implementation(id)`.
///
///         The resolver implements `beacon()`, `id()` and `implementation()`, so
///         the shared read helper resolves it exactly like a `GovernedProxy`.
///         It has **no** `upgradeTo`/`authorizeUpgrade`/`transferOwnership`: the
///         MultiBeacon is the only upgrade path, and an old-style `upgradeTo`
///         call reverts (never two authorities alive).
///
///         **Never clear the ERC-1967 implementation slot**: it keeps the
///         resolver; a codeless address would make every delegatecall *succeed*
///         with empty return data (silent no-op writes) instead of reverting.
contract BeaconResolver {
    /// @dev ERC-1967 beacon slot — written by the read helper/spec, unused here.
    bytes32 internal constant BEACON_SLOT = 0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50;

    address private immutable _beacon;
    bytes32 private immutable _id;

    error ZeroBeacon();

    constructor(address beacon_, bytes32 id_) {
        if (beacon_ == address(0)) revert ZeroBeacon();
        _beacon = beacon_;
        _id = id_;
    }

    /// @notice The multibeacon this proxy reads its core from.
    function beacon() external view returns (address) {
        return _beacon;
    }

    /// @notice This proxy's id in the beacon's set.
    function id() external view returns (bytes32) {
        return _id;
    }

    /// @notice The core this proxy currently delegates to.
    function implementation() external view returns (address) {
        return IMultiBeacon(_beacon).implementation(_id);
    }

    fallback() external payable {
        address impl = IMultiBeacon(_beacon).implementation(_id);
        assembly ("memory-safe") {
            calldatacopy(0, 0, calldatasize())
            let ok := delegatecall(gas(), impl, 0, calldatasize(), 0, 0)
            returndatacopy(0, 0, returndatasize())
            switch ok
            case 0 { revert(0, returndatasize()) }
            default { return(0, returndatasize()) }
        }
    }

    receive() external payable {}
}
