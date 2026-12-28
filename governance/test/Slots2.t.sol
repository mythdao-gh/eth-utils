// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {GovernedProxy} from "../src/GovernedProxy.sol";
import {MultiBeacon} from "../src/MultiBeacon.sol";
import {FutarchyStructure} from "../src/structures/FutarchyStructure.sol";
import {OwnedAuthority} from "../src/OwnedAuthority.sol";

contract Counterish {
    uint256 public n;
    function bump() external returns (uint256) { n += 1; return n; }
}

contract SilentNoopTest is Test {
    MultiBeacon beacon;
    address exec = makeAddr("exec");

    function setUp() public {
        beacon = new MultiBeacon(new FutarchyStructure(exec));
    }

    function testProxyOnUnknownIdRevertsAtConstruction() public {
        bytes32 unknown = keccak256("nope");
        vm.expectRevert(abi.encodeWithSelector(GovernedProxy.UnknownId.selector, unknown));
        new GovernedProxy(address(beacon), unknown, hex"");
    }

    function testFallbackRevertsAfterIdIsUnregistered() public {
        bytes32 id = keccak256("test.A");
        address core = address(new Counterish());
        vm.prank(exec);
        beacon.registerCore(id, core, "");
        GovernedProxy p = new GovernedProxy(address(beacon), id, "");
        assertEq(Counterish(address(p)).bump(), 1);

        // a proxy whose beacon/id resolves to 0 must revert, never silently succeed
        bytes32 other = keccak256("test.Other");
        GovernedProxy q = new GovernedProxy(address(beacon), id, "");
        vm.store(address(q), 0x273ad80275d806d2a17c7641999a8951a95d241e7e54799abc66fbb30e240cae, other);
        vm.expectRevert(abi.encodeWithSelector(GovernedProxy.UnknownId.selector, other));
        Counterish(address(q)).bump();
    }

    function testOwnedAuthorityUnclaimedAuthorizesNobody() public {
        OwnedAuthority a = new OwnedAuthority();
        assertFalse(a.isAuthorized(address(0xBEEF), address(0x1), bytes4(0), ""));
    }
}
