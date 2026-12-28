// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IGovernanceStructure} from "../IGovernanceStructure.sol";
import {IGovernanceAuthority} from "../IGovernanceAuthority.sol";

/// @title AuthorityStructure — an IGovernanceAuthority-backed structure
/// @notice Lets an `IAuthorityModule`-shaped authority (a MAYO-authorized
///         predicate, a role authority, a futarchy executor adapter) act as a
///         beacon structure.
///
///         The authority is asked with the full context, so it can bind an
///         authorization to a specific id and a specific next implementation:
///
///           isAuthorized(id, caller, next, proof)
///             -> authority.isAuthorized(subject, caller, setImplementation,
///                                       abi.encode(id, next, proof))
///           canSetStructure(id, caller, proof)
///             -> authority.isAuthorized(subject, caller, setStructure,
///                                       abi.encode(id, proof))
///
///         An authority that only wants a boolean can ignore the extra words;
///         one that signs approvals must decode `(id, next, proof)` from `data`
///         and compare against the real target (otherwise a signature for
///         "id X -> impl A" would also authorize "id X -> impl B").
contract AuthorityStructure is IGovernanceStructure {
    IGovernanceAuthority public immutable authority;
    address public immutable subject;

    bytes4 internal constant SET_IMPL_SELECTOR = bytes4(keccak256("setImplementation(bytes32,address,bytes)"));
    bytes4 internal constant SET_STRUCTURE_SELECTOR = bytes4(keccak256("setStructure(bytes32,address,bytes)"));

    constructor(IGovernanceAuthority authority_, address subject_) {
        authority = authority_;
        subject = subject_;
    }

    function isAuthorized(bytes32 id, address caller, address next, bytes calldata proof)
        external
        view
        returns (bool)
    {
        return authority.isAuthorized(subject, caller, SET_IMPL_SELECTOR, abi.encode(id, next, proof));
    }

    function canSetStructure(bytes32 id, address caller, bytes calldata proof) external view returns (bool) {
        return authority.isAuthorized(subject, caller, SET_STRUCTURE_SELECTOR, abi.encode(id, proof));
    }
}
