// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IGovernanceStructure} from "../IGovernanceStructure.sol";

/// @title CommitteeStructure — weighted signatures authorize an upgrade
/// @notice The structure's authority is a `Committee` (§3 of the plan): an
///         upgrade call is authorized when the committee's signed batch
///         (`Committee.execute`) is what performs `setImplementation`. In
///         practice a `Committee` is itself a governance object, so the
///         structure's owner is the committee: `isAuthorized` checks the caller
///         is the committee, and the committee's own `execute` requires the
///         members' weighted signatures before it calls the beacon.
///
///         `proof` is unused here — the committee's signature gate lives in
///         `Committee.execute`.
contract CommitteeStructure is IGovernanceStructure {
    address public immutable committee;

    constructor(address committee_) {
        committee = committee_;
    }

    function isAuthorized(bytes32, address caller, address, bytes calldata) external view returns (bool) {
        return caller == committee;
    }

    function canSetStructure(bytes32, address caller, bytes calldata) external view returns (bool) {
        return caller == committee;
    }
}
