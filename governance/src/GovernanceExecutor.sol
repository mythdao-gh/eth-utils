// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IGovernanceOwner} from "./IGovernanceOwner.sol";

/// @title GovernanceExecutor — the futarchy's outflow: a passed decision's batch
/// @notice A proposal names one or more futarchy decisions (`deciders`) and a
///         call batch. Anyone may register a proposal (`propose`); anyone may
///         record a decision's verdict (`record`) once the decision is made;
///         `execute(proposalId)` is permissionless and runs the batch atomically
///         (revert-all), once, when the verdict is pass.
///
///         Two decision shapes: a single decision (`record(id, pass)`) or a
///         decision that has already frozen its own verdict (`passed()` on the
///         decider — a `FutarchyDecision`).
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
        bool decided; // verdict recorded (or the decider is a frozen oracle)
        bool passed;
        bool executed;
    }

    bytes32 private constant SLOT = 0x456be55d1bbb3f153a6aefdee8d616020112cd98f1c51e6ab17d83042eaa4700;

    struct Layout {
        mapping(bytes32 => Proposal) proposals;
        bytes32[] ids;
        uint256 lock; // reentrancy guard
    }

    event ProposalCreated(bytes32 indexed id, address indexed decider, address indexed proposer, uint256 callCount);
    event Decided(bytes32 indexed id, address indexed decider, bool passed);
    event Executed(bytes32 indexed id, address caller);

    error UnknownProposal(bytes32 id);
    error NotDecided(bytes32 id);
    error NotPassed(bytes32 id);
    error AlreadyExecuted(bytes32 id);
    error EmptyBatch();
    error CallFailed(uint256 index, bytes reason);
    error DeciderFailed(bytes32 id);
    error PayloadMismatch(bytes32 id, bytes32 expected, bytes32 actual);
    error Reentered();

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

    /// @notice Record the verdict of the proposal's decider. Permissionless; the
    ///         decider is the authority (read by `staticcall`, never writes
    ///         anything). Re-recording before execution is allowed because a
    ///         decider that is not yet decided answers `passed() == false` and
    ///         must be re-read once it is; an executed proposal can no longer
    ///         be re-recorded.
    function record(bytes32 id) external {
        Layout storage l = _l();
        Proposal storage p = l.proposals[id];
        if (p.decider == address(0)) revert UnknownProposal(id);
        if (p.executed) revert AlreadyExecuted(id);
        (bool ok, bytes memory ret) = p.decider.staticcall(abi.encodeWithSignature("passed()"));
        if (!ok || ret.length < 32) revert DeciderFailed(id);
        bool verdict = abi.decode(ret, (bool));
        // the vote binds the payload: if the decider publishes a payloadHash,
        // the batch it authorizes must be this batch
        (bool okp, bytes memory retp) = p.decider.staticcall(abi.encodeWithSignature("payloadHash()"));
        if (okp && retp.length >= 32) {
            bytes32 expected = abi.decode(retp, (bytes32));
            if (expected != bytes32(0)) {
                bytes32 actual = _callsHash(p.calls);
                if (expected != actual) revert PayloadMismatch(id, expected, actual);
            }
        }
        p.decided = true;
        p.passed = verdict;
        emit Decided(id, p.decider, verdict);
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

    function decidedOf(bytes32 id) external view returns (bool) {
        return _l().proposals[id].decided;
    }

    function passedOf(bytes32 id) external view returns (bool) {
        return _l().proposals[id].passed;
    }

    /// @notice Run the proposal's batch after the decider says pass. Permissionless.
    /// @param id the proposal
    function execute(bytes32 id) external returns (bytes[] memory results) {
        Layout storage l = _l();
        Proposal storage p = l.proposals[id];
        if (p.decider == address(0)) revert UnknownProposal(id);
        if (p.executed) revert AlreadyExecuted(id);
        if (!p.decided) revert NotDecided(id);
        if (!p.passed) revert NotPassed(id);

        if (l.lock != 0) revert Reentered();
        l.lock = 1;
        p.executed = true;
        uint256 n = p.calls.length;
        results = new bytes[](n);
        for (uint256 i = 0; i < n; i++) {
            Call storage c = p.calls[i];
            (bool ok2, bytes memory ret2) = c.target.call{value: c.value}(c.data);
            if (!ok2) revert CallFailed(i, ret2);
            results[i] = ret2;
        }
        l.lock = 0;
        emit Executed(id, msg.sender);
    }

    /// @notice keccak256(abi.encode(Call[])) — the payload hash a decision binds.
    function callsHashOf(bytes32 id) external view returns (bytes32) {
        return _callsHash(_l().proposals[id].calls);
    }

    function _callsHash(Call[] storage calls) internal view returns (bytes32) {
        return keccak256(abi.encode(calls));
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
