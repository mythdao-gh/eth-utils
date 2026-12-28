// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IGovernanceStructure} from "../IGovernanceStructure.sol";

/// @title FutarchyStructure — a structure owned by the futarchy executor
/// @notice The upgrade authority is the `GovernanceExecutor` (a futarchy
///         decision's outflow). `isAuthorized` and `canSetStructure` succeed
///         only when the caller is the executor — and the executor itself only
///         runs a proposal's batch after the decision says pass, so an upgrade
///         is "a passed futarchy decision called setImplementation".
///
///         The executor address may be handed over by its current value (e.g.
///         bootstrap -> the real executor) via `setExecutor`.
contract FutarchyStructure is IGovernanceStructure {
    address public executor;

    event ExecutorSet(address indexed previous, address indexed next);

    error NotExecutor();
    error ZeroAddress();

    constructor(address executor_) {
        if (executor_ == address(0)) revert ZeroAddress();
        executor = executor_;
    }

    function isAuthorized(bytes32, address caller, address, bytes calldata) external view returns (bool) {
        return caller == executor;
    }

    function canSetStructure(bytes32, address caller, bytes calldata) external view returns (bool) {
        return caller == executor;
    }

    /// @notice Rotate the executor (only the current one).
    function setExecutor(address next) external {
        if (msg.sender != executor) revert NotExecutor();
        if (next == address(0)) revert ZeroAddress();
        emit ExecutorSet(executor, next);
        executor = next;
    }
}
