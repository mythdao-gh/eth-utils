// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IGovernanceStructure} from "../IGovernanceStructure.sol";
import {IGovernanceAuthority} from "../IGovernanceAuthority.sol";

/// @title AuthorityStructure — a structure backed by an IGovernanceAuthority
/// @notice Lets an `IAuthorityModule`-shaped authority (a MAYO-authorized
///         predicate, a role authority, a futarchy executor adapter) act as a
///         beacon structure. The authority is asked about `subject` (the
///         Multibeacon, so one authority can serve several beacons/ids):
///
///           isAuthorized(id, caller, next, proof)
///              -> authority.isAuthorized(subject, caller, setImplementation, proof)
///           canSetStructure(caller, proof)
///              -> authority.isAuthorized(subject, caller, setStructure, proof)
///
///         The `proof` is passed through as `data`.
contract AuthorityStructure is IGovernanceStructure {
    IGovernanceAuthority public immutable authority;
    address public immutable subject;

    bytes4 internal constant SET_IMPL_SELECTOR = bytes4(keccak256("setImplementation(bytes32,address,bytes)"));
    bytes4 internal constant SET_STRUCTURE_SELECTOR = bytes4(keccak256("setStructure(bytes32,address,bytes)"));

    constructor(IGovernanceAuthority authority_, address subject_) {
        authority = authority_;
        subject = subject_;
    }

    function isAuthorized(bytes32, address caller, address, bytes calldata proof) external view returns (bool) {
        return authority.isAuthorized(subject, caller, SET_IMPL_SELECTOR, proof);
    }

    function canSetStructure(address caller, bytes calldata proof) external view returns (bool) {
        return authority.isAuthorized(subject, caller, SET_STRUCTURE_SELECTOR, proof);
    }
}
