// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {GovernanceExecutor} from "../src/GovernanceExecutor.sol";
import {MultiBeacon} from "../src/MultiBeacon.sol";
import {FutarchyStructure} from "../src/structures/FutarchyStructure.sol";
import {NullStructure} from "../src/structures/NullStructure.sol";
import {Committee} from "../src/Committee.sol";

/// A stand-in for the two-market futarchy decision: `passed()` is what the
/// executor reads after the decision is made.
contract MockDecider {
    bool public passed;
    function setPassed(bool p) external {
        passed = p;
    }
}

contract Target {
    uint256 public n;
    function setN(uint256 v) external {
        n = v;
    }
    function fail() external pure {
        revert("nope");
    }
}

contract GovernanceExecutorTest is Test {
    GovernanceExecutor exec;
    MockDecider decider;
    Target target;
    MultiBeacon beacon;
    FutarchyStructure fut;

    function setUp() public {
        exec = new GovernanceExecutor();
        decider = new MockDecider();
        target = new Target();
        fut = new FutarchyStructure(address(exec));
        beacon = new MultiBeacon(fut);
    }

    function _calls() internal view returns (GovernanceExecutor.Call[] memory c) {
        c = new GovernanceExecutor.Call[](1);
        c[0] = GovernanceExecutor.Call({target: address(target), value: 0, data: abi.encodeCall(Target.setN, (7))});
    }

    function testProposeAndExecuteAfterPass() public {
        GovernanceExecutor.Call[] memory c = _calls();
        bytes32 id = exec.propose(address(decider), c);

        // not passed -> refused
        vm.expectRevert(abi.encodeWithSelector(GovernanceExecutor.NotPassed.selector, id));
        exec.execute(id);

        decider.setPassed(true);
        exec.execute(id);
        assertEq(target.n(), 7);
        assertTrue(exec.executedOf(id));

        // cannot execute twice
        vm.expectRevert(abi.encodeWithSelector(GovernanceExecutor.AlreadyExecuted.selector, id));
        exec.execute(id);
    }

    function testRefusesToExecuteWhenDecisionFails() public {
        GovernanceExecutor.Call[] memory c = _calls();
        bytes32 id = exec.propose(address(decider), c);
        decider.setPassed(false);
        vm.expectRevert(abi.encodeWithSelector(GovernanceExecutor.NotPassed.selector, id));
        exec.execute(id);
        assertEq(target.n(), 0);
    }

    function testUnknownProposalRefused() public {
        vm.expectRevert(abi.encodeWithSelector(GovernanceExecutor.UnknownProposal.selector, bytes32(uint256(1))));
        exec.execute(bytes32(uint256(1)));
    }

    function testBatchRevertsAtomically() public {
        GovernanceExecutor.Call[] memory c = new GovernanceExecutor.Call[](2);
        c[0] = GovernanceExecutor.Call({target: address(target), value: 0, data: abi.encodeCall(Target.setN, (9))});
        c[1] = GovernanceExecutor.Call({target: address(target), value: 0, data: abi.encodeCall(Target.fail, ())});
        bytes32 id = exec.propose(address(decider), c);
        decider.setPassed(true);
        vm.expectRevert();
        exec.execute(id);
        assertEq(target.n(), 0, "the whole batch reverted");
        assertFalse(exec.executedOf(id), "not marked executed");
    }

    /// The full flow: a passed proposal upgrades a beacon id through the
    /// FutarchyStructure whose owner is the executor.
    function testPassedProposalUpgradesABeaconId() public {
        bytes32 id = keccak256(bytes("test.A"));
        address c1 = address(new Target());
        address c2 = address(new Target());
        // registerCore gated by the default FutarchyStructure (owner = exec) —
        // the executor calls registerCore directly in this unit test (in
        // production that call is itself a passed proposal's batch).
        vm.prank(address(exec));
        // the executor's IGovernanceOwner.execute is self-only; use the direct path
        // by having the test stand in as the executor's address is not possible,
        // so we build a proposal whose call is the registerCore.
        GovernanceExecutor.Call[] memory c = new GovernanceExecutor.Call[](2);
        c[0] = GovernanceExecutor.Call({
            target: address(beacon),
            value: 0,
            data: abi.encodeCall(MultiBeacon.registerCore, (id, c1, bytes("")))
        });
        c[1] = GovernanceExecutor.Call({
            target: address(beacon),
            value: 0,
            data: abi.encodeCall(MultiBeacon.setImplementation, (id, c2, bytes("")))
        });
        bytes32 pid = exec.propose(address(decider), c);
        decider.setPassed(true);
        exec.execute(pid);
        assertEq(beacon.implementation(id), c2, "the passed proposal moved the id");
    }

    function testExecutorIsAnIGovernanceOwnerOnlyForItself() public {
        // direct owner-shaped call from an arbitrary caller is refused
        vm.expectRevert();
        exec.execute(address(target), 0, abi.encodeCall(Target.setN, (1)));
    }

    function testNullStructureAsDefaultFreezesRegistration() public {
        NullStructure nul = new NullStructure();
        MultiBeacon b2 = new MultiBeacon(nul);
        bytes32 id = keccak256(bytes("x"));
        vm.expectRevert(MultiBeacon.NotAuthorized.selector);
        b2.registerCore(id, address(target), "");
    }
}
