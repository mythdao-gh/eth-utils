// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IGovernanceAuthority} from "./IGovernanceAuthority.sol";

/// @title OwnedAuthority — one owner per core (multi-tenant)
/// @notice A single deployment serves many cores; each core claims its owner
///         slot once, keyed by `msg.sender` (so a deterministic address cannot
///         be front-run), and the owner may then hand it over. This is the
///         `IAuthorityModule` shape the `sc` cores and the new cores use.
contract OwnedAuthority is IGovernanceAuthority {
    mapping(address core => address owner) public ownerOf;

    event CoreClaimed(address indexed core, address indexed owner);
    event OwnerSet(address indexed core, address indexed previous, address indexed next);

    error AlreadyClaimed(address core);
    error NotClaimed(address core);
    error InvalidOwner();
    error NotOwner();

    /// @notice Claim the owner slot for `msg.sender` (the core). First write wins.
    ///         data = abi.encode(address owner) or empty (owner = msg.sender).
    function claim(bytes calldata data) external {
        if (ownerOf[msg.sender] != address(0)) revert AlreadyClaimed(msg.sender);
        address owner_ = data.length == 0 ? msg.sender : abi.decode(data, (address));
        if (owner_ == address(0)) revert InvalidOwner();
        ownerOf[msg.sender] = owner_;
        emit CoreClaimed(msg.sender, owner_);
    }

    /// @notice Rotate the owner of a core. Only the current owner.
    function setOwner(address core, address next) external {
        address cur = ownerOf[core];
        if (cur == address(0)) revert NotClaimed(core);
        if (msg.sender != cur) revert NotOwner();
        if (next == address(0)) revert InvalidOwner();
        ownerOf[core] = next;
        emit OwnerSet(core, cur, next);
    }

    /// @notice Unclaimed cores authorize nobody (false, not a revert) so a
    ///         consumer's try/catch or boolean check behaves predictably.
    function isAuthorized(address core, address caller, bytes4, bytes calldata) external view returns (bool) {
        address owner = ownerOf[core];
        return owner != address(0) && caller == owner;
    }

    function feeRecipient(address core) external view returns (address) {
        return ownerOf[core];
    }
}
