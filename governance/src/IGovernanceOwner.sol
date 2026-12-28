// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title IGovernanceOwner — owner-shaped governance object
/// @notice The owner interface for a beacon structure or a core authority: one
///         call that performs an arbitrary action. A `FutarchyDecision` with its
///         single outflow path is an owner with no adapter; a `Committee`
///         (weighted signatures) and a `GovernanceExecutor` (a passed decision's
///         batch) implement it too.
interface IGovernanceOwner {
    /// @notice Perform `data` on `to` (with `value` forwarded).
    function execute(address to, uint256 value, bytes calldata data) external returns (bytes memory);
}
