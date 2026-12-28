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
    /// @dev id slot: keccak256("mythdao.governance.proxy.id") - 1 (pinned; test asserts it)
    bytes32 internal constant ID_SLOT = 0x273ad80275d806d2a17c7641999a8951a95d241e7e54799abc66fbb30e240cae;

    error InitFailed(bytes reason);
    error ZeroBeacon();
    error UnknownId(bytes32 id);

    constructor(address beacon_, bytes32 id_, bytes memory initData) {
        if (beacon_ == address(0)) revert ZeroBeacon();
        bytes32 bs = BEACON_SLOT;
        bytes32 is_ = ID_SLOT;
        assembly ("memory-safe") {
            sstore(bs, beacon_)
            sstore(is_, id_)
        }
        // An unregistered id (typo / deploy-order mistake) must not silently
        // "succeed": delegatecall to a codeless address returns ok=true with
        // empty returndata, leaving an uninitialized core (or a proxy whose every
        // call is a silent no-op). Check it whatever initData is.
        address impl = IMultiBeacon(beacon_).implementation(id_);
        if (impl == address(0)) revert UnknownId(id_);
        if (initData.length > 0) {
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
        // A zero implementation means the id is unregistered (or the beacon is
        // wrong). delegatecall to a codeless address SUCCEEDS with empty
        // returndata, so a missing check turns every call into a silent no-op —
        // a consumer reading an empty return as success would be fooled.
        if (impl == address(0)) revert UnknownId(i);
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
