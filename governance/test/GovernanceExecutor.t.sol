// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {GovernanceExecutor} from "../src/GovernanceExecutor.sol";

contract MockDecider {
    bool public passed;
    function setPassed(bool p) external {
        passed = p;
    }
}

contract MockTarget {
    uint256 public n;
    function bump() external {
        n++;
    }
    function fail() external pure {
        revert("nope");
    }
}

contract GovernanceExecutorTest is Test {
    GovernanceExecutor exec;
    MockDecider decider;
    MockTarget target;

    function setUp() public {
        exec = new GovernanceExecutor();
        decider = new MockDecider();
        target = new MockTarget();
    }

    function _calls() internal view returns (GovernanceExecutor.Call[] memory cs) {
        cs = new GovernanceExecutor.Call[](1);
        cs[0] = GovernanceExecutor.Call(address(target), 0, abi.encodeCall(MockTarget.bump, ()));
    }

    function testProposeRecordExecuteAfterPass() public {
        bytes32 id = exec.propose(address(decider), _calls());
        // no verdict recorded yet: execute refuses
        vm.expectRevert(abi.encodeWithSelector(GovernanceExecutor.NotDecided.selector, id));
        exec.execute(id);
        // the decider fails
        decider.setPassed(false);
        exec.record(id);
        vm.expectRevert(abi.encodeWithSelector(GovernanceExecutor.NotPassed.selector, id));
        exec.execute(id);
        // a fresh proposal with a passing decider
        bytes32 id2 = exec.propose(address(decider), _calls());
        decider.setPassed(true);
        exec.record(id2);
        exec.execute(id2);
        assertEq(target.n(), 1);
        assertTrue(exec.executedOf(id2));
        // replay refused
        vm.expectRevert(abi.encodeWithSelector(GovernanceExecutor.AlreadyExecuted.selector, id2));
        exec.execute(id2);
    }

    function testRecordIsRereadableBeforeExecuteAndUnknownProposalRefused() public {
        bytes32 id = exec.propose(address(decider), _calls());
        // not yet passing: record says false, and a later record re-reads it
        exec.record(id);
        assertFalse(exec.passedOf(id));
        decider.setPassed(true);
        exec.record(id);
        assertTrue(exec.passedOf(id));
        exec.execute(id);
        // after execution the verdict is frozen
        vm.expectRevert(abi.encodeWithSelector(GovernanceExecutor.AlreadyExecuted.selector, id));
        exec.record(id);
        bytes32 mock = keccak256("nope");
        vm.expectRevert(abi.encodeWithSelector(GovernanceExecutor.UnknownProposal.selector, mock));
        exec.execute(mock);
    }

    function testBatchRevertsAtomically() public {
        GovernanceExecutor.Call[] memory cs = new GovernanceExecutor.Call[](2);
        cs[0] = GovernanceExecutor.Call(address(target), 0, abi.encodeCall(MockTarget.bump, ()));
        cs[1] = GovernanceExecutor.Call(address(target), 0, abi.encodeCall(MockTarget.fail, ()));
        bytes32 id = exec.propose(address(decider), cs);
        decider.setPassed(true);
        exec.record(id);
        vm.expectRevert();
        exec.execute(id);
        assertEq(target.n(), 0);
        assertFalse(exec.executedOf(id));
    }

    function testDeciderFailureRefused() public {
        // a decider with no passed(): record refuses
        bytes32 id = exec.propose(address(target), _calls());
        vm.expectRevert(abi.encodeWithSelector(GovernanceExecutor.DeciderFailed.selector, id));
        exec.record(id);
    }
}
