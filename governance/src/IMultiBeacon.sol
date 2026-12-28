// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IGovernanceStructure} from "./IGovernanceStructure.sol";

/// @title IMultiBeacon — one beacon, a set of contracts, a governance structure
/// @notice Maps `bytes32 id -> implementation` for a **set** of contracts, so
///         several contracts share one beacon and one governance decision can
///         move the whole set (or one id). Every mutation is gated by the
///         governance structure of that id — the beacon holds no owner.
///
///         - `implementation()` (no-arg, IBeacon compat) returns the **id-0**
///           implementation only; a proxy whose id is non-zero must read
///           `implementation(id)` (a generic BeaconProxy over a MultiBeacon would
///           silently run id 0's core).
///         - `registerCore` is one-time and reverts if the id is already set:
///           there is no overwrite path that bypasses `setImplementation`.
///         - `setStructure` is gated by the **current** `structureOf(id)` (not
///           the default), so a per-id `NullStructure` can never be left.
interface IMultiBeacon {
    function implementation(bytes32 id) external view returns (address);
    function implementation() external view returns (address); // IBeacon compat: id 0
    function ids() external view returns (bytes32[] memory);
    function structureOf(bytes32 id) external view returns (IGovernanceStructure);
    function defaultStructure() external view returns (IGovernanceStructure);

    function registerCore(bytes32 id, address impl, bytes calldata proof) external;
    function setImplementation(bytes32 id, address next, bytes calldata proof) external;
    function setStructure(bytes32 id, IGovernanceStructure next, bytes calldata proof) external;
    function setDefaultStructure(IGovernanceStructure next, bytes calldata proof) external;
}
