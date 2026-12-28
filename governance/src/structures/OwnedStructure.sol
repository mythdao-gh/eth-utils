// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IGovernanceStructure} from "../IGovernanceStructure.sol";

/// @title OwnedStructure — one owner address decides upgrades
/// @notice The owner may be an EOA during bootstrap, a `Committee`, a
///         `GovernanceExecutor`, or an `IAuthorityModule`-shaped authority. The
///         proof is empty: the caller is the owner.
///
///         Handing over: `transferOwnership` is owner-only. Over an
///         authorization-critical core the owner must never be an EOA (see
///         SPEC.md) — that is a deployment rule, not enforced here.
contract OwnedStructure is IGovernanceStructure {
    address public owner;

    event OwnershipTransferred(address indexed previous, address indexed next);

    error NotOwner();
    error ZeroAddress();

    constructor(address owner_) {
        if (owner_ == address(0)) revert ZeroAddress();
        owner = owner_;
        emit OwnershipTransferred(address(0), owner_);
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    function isAuthorized(bytes32, address caller, address, bytes calldata) external view returns (bool) {
        return caller == owner;
    }

    function canSetStructure(bytes32, address caller, bytes calldata) external view returns (bool) {
        return caller == owner;
    }

    function transferOwnership(address next) external onlyOwner {
        if (next == address(0)) revert ZeroAddress();
        emit OwnershipTransferred(owner, next);
        owner = next;
    }
}
