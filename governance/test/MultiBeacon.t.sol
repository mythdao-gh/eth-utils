// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {MultiBeacon} from "../src/MultiBeacon.sol";
import {GovernedProxy} from "../src/GovernedProxy.sol";
import {NullStructure} from "../src/structures/NullStructure.sol";
import {OwnedStructure} from "../src/structures/OwnedStructure.sol";
import {FutarchyStructure} from "../src/structures/FutarchyStructure.sol";
import {AuthorityStructure} from "../src/structures/AuthorityStructure.sol";
import {CommitteeStructure} from "../src/structures/CommitteeStructure.sol";
import {OwnedAuthority} from "../src/OwnedAuthority.sol";
import {BeaconRegistry} from "../src/BeaconRegistry.sol";

/// A tiny core to proxy: versioned counter, so an upgrade is observable.
contract CounterCore {
    bytes32 private constant SLOT = 0x1111111111111111111111111111111111111111111111111111111111111100;
    struct L {
        uint256 n;
        address admin;
    }

    function _l() private pure returns (L storage l) {
        assembly {
            l.slot := SLOT
        }
    }

    function initialize(address admin) external {
        _l().admin = admin;
    }

    function version() external pure virtual returns (uint256) {
        return 1;
    }

    function bump() external returns (uint256) {
        _l().n += 1;
        return _l().n;
    }

    function n() external view returns (uint256) {
        return _l().n;
    }

    function admin() external view returns (address) {
        return _l().admin;
    }
}

contract CounterCoreV2 is CounterCore {
    function version() external pure override returns (uint256) {
        return 2;
    }
}

contract MultiBeaconTest is Test {
    MultiBeacon beacon;
    FutarchyStructure fut;
    NullStructure nul;
    OwnedStructure owned;
    address executor = makeAddr("executor");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    bytes32 constant ID_A = keccak256(bytes("test.A"));
    bytes32 constant ID_B = keccak256(bytes("test.B"));

    function setUp() public {
        fut = new FutarchyStructure(executor);
        nul = new NullStructure();
        owned = new OwnedStructure(alice);
        beacon = new MultiBeacon(fut);
    }

    // ---- set (one beacon, several contracts) --------------------------------

    function testOneBeaconServesASetAndResolvesPerId() public {
        address a = address(new CounterCore());
        address b = address(new CounterCoreV2());
        vm.startPrank(executor);
        beacon.registerCore(ID_A, a, "");
        beacon.registerCore(ID_B, b, "");
        vm.stopPrank();

        assertEq(beacon.ids().length, 2);
        assertEq(beacon.implementation(ID_A), a);
        assertEq(beacon.implementation(ID_B), b);
        assertEq(beacon.implementation(bytes32(0)), address(0), "id 0 is unset");
        assertEq(beacon.implementation(), address(0), "no-arg is id 0 only");
        assertEq(address(beacon.structureOf(ID_A)), address(fut));
        assertEq(address(beacon.defaultStructure()), address(fut));
    }

    function testRegisterCoreIsOneTimeAndGatedByTheDefaultStructure() public {
        address a = address(new CounterCore());
        // not the executor => default structure refuses
        vm.expectRevert(MultiBeacon.NotAuthorized.selector);
        beacon.registerCore(ID_A, a, "");

        vm.prank(executor);
        beacon.registerCore(ID_A, a, "");

        // a second register reverts even for the executor (no overwrite path)
        address v2 = address(new CounterCoreV2());
        vm.prank(executor);
        vm.expectRevert(abi.encodeWithSelector(MultiBeacon.IdAlreadySet.selector, ID_A));
        beacon.registerCore(ID_A, v2, "");

        // the only update path is setImplementation
        vm.prank(executor);
        beacon.setImplementation(ID_A, v2, "");
        assertEq(beacon.implementation(ID_A), v2);
    }

    // ---- structure-gated upgrades -------------------------------------------

    function testSetImplementationIsStructureGated() public {
        address c1 = address(new CounterCore());
        vm.prank(executor);
        beacon.registerCore(ID_A, c1, "");

        address v2 = address(new CounterCoreV2());
        vm.prank(alice);
        vm.expectRevert(MultiBeacon.NotAuthorized.selector);
        beacon.setImplementation(ID_A, v2, "");

        vm.prank(executor);
        beacon.setImplementation(ID_A, v2, "");
        assertEq(beacon.implementation(ID_A), v2);
    }

    function testNullStructureNeverAuthorizesAndCanNeverBeLeft() public {
        address v2 = address(new CounterCoreV2());
        address c1 = address(new CounterCore());
        vm.prank(executor);
        beacon.registerCore(ID_A, c1, "");
        vm.prank(executor);
        beacon.setStructure(ID_A, nul, "");
        assertEq(address(beacon.structureOf(ID_A)), address(nul));

        // no upgrade through it, for anyone
        vm.prank(executor);
        vm.expectRevert(MultiBeacon.NotAuthorized.selector);
        beacon.setImplementation(ID_A, v2, "");

        // and the structure itself can never be replaced (current structureOf gates)
        vm.prank(executor);
        vm.expectRevert(MultiBeacon.NotAuthorized.selector);
        beacon.setStructure(ID_A, fut, "");
    }

    function testStructurePerIdOverridesTheDefault() public {
        address v2 = address(new CounterCoreV2());
        address c1 = address(new CounterCore());
        address c2 = address(new CounterCore());
        vm.startPrank(executor);
        beacon.registerCore(ID_A, c1, "");
        beacon.registerCore(ID_B, c2, "");
        vm.stopPrank();

        vm.prank(executor);
        beacon.setStructure(ID_A, owned, "");
        assertEq(address(beacon.structureOf(ID_A)), address(owned));
        assertEq(address(beacon.structureOf(ID_B)), address(fut));

        vm.prank(alice);
        beacon.setImplementation(ID_A, v2, "");
        vm.prank(alice);
        vm.expectRevert(MultiBeacon.NotAuthorized.selector);
        beacon.setImplementation(ID_B, v2, "");
    }

    function testOwnedStructureTransfersAndOnlyOwnerDecides() public {
        address v2 = address(new CounterCoreV2());
        address c1 = address(new CounterCore());
        vm.startPrank(executor);
        beacon.registerCore(ID_A, c1, "");
        beacon.setStructure(ID_A, owned, "");
        vm.stopPrank();

        vm.prank(alice);
        owned.transferOwnership(bob);
        vm.prank(alice);
        vm.expectRevert(MultiBeacon.NotAuthorized.selector);
        beacon.setImplementation(ID_A, v2, "");

        vm.prank(bob);
        beacon.setImplementation(ID_A, v2, "");
    }

    function testAuthorityStructureDelegatesToAnAuthority() public {
        OwnedAuthority auth = new OwnedAuthority();
        AuthorityStructure st = new AuthorityStructure(auth, address(beacon));
        vm.prank(executor);
        beacon.setDefaultStructure(st, "");

        // the authority is keyed by the subject (the beacon)
        vm.prank(address(beacon));
        auth.claim(abi.encode(alice));

        address v2 = address(new CounterCoreV2());
        address c1 = address(new CounterCore());
        vm.prank(alice);
        beacon.registerCore(ID_A, c1, "");
        vm.prank(alice);
        beacon.setImplementation(ID_A, v2, "");
    }

    function testCommitteeStructureAuthorizesOnlyTheCommittee() public {
        address committee = makeAddr("committee");
        CommitteeStructure st = new CommitteeStructure(committee);
        vm.prank(executor);
        beacon.setDefaultStructure(st, "");

        address v2 = address(new CounterCoreV2());
        address c1 = address(new CounterCore());
        vm.prank(committee);
        beacon.registerCore(ID_A, c1, "");

        vm.prank(alice);
        vm.expectRevert(MultiBeacon.NotAuthorized.selector);
        beacon.setImplementation(ID_A, v2, "");

        vm.prank(committee);
        beacon.setImplementation(ID_A, v2, "");
    }

    // ---- GovernedProxy ------------------------------------------------------

    function testGovernedProxyResolvesPerIdAndKeepsStateAcrossUpgrade() public {
        address core1 = address(new CounterCore());
        address core2 = address(new CounterCoreV2());
        vm.prank(executor);
        beacon.registerCore(ID_A, core1, "");

        GovernedProxy p = new GovernedProxy(address(beacon), ID_A, abi.encodeCall(CounterCore.initialize, (alice)));
        assertEq(p.beacon(), address(beacon));
        assertEq(p.id(), ID_A);
        assertEq(p.implementation(), core1);

        CounterCore c = CounterCore(address(p));
        assertEq(c.version(), 1);
        assertEq(c.admin(), alice, "initCall ran atomically");
        assertEq(c.bump(), 1);

        vm.prank(executor);
        beacon.setImplementation(ID_A, core2, "");
        assertEq(p.implementation(), core2);
        assertEq(c.version(), 2, "the upgrade is live through the same address");
        assertEq(c.n(), 1, "state survives the upgrade");
    }

    function testProxyWithNonZeroIdDoesNotUseTheNoArgImplementation() public {
        address a = address(new CounterCore());
        address z = address(new CounterCoreV2());
        vm.startPrank(executor);
        beacon.registerCore(bytes32(0), z, "");
        beacon.registerCore(ID_A, a, "");
        vm.stopPrank();

        assertEq(beacon.implementation(), z, "no-arg is id 0");
        assertEq(beacon.implementation(ID_A), a);

        GovernedProxy p = new GovernedProxy(address(beacon), ID_A, "");
        assertEq(p.implementation(), a);
        assertEq(CounterCore(address(p)).version(), 1);
    }

    function testGovernedProxyInitRevertsAtomically() public {
        address c1 = address(new CounterCore());
        vm.prank(executor);
        beacon.registerCore(ID_A, c1, "");
        vm.expectRevert();
        new GovernedProxy(address(beacon), ID_A, hex"deadbeef");
    }

    function testBeaconRegistryRecordsTheOnePlaceAContractLives() public {
        BeaconRegistry reg = new BeaconRegistry();
        bytes32 name = reg.idFor("test.A");
        reg.register(name, address(beacon), ID_A, address(0x1234));
        assertEq(reg.count(), 1);
        BeaconRegistry.Entry memory e = reg.get(name);
        assertEq(e.beacon, address(beacon));
        assertEq(e.id, ID_A);
        assertEq(e.proxy, address(0x1234));
    }
}
