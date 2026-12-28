// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {GovernedProxy} from "../src/GovernedProxy.sol";
import {MultiBeacon} from "../src/MultiBeacon.sol";
import {OwnedStructure} from "../src/structures/OwnedStructure.sol";

contract Counterish {
    uint256 public n;
}

/// The two proxy slots are pinned by preimage so a third-party reader (a dApp,
/// a proof, a cache) computes the same values from the spec.
contract SlotsTest is Test {
    function testIdSlotIsKeccakOfTheDocumentedPreimageMinusOne() public pure {
        bytes32 expected = bytes32(uint256(keccak256("mythdao.governance.proxy.id")) - 1);
        assertEq(expected, 0x273ad80275d806d2a17c7641999a8951a95d241e7e54799abc66fbb30e240cae);
    }

    function testBeaconSlotIsTheErc1967BeaconSlot() public pure {
        bytes32 expected = bytes32(uint256(keccak256("eip1967.proxy.beacon")) - 1);
        assertEq(expected, 0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50);
    }

    /// The proxy's `id()` read must come from the documented slot: write the
    /// value there and check `id()` returns it (catches a literal drift in
    /// GovernedProxy).
    function testGovernedProxyReadsTheDocumentedSlots() public {
        bytes32 idSlot = bytes32(uint256(keccak256("mythdao.governance.proxy.id")) - 1);
        address beacon = address(0xBEAC0);
        bytes32 id = keccak256("test.A");
        address p = address(0x1234);
        // etch a real GovernedProxy (constructed against a beacon that has an id)
        MultiBeacon mb = new MultiBeacon(new OwnedStructure(address(this)));
        vm.prank(address(this));
        mb.registerCore(bytes32(0), address(new Counterish()), "");
        vm.etch(p, address(new GovernedProxy(address(mb), bytes32(0), "")).code);
        vm.store(p, idSlot, id);
        vm.store(p, bytes32(uint256(keccak256("eip1967.proxy.beacon")) - 1), bytes32(uint256(uint160(beacon))));
        assertEq(GovernedProxy(payable(p)).id(), id, "id() reads the documented slot");
    }
}
