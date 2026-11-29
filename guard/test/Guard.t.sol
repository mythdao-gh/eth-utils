// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {CompartmentGuard} from "../src/CompartmentGuard.sol";

/// A healthy diverse module: executes, and passes its challenge.
contract HealthyModule {
    bool public executed;
    function execute(address to, bytes calldata data, uint256 value) external {
        executed = true;
        (bool ok,) = to.call{value: value}(data);
        require(ok, "inner failed");
    }
    function challenge(bytes calldata) external pure returns (bool) { return true; }  // healthy
}

/// A broken module: executes, but its challenge FAILS (the deviation).
contract BrokenModule {
    function execute(address to, bytes calldata data, uint256 value) external {
        (bool ok,) = to.call{value: value}(data); require(ok);
    }
    function challenge(bytes calldata) external pure returns (bool) { return false; }  // broken
}

contract GuardTest is Test {
    CompartmentGuard g;
    HealthyModule healthy;
    BrokenModule broken;
    address admin = address(this);
    bytes32 H = keccak256("healthy");
    bytes32 B = keccak256("broken");

    receive() external payable {}
    function setUp() public {
        g = new CompartmentGuard();
        healthy = new HealthyModule();
        broken = new BrokenModule();
        vm.deal(admin, 10 ether);
        g.registerModule{value: 1 ether}(H, address(healthy));
        g.registerModule{value: 1 ether}(B, address(broken));
        vm.deal(address(g), address(g).balance + 5 ether); // guarded asset on top of the sealed bounties
        vm.deal(address(healthy), 2 ether);
        vm.deal(address(broken), 2 ether);
    }

    function test_twoModulesExec() public {
        g.exec(H, address(0xBEEF), "", 0.1 ether);
        assertTrue(healthy.executed());
        assertFalse(g.execLocked());
    }

    function test_breakLocksExecAndPaysBounty() public {
        address breaker = address(0xB0B);
        vm.deal(breaker, 0);
        vm.prank(breaker);
        g.claimBreak(B, "evidence");
        assertTrue(g.execLocked());
        assertEq(breaker.balance, 1 ether);          // bounty unsealed
        ( , uint8 state, , address br) = g.modules(B);
        assertEq(state, 1); assertEq(br, breaker);
        // exec through the HEALTHY module is locked too (any break locks all)
        vm.expectRevert(CompartmentGuard.ExecLockedError.selector);
        g.exec(H, address(0xBEEF), "", 0.1 ether);
    }

    function test_breakOfHealthyModuleRejected() public {
        vm.expectRevert(CompartmentGuard.BreakNotVerified.selector);
        g.claimBreak(H, "nope");
        assertFalse(g.execLocked());
    }

    function test_repairFromLocked() public {
        g.claimBreak(B, "evidence");
        assertTrue(g.execLocked());
        HealthyModule repaired = new HealthyModule();
        g.repair(B, address(repaired));                 // repair from the locked state
        assertFalse(g.execLocked());                 // unlocked (nothing else broken)
        g.exec(B, address(0xBEEF), "", 0 ether);   // the repaired module executes (value funded by the module)
    }
}
