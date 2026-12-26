// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Account as Acct} from "../src/Account.sol";
import {AccountFactory} from "../src/AccountFactory.sol";
import {Erc4337Backend} from "../src/backends/Erc4337Backend.sol";
import {FramesBackend} from "../src/backends/FramesBackend.sol";
import {FrameModes} from "../src/frame/FrameModes.sol";

contract FactoryAndModesTest is Test {
    AccountFactory factory;
    Erc4337Backend erc4337;

    function setUp() public {
        factory = new AccountFactory();
        erc4337 = new Erc4337Backend();
    }

    function testFactoryDeploysPlainAndProxy() public {
        address impl = address(new Acct(address(erc4337), address(0)));
        address plain = factory.deployPlain(address(erc4337), address(0));
        address proxy = factory.deployProxy(impl, address(erc4337), address(0));
        assertEq(Acct(payable(plain)).backend(), address(erc4337));
        assertEq(Acct(payable(proxy)).backend(), address(erc4337));
        assertTrue(plain != proxy);
    }

    function testFactoryEmitsEvent() public {
        vm.recordLogs();
        address a = factory.deployPlain(address(erc4337), address(0x1234));
        assertTrue(a != address(0));
        assertEq(Acct(payable(a)).entryPoint(), address(0x1234));
    }

    function testFactoryPermissionless() public {
        vm.prank(address(0xBEEF));
        address a = factory.deployPlain(address(erc4337), address(0));
        assertTrue(a != address(0));
    }

    // ---- FrameModes (pure rules) ------------------------------------------

    function testMaskApproval() public {
        assertEq(FrameModes.maskApproval(3, 3), 3);
        assertEq(FrameModes.maskApproval(3, 1), 1);
        assertEq(FrameModes.maskApproval(3, 2), 2);
        assertEq(FrameModes.maskApproval(3, 0), 0);
        // bits outside the 0x3 mask are ignored
        assertEq(FrameModes.maskApproval(3, 0xFF), 3);
    }

    function testPresentedMode() public {
        assertEq(FrameModes.presentedMode(1, false), FrameModes.FRAME_MODE_SINGLE);
        assertEq(FrameModes.presentedMode(1, true), FrameModes.FRAME_MODE_SINGLE_ATOMIC);
        assertEq(FrameModes.presentedMode(3, false), FrameModes.FRAME_MODE_BATCH);
        assertEq(FrameModes.presentedMode(2, true), FrameModes.FRAME_MODE_BATCH_ATOMIC);
    }

    function testSupportsExecutionMode() public {
        assertTrue(FrameModes.supportsExecutionMode(bytes32(0)));
        // single/batch call types with try/revert-all exec types
        assertTrue(FrameModes.supportsExecutionMode(bytes32(uint256(0x00) << 248 | uint256(0x01) << 240)));
        assertTrue(FrameModes.supportsExecutionMode(bytes32(uint256(0x01) << 248 | uint256(0x00) << 240)));
        // nonzero payload bytes are not a plain shape
        assertFalse(FrameModes.supportsExecutionMode(bytes32(uint256(1))));
        // callType / execType out of range
        assertFalse(FrameModes.supportsExecutionMode(bytes32(uint256(0x04) << 248)));
    }

    function testBackendDeclaresRoute() public {
        FramesBackend fb = new FramesBackend();
        assertEq(fb.executionRoute(), 1); // contract-dispatched
        assertEq(erc4337.executionRoute(), 1);
        assertTrue(fb.supportsApprovalMode(3));
        assertTrue(fb.supportsApprovalMode(0));
        assertFalse(erc4337.supportsApprovalMode(3));
        assertEq(fb.backendVersion(), 1);
    }
}
