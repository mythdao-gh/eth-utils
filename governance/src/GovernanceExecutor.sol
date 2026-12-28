// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IGovernanceOwner} from "./IGovernanceOwner.sol";

/// @title GovernanceExecutor — the futarchy's outflow: a passed decision's batch
/// @notice Proposals are registered by anyone; a proposal is decided by a
///         futarchy decision oracle (an `IFutarchyDecider`: the two conditional
///         markets' verdict). `execute(proposalId)` is permissionless **after**
///         the decider says pass: it runs the proposal's call batch atomically
///         (revert-all), once.
///
///         The executor's address is the canonical governance owner used
///         elsewhere: a `FutarchyStructure`'s owner, a `Committee`'s elector, an
///         `IAuthorityModule`'s governor.
contract GovernanceExecutor is IGovernanceOwner {
    struct Call {
        address target;
        uint256 value;
        bytes data;
    }

    struct Proposal {
        address decider; // the futarchy decision that judges this proposal
        address proposer;
        Call[] calls;
        bool executed;
    }

    bytes32 private constant SLOT = 0x3c2b1a0f9e8d7c6b5a4938271605f4e3d2c1b0a9f8e7d6c5b4a39281706f5e40;

    struct Layout {
        mapping(bytes32 => Proposal) proposals;
        bytes32[] ids;
    }

    event ProposalCreated(bytes32 indexed id, address indexed decider, address indexed proposer, uint256 callCount);
    event Executed(bytes32 indexed id, address caller);

    error UnknownProposal(bytes32 id);
    error NotPassed(bytes32 id);
    error AlreadyExecuted(bytes32 id);
    error EmptyBatch();
    error CallFailed(uint256 index, bytes reason);
    error DeciderFailed(bytes32 id);

    function _l() private pure returns (Layout storage l) {
        assembly ("memory-safe") {
            l.slot := SLOT
        }
    }

    /// @notice Register a proposal: the decider that will judge it and the batch
    ///         it runs on pass. Anyone may register; the decider is the authority.
    function propose(address decider, Call[] calldata calls) external returns (bytes32 id) {
        if (calls.length == 0) revert EmptyBatch();
        if (decider == address(0)) revert DeciderFailed(bytes32(0));
        Layout storage l = _l();
        id = keccak256(abi.encode(decider, calls, l.ids.length, block.chainid, address(this)));
        Proposal storage p = l.proposals[id];
        p.decider = decider;
        p.proposer = msg.sender;
        for (uint256 i = 0; i < calls.length; i++) {
            p.calls.push(calls[i]);
        }
        l.ids.push(id);
        emit ProposalCreated(id, decider, msg.sender, calls.length);
    }

    function proposalCount() external view returns (uint256) {
        return _l().ids.length;
    }

    function proposalAt(uint256 i) external view returns (bytes32) {
        return _l().ids[i];
    }

    function callsOf(bytes32 id) external view returns (Call[] memory) {
        return _l().proposals[id].calls;
    }

    function executedOf(bytes32 id) external view returns (bool) {
        return _l().proposals[id].executed;
    }

    /// @notice Run the proposal's batch after the decider says pass. Permissionless.
    /// @param id the proposal
    function execute(bytes32 id) external returns (bytes[] memory results) {
        Layout storage l = _l();
        Proposal storage p = l.proposals[id];
        if (p.decider == address(0)) revert UnknownProposal(id);
        if (p.executed) revert AlreadyExecuted(id);
        (bool ok, bytes memory ret) = p.decider.staticcall(abi.encodeWithSignature("passed()"));
        if (!ok || ret.length < 32 || !abi.decode(ret, (bool))) revert NotPassed(id);

        p.executed = true;
        uint256 n = p.calls.length;
        results = new bytes[](n);
        for (uint256 i = 0; i < n; i++) {
            Call storage c = p.calls[i];
            (bool ok2, bytes memory ret2) = c.target.call{value: c.value}(c.data);
            if (!ok2) revert CallFailed(i, ret2);
            results[i] = ret2;
        }
        emit Executed(id, msg.sender);
    }

    /// @notice `IGovernanceOwner`: run a single call through the executor.
    /// @dev Only callable by the executor itself (an already-authorized
    ///      proposal batch calling back), so the owner surface is the executor's
    ///      own address when it is used as a structure owner.
    function execute(address to, uint256 value, bytes calldata data) external returns (bytes memory ret) {
        if (msg.sender != address(this)) revert UnknownProposal(bytes32(0));
        bool ok;
        (ok, ret) = to.call{value: value}(data);
        if (!ok) revert CallFailed(0, ret);
    }
}
