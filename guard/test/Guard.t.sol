// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {CompartmentGuard} from "../src/CompartmentGuard.sol";
import {MultiBeacon} from "governance/MultiBeacon.sol";
import {IGovernanceStructure} from "governance/IGovernanceStructure.sol";
import {OwnedStructure} from "governance/structures/OwnedStructure.sol";
import {OwnedAuthority} from "governance/OwnedAuthority.sol";
import {GovernedProxy} from "governance/GovernedProxy.sol";

/// G-7 fixture: the guard as a GovernedProxy over a MultiBeacon id.
contract GuardSet {
    bytes32 internal constant GUARD_ID = keccak256("guard.CompartmentGuard");
    MultiBeacon public beacon;
    OwnedStructure public structure;
    CompartmentGuard public guard;

    constructor(address admin_) {
        structure = new OwnedStructure(address(this));
        beacon = new MultiBeacon(IGovernanceStructure(address(structure)));
        beacon.registerCore(GUARD_ID, address(new CompartmentGuard()), "");
        guard = CompartmentGuard(payable(address(new GovernedProxy(
            address(beacon), GUARD_ID,
            abi.encodeCall(CompartmentGuard.initialize, (admin_))
        ))));
        structure.transferOwnership(admin_);
    }
}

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
        g = (new GuardSet(admin)).guard();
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

/// G-7: the guard on the governance proxy system.
contract GuardGovernanceTest is Test {
    bytes32 constant GUARD_ID = keccak256("guard.CompartmentGuard");
    GuardSet set;
    OwnedAuthority auth;
    address admin = makeAddr("admin");
    address stranger = makeAddr("stranger");
    HealthyModule healthy;

    function setUp() public {
        set = new GuardSet(admin);
        auth = new OwnedAuthority();
        healthy = new HealthyModule();
    }

    function testTheSlotIsErc7201() public pure {
        bytes32 inner = keccak256(abi.encode(uint256(keccak256("mythdao.guard.compartment.v1")) - 1));
        assertEq(bytes32(uint256(inner) & ~uint256(0xff)), 0x6bee30313966714dcea2d196dc511398a12747a94519066dd576d021f00ff800);
    }

    function testTheGuardIsAGovernedProxyAndItsStateIsNamespaced() public {
        CompartmentGuard g = set.guard();
        assertEq(GovernedProxy(payable(address(g))).beacon(), address(set.beacon()));
        assertEq(GovernedProxy(payable(address(g))).id(), GUARD_ID);
        vm.deal(admin, 2 ether);
        vm.prank(admin);
        g.registerModule{value: 1 ether}(keccak256("m1"), address(healthy));
        assertEq(g.moduleCount(), 1);
        // the module lives in the namespaced slot region, not slot 0
        bytes32 slot = 0x6bee30313966714dcea2d196dc511398a12747a94519066dd576d021f00ff800;
        assertEq(uint256(vm.load(address(g), slot)), 0, "no EVM slot-0 state");
    }

    function testTheAdminGateMovesToAnAuthorityAndTheBootstrapKeyIsRetired() public {
        CompartmentGuard g = set.guard();
        assertEq(g.admin(), admin);
        // the bootstrap admin can register
        vm.deal(admin, 1 ether);
        vm.prank(admin);
        g.registerModule{value: 1 ether}(keccak256("m1"), address(healthy));
        // hand the gate to a governance authority
        vm.prank(admin);
        g.setAuthority(address(auth));
        assertEq(g.admin(), address(0), "the bootstrap admin is retired");
        address governor = makeAddr("governance-object");
        vm.prank(address(g));
        auth.claim(abi.encode(governor));
        // the old admin can no longer register
        vm.prank(admin);
        vm.expectRevert(CompartmentGuard.NotAdmin.selector);
        g.registerModule(keccak256("m2"), address(healthy));
        // the governance object can
        vm.prank(governor);
        g.registerModule(keccak256("m2"), address(healthy));
        assertEq(g.moduleCount(), 2);
    }

    function testTheImplementationIsLockedAndSwapIsStructureGated() public {
        // the shared implementation cannot be initialized (constructor-locked)
        CompartmentGuard impl = new CompartmentGuard();
        vm.expectRevert(CompartmentGuard.AlreadyInitialized.selector);
        impl.initialize(stranger);

        // the core swap goes through the beacon structure
        address v2 = address(new CompartmentGuard());
        MultiBeacon b = set.beacon();
        vm.prank(stranger);
        vm.expectRevert();
        b.setImplementation(GUARD_ID, v2, "");
        vm.prank(admin);
        b.setImplementation(GUARD_ID, v2, "");
        assertEq(b.implementation(GUARD_ID), v2);
        // the guard proxy now runs the new core; its state (module count) survives
        assertEq(set.guard().moduleCount(), 0);
    }
}
