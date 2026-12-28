// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IGovernanceStructure} from "./IGovernanceStructure.sol";
import {IMultiBeacon} from "./IMultiBeacon.sol";

/// @title MultiBeacon — one beacon, a set of contracts, a governance structure
/// @notice `bytes32 id -> implementation` for a set of contracts, plus a
///         governance structure per id (or a default). No owner: every mutation
///         is authorized by the structure of the id it touches.
///
///         Storage is plain (not proxied): a MultiBeacon is a singleton per
///         project, deployed once, and is itself never behind a proxy.
contract MultiBeacon is IMultiBeacon {
    /// @dev ERC-7201: keccak256(abi.encode(uint256(keccak256("mythdao.governance.multibeacon.v1")) - 1)) & ~0xff
    bytes32 private constant SLOT = 0xae9fc83ff22ed72f1d6361032974ae2496d13ad25870170c9d536b234d353900;

    struct Layout {
        mapping(bytes32 => address) impls;
        mapping(bytes32 => IGovernanceStructure) structures;
        IGovernanceStructure defaultStructure;
        bytes32[] ids;
    }

    event CoreRegistered(bytes32 indexed id, address impl);
    event ImplementationSet(bytes32 indexed id, address previous, address next);
    event StructureSet(bytes32 indexed id, IGovernanceStructure structure);
    event DefaultStructureSet(IGovernanceStructure structure);

    error IdAlreadySet(bytes32 id);
    error UnknownId(bytes32 id);
    error NotAuthorized();
    error ZeroAddress();

    function _l() private pure returns (Layout storage l) {
        assembly ("memory-safe") {
            l.slot := SLOT
        }
    }

    /// @notice The beacon's constructor: the default structure is fixed at deploy
    ///         time (e.g. a `FutarchyStructure` over the executor).
    constructor(IGovernanceStructure defaultStructure_) {
        if (address(defaultStructure_) == address(0)) revert ZeroAddress();
        _l().defaultStructure = defaultStructure_;
        emit DefaultStructureSet(defaultStructure_);
    }

    // ---- reads -------------------------------------------------------------

    function implementation(bytes32 id) external view returns (address) {
        return _l().impls[id];
    }

    /// @inheritdoc IMultiBeacon
    /// @dev IBeacon compat — the **id-0** implementation only. A proxy whose id
    ///      is non-zero must read `implementation(id)`.
    function implementation() external view returns (address) {
        return _l().impls[bytes32(0)];
    }

    function ids() external view returns (bytes32[] memory) {
        return _l().ids;
    }

    function structureOf(bytes32 id) public view returns (IGovernanceStructure) {
        IGovernanceStructure s = _l().structures[id];
        return address(s) == address(0) ? _l().defaultStructure : s;
    }

    function defaultStructure() external view returns (IGovernanceStructure) {
        return _l().defaultStructure;
    }

    // ---- mutations (all structure-gated) -----------------------------------

    /// @notice Register a new id (one-time). Gated by the **default**
    ///         structure's `canSetStructure`: adding an id must not be an
    ///         unguarded way to mint a new governable contract under the beacon.
    ///         Reverts if the id is already set (no overwrite bypassing
    ///         `setImplementation`).
    function registerCore(bytes32 id, address impl, bytes calldata proof) external {
        Layout storage l = _l();
        if (l.impls[id] != address(0)) revert IdAlreadySet(id);
        if (impl == address(0)) revert ZeroAddress();
        if (!l.defaultStructure.canSetStructure(id, msg.sender, proof)) revert NotAuthorized();
        l.impls[id] = impl;
        l.ids.push(id);
        emit CoreRegistered(id, impl);
    }

    /// @notice Replace the core of an existing id. Gated by `structureOf(id)`.
    function setImplementation(bytes32 id, address next, bytes calldata proof) external {
        Layout storage l = _l();
        address prev = l.impls[id];
        if (prev == address(0)) revert UnknownId(id);
        if (next == address(0)) revert ZeroAddress();
        if (!structureOf(id).isAuthorized(id, msg.sender, next, proof)) revert NotAuthorized();
        l.impls[id] = next;
        emit ImplementationSet(id, prev, next);
    }

    /// @notice Change the structure of an id (or give it a per-id override).
    ///         Gated by the **current** `structureOf(id)` — a `NullStructure`
    ///         id can never be re-governed.
    function setStructure(bytes32 id, IGovernanceStructure next, bytes calldata proof) external {
        Layout storage l = _l();
        if (address(next) == address(0)) revert ZeroAddress();
        if (!structureOf(id).canSetStructure(id, msg.sender, proof)) revert NotAuthorized();
        l.structures[id] = next;
        emit StructureSet(id, next);
    }

    /// @notice Change the beacon-wide default structure. Gated by the current
    ///         default structure's `canSetStructure`.
    function setDefaultStructure(IGovernanceStructure next, bytes calldata proof) external {
        Layout storage l = _l();
        if (address(next) == address(0)) revert ZeroAddress();
        if (!l.defaultStructure.canSetStructure(bytes32(0), msg.sender, proof)) revert NotAuthorized();
        l.defaultStructure = next;
        emit DefaultStructureSet(next);
    }
}
