// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IMultiBeacon} from "./IMultiBeacon.sol";

/// @title GovernedProxy — a proxy over a MultiBeacon id
/// @notice Stores the beacon (the ERC-1967 beacon slot) and its **id** (a slot
///         next to it). Its fallback resolves `beacon.implementation(id)` and
///         delegatecalls the core. The proxy address is the identity: state,
///         EIP-712 domain, CREATE2-derived addresses and signed bindings all
///         live here.
///
///         A `GovernedProxy` with a non-zero id must never be read through the
///         no-arg `implementation()` (that is id 0 only) — readers use
///         `beacon()` + `id()` (see `IGovernedProxy`).
contract GovernedProxy {
    /// @dev ERC-1967 beacon slot: keccak256("eip1967.proxy.beacon") - 1
    bytes32 internal constant BEACON_SLOT = 0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50;
    /// @dev id slot: keccak256("mythdao.governance.proxy.id") - 1
    bytes32 internal constant ID_SLOT = 0x6b1a3c2d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f9;

    error InitFailed(bytes reason);
    error ZeroBeacon();

    constructor(address beacon_, bytes32 id_, bytes memory initData) {
        if (beacon_ == address(0)) revert ZeroBeacon();
        bytes32 bs = BEACON_SLOT;
        bytes32 is_ = ID_SLOT;
        assembly ("memory-safe") {
            sstore(bs, beacon_)
            sstore(is_, id_)
        }
        if (initData.length > 0) {
            address impl = IMultiBeacon(beacon_).implementation(id_);
            (bool ok, bytes memory reason) = impl.delegatecall(initData);
            if (!ok) revert InitFailed(reason);
        }
    }

    /// @notice The multibeacon this proxy reads its core from.
    function beacon() external view returns (address b) {
        bytes32 bs = BEACON_SLOT;
        assembly ("memory-safe") {
            b := sload(bs)
        }
    }

    /// @notice This proxy's id in the beacon's set.
    function id() external view returns (bytes32 i) {
        bytes32 is_ = ID_SLOT;
        assembly ("memory-safe") {
            i := sload(is_)
        }
    }

    /// @notice The core this proxy currently delegates to (read-side helper).
    function implementation() external view returns (address impl) {
        (address b, bytes32 i) = _beaconAndId();
        impl = IMultiBeacon(b).implementation(i);
    }

    function _beaconAndId() internal view returns (address b, bytes32 i) {
        bytes32 bs = BEACON_SLOT;
        bytes32 is_ = ID_SLOT;
        assembly ("memory-safe") {
            b := sload(bs)
            i := sload(is_)
        }
    }

    fallback() external payable {
        (address b, bytes32 i) = _beaconAndId();
        address impl = IMultiBeacon(b).implementation(i);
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
