// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Initializable7201} from "../src/Initializable7201.sol";
import {MultiBeacon} from "../src/MultiBeacon.sol";
import {GovernedProxy} from "../src/GovernedProxy.sol";
import {OwnedStructure} from "../src/structures/OwnedStructure.sol";

/// A core using the helper: ERC-7201 namespaced storage + onlyInit.
contract DemoCore is Initializable7201 {
    string private constant NS = "mythdao.core.demo.v1";

    struct Layout {
        address authority;
        uint256 n;
    }

    function _l() private pure returns (Layout storage l) {
        bytes32 slot = erc7201Slot(NS);
        assembly { l.slot := slot }
    }

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() { _disableInitializers(); }

    function initialize(address authority) external onlyInit {
        _l().authority = authority;
    }

    function authority() external view returns (address) { return _l().authority; }
    function n() external view returns (uint256) { return _l().n; }
    function bump() external returns (uint256) { _l().n += 1; return _l().n; }
}

contract Initializable7201Test is Test {
    function testInitIsOneShotAndVersionedInNamespacedStorage() public {
        DemoCore c = new DemoCore();
        // the implementation is locked by the constructor
        vm.expectRevert("already initialized");
        c.initialize(address(1));

        MultiBeacon beacon = new MultiBeacon(new OwnedStructure(address(this)));
        bytes32 id = keccak256("demo");
        address core = address(new DemoCore());
        beacon.registerCore(id, core, "");

        GovernedProxy p = new GovernedProxy(address(beacon), id, abi.encodeCall(DemoCore.initialize, (address(0xBEEF))));
        DemoCore d = DemoCore(address(p));
        assertEq(d.authority(), address(0xBEEF));
        assertEq(d.initializerVersion(), 1);
        assertEq(d.bump(), 1);

        // a second initialize is refused
        vm.expectRevert("already initialized");
        d.initialize(address(1));
    }
}
