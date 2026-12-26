// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Vm} from "forge-std/Vm.sol";

import {Account as Acct} from "../src/Account.sol";
import {AccountProxy} from "../src/AccountProxy.sol";
import {AccountStorage} from "../src/AccountStorage.sol";
import {Erc4337Backend} from "../src/backends/Erc4337Backend.sol";
import {FramesBackend} from "../src/backends/FramesBackend.sol";
import {ModuleManager} from "../src/components/ModuleManager.sol";
import {ExecutionLib} from "../src/components/ExecutionLib.sol";
import {DelegationManager} from "../src/delegation/DelegationManager.sol";
import {EcdsaValidator} from "../src/validators/EcdsaValidator.sol";
import {MockFrameOps} from "../src/frame/IFrameOps.sol";
import {FrameParam} from "../src/frame/IFrameOps.sol";

/// a trivial executor module (type 2) for the delegation path
contract TestExecutor {
    function isModuleType(uint256 t) external pure returns (bool) {
        return t == 2;
    }
    function onInstall(bytes calldata) external {}
    function onUninstall(bytes calldata) external {}
}

/// a trivial validator that always approves a fixed mode, for frames tests
contract FixedValidator {
    uint8 public immutable mode;
    constructor(uint8 m) { mode = m; }
    function isModuleType(uint256 t) external pure returns (bool) { return t == 11; }
    function onInstall(bytes calldata) external {}
    function onUninstall(bytes calldata) external {}
    function validateFrame(bytes calldata) external view returns (uint8) { return mode; }
}

contract AccountTest is Test {
    Acct account;
    Erc4337Backend erc4337;
    FramesBackend frames;
    MockFrameOps ops;
    EcdsaValidator ecdsa;
    uint256 signerKey = 0xA11CE;
    address signer;

    function setUp() public {
        signer = vm.addr(signerKey);
        erc4337 = new Erc4337Backend();
        frames = new FramesBackend();
        ops = new MockFrameOps();
        ecdsa = new EcdsaValidator(signer);

        // plain form, 4337 backend
        account = new Acct(address(erc4337), address(0));
        vm.prank(address(account));
        account.setOps(address(ops));
    }

    // ---- helpers -----------------------------------------------------------

    /// Execute a call *as the account* by routing through a validated execute.
    /// In this harness we use a small trick: a module-free helper that prank-s
    /// the account. Tests that need the real path use the 4337 execute below.
    function asAccount() internal { vm.prank(address(account)); }

    function installValidator() internal {
        asAccount();
        account.installModule(1, address(ecdsa), "");
        asAccount();
        account.installModule(11, address(ecdsa), "");
    }

    function _userOp(address validator, bytes memory sigData) internal pure returns (bytes memory) {
        return abi.encode(validator, sigData);
    }

    /// @dev run a call while recording MockFrameOps.Approved events; returns the
    ///      count and the last scope (events are emitted by the account, since
    ///      the mock is delegatecalled and the account is the active context).
    function _approvedScopes() internal returns (uint256[] memory scopes) {
        Vm.Log[] memory logs = vm.getRecordedLogs();
        uint256 n;
        for (uint256 i = 0; i < logs.length; i++) {
            if (logs[i].topics[0] == keccak256("Approved(uint256,uint256,uint256)")) n++;
        }
        scopes = new uint256[](n);
        uint256 k;
        for (uint256 i = 0; i < logs.length; i++) {
            if (logs[i].topics[0] == keccak256("Approved(uint256,uint256,uint256)")) {
                (uint256 off, uint256 len, uint256 scope) = abi.decode(logs[i].data, (uint256, uint256, uint256));
                off; len;
                scopes[k++] = scope;
            }
        }
    }

    // ---- A-1: thin shell + backend slot ------------------------------------

    function testSetBackendOnlyByAccount() public {
        address prev = account.backend();
        vm.expectRevert(Acct.OnlySelf.selector);
        account.setBackend(address(frames));
        // through the account (an executed, validated path) it works and emits
        vm.prank(address(account));
        account.setBackend(address(frames));
        assertEq(account.backend(), address(frames));
        assertTrue(account.backend() != prev);
    }

    function testSetBackendZeroRefused() public {
        vm.prank(address(account));
        vm.expectRevert(Acct.NoBackend.selector);
        account.setBackend(address(0));
    }

    function testProxyFormInitializesOnce() public {
        address impl = address(new Acct(address(erc4337), address(0)));
        bytes memory init = abi.encodeCall(Acct.initialize, (address(erc4337), address(0)));
        AccountProxy proxy = new AccountProxy(impl, init);
        Acct a = Acct(payable(address(proxy)));
        assertEq(a.backend(), address(erc4337));
        assertTrue(a.initialized());
        vm.expectRevert(Acct.AlreadyInitialized.selector);
        a.initialize(address(frames), address(0));
    }

    function testPlainFormCannotReinitialize() public {
        vm.expectRevert(Acct.AlreadyInitialized.selector);
        account.initialize(address(frames), address(0));
    }

    // ---- A-2: ERC-4337 backend ---------------------------------------------

    function test4337ValidatesThroughInstalledValidator() public {
        installValidator();
        bytes32 opHash = keccak256("userop");
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerKey, opHash);
        bytes memory sig = abi.encodePacked(r, s, v);
        bytes memory op = _userOp(address(ecdsa), abi.encode(opHash, sig));
        uint256 vd = account.validateUserOp(op, opHash, 0);
        assertEq(vd, 0);
    }

    function test4337RejectsWrongSignature() public {
        installValidator();
        bytes32 opHash = keccak256("userop");
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(0xBEEF, opHash);
        bytes memory op = _userOp(address(ecdsa), abi.encode(opHash, abi.encodePacked(r, s, v)));
        uint256 vd = account.validateUserOp(op, opHash, 0);
        assertEq(vd, 1);
    }

    function test4337RejectsUninstalledValidator() public {
        bytes32 opHash = keccak256("userop");
        bytes memory op = _userOp(address(ecdsa), abi.encode(opHash, ""));
        vm.expectRevert();
        account.validateUserOp(op, opHash, 0);
    }

    function testExecuteOnlyAccountOrEntryPoint() public {
        // a random caller cannot execute
        vm.expectRevert(Erc4337Backend.OnlyAccount.selector);
        account.execute(bytes32(0), abi.encode(address(account), uint256(0), ""));

        // the account itself can (it is its own authorized caller); a self-call
        // with empty data lands on the account's receive()
        vm.prank(address(account));
        account.execute(bytes32(0), abi.encode(address(account), uint256(0), ""));
    }

    function testExecuteBatchTryAndRevertAll() public {
        // batch mode: callType 0x01, execType 0x01 (try)
        bytes32 modeTry = bytes32(uint256(0x01) << 248 | uint256(0x01) << 240);
        address[] memory targets = new address[](2);
        targets[0] = address(this);
        targets[1] = address(this);
        uint256[] memory values = new uint256[](2);
        bytes[] memory datas = new bytes[](2);
        datas[0] = "";
        datas[1] = "";
        vm.prank(address(account));
        account.execute(modeTry, abi.encode(targets, values, datas));

        // batch mode: revert-all (execType 0) with a failing call
        bytes32 modeAll = bytes32(uint256(0x01) << 248 | uint256(0x00) << 240);
        datas[0] = abi.encodeWithSignature("fail()");
        vm.prank(address(account));
        vm.expectRevert();
        account.execute(modeAll, abi.encode(targets, values, datas));
    }

    function testExecuteFromExecutorOnlyInstalled() public {
        vm.expectRevert(Erc4337Backend.UnauthorizedExecutor.selector);
        account.executeFromExecutor(bytes32(0), abi.encode(address(this), uint256(0), ""));
    }

    // ---- A-3: module manager ---------------------------------------------

    function testModuleInstallUninstallLifecycle() public {
        TestExecutor ex = new TestExecutor();
        assertFalse(account.isModuleInstalled(2, address(ex), ""));
        asAccount();
        account.installModule(2, address(ex), "");
        assertTrue(account.isModuleInstalled(2, address(ex), ""));
        asAccount();
        account.uninstallModule(2, address(ex), "");
        assertFalse(account.isModuleInstalled(2, address(ex), ""));
    }

    function testModuleRejectsWrongType() public {
        TestExecutor ex = new TestExecutor(); // declares only type 2
        asAccount();
        vm.expectRevert();
        account.installModule(1, address(ex), "");
    }

    function testModuleCannotBeInstalledTwice() public {
        TestExecutor ex = new TestExecutor();
        asAccount();
        account.installModule(2, address(ex), "");
        asAccount();
        vm.expectRevert();
        account.installModule(2, address(ex), "");
    }

    function testInstallOnlyAccountOrEntryPoint() public {
        TestExecutor ex = new TestExecutor();
        vm.expectRevert(Acct.Unauthorized.selector);
        account.installModule(2, address(ex), "");
    }

    function testSupportsModuleTypes() public {
        assertTrue(account.supportsModule(1));
        assertTrue(account.supportsModule(2));
        assertTrue(account.supportsModule(4));
        assertTrue(account.supportsModule(6));
        assertTrue(account.supportsModule(11));
        assertFalse(account.supportsModule(99));
    }

    // ---- A-4: ERC-7710 delegation component ------------------------------

    function testDelegationGrantRedeemAndRevoke() public {
        DelegationManager manager = new DelegationManager();
        TestExecutor executor = new TestExecutor();
        address session = address(0x5E55);
        address recipient = address(0x4EC1);

        // the manager must be an installed type-2 executor of the account
        asAccount();
        account.installModule(2, address(executor), "");
        // (the manager address is what calls redeemFromManager; use the manager
        // directly as the installed executor by installing it instead)
        asAccount();
        account.uninstallModule(2, address(executor), "");
        asAccount();
        account.installModule(2, address(manager), "");

        // fund the account and grant a capped transfer
        vm.deal(address(account), 10 ether);
        asAccount();
        bytes32 id = account.grantNativeTransfer(session, recipient, 1 ether, uint48(block.timestamp + 1 hours));

        // the session redeems via the manager: context = abi.encode(account, grantId)
        bytes[] memory contexts = new bytes[](1);
        contexts[0] = abi.encode(address(account), id);
        bytes32[] memory modes = new bytes32[](1);
        modes[0] = bytes32(0);
        // execution: 20-byte recipient || 32-byte value (52 bytes, as in sphinc)
        bytes[] memory executions = new bytes[](1);
        executions[0] = abi.encodePacked(recipient, uint256(0.5 ether));

        vm.prank(session);
        manager.redeemDelegations(contexts, modes, executions);
        assertEq(recipient.balance, 0.5 ether);

        // over-cap refused
        executions[0] = abi.encodePacked(recipient, uint256(2 ether));
        vm.prank(session);
        vm.expectRevert();
        manager.redeemDelegations(contexts, modes, executions);

        // revoke → refused
        asAccount();
        account.revokeNativeTransfer(id);
        executions[0] = abi.encodePacked(recipient, uint256(0.1 ether));
        vm.prank(session);
        vm.expectRevert();
        manager.redeemDelegations(contexts, modes, executions);
    }

    // ---- A-5: frames backend on the mock ops ------------------------------

    function testFramesBackendApprovePath() public {
        installValidator();
        // switch backend to frames (account-authorized)
        vm.prank(address(account));
        account.setBackend(address(frames));

        FixedValidator fv = new FixedValidator(3);
        asAccount();
        account.installModule(11, address(fv), "");

        // configure a VERIFY frame at index 0 with allowed scope 3, and a SENDER
        // frame at 1 targeting the account (contract route)
        ops.setTxparam(FrameParam.TX_CURRENT_FRAME_INDEX, 0);
        ops.setTxparam(FrameParam.TX_FRAME_COUNT, 2);
        ops.setVerifyFrame(0, address(account), 3);
        ops.setSenderFrame(1, address(account), 0, 0);

        vm.recordLogs();
        uint8 mode = account.verify(abi.encode(address(fv), bytes("")));
        uint256[] memory scopes = _approvedScopes();
        assertEq(mode, 3);
        assertEq(scopes.length, 1);
        assertEq(scopes[0], 3);
    }

    function testFramesMaskClearsUnsupportedBits() public {
        installValidator();
        vm.prank(address(account));
        account.setBackend(address(frames));
        FixedValidator fv = new FixedValidator(3);
        asAccount();
        account.installModule(11, address(fv), "");

        // allowed scope says payment only (0x1); the validator proposes 0x3
        vm.recordLogs();
        ops.setTxparam(FrameParam.TX_CURRENT_FRAME_INDEX, 0);
        ops.setTxparam(FrameParam.TX_FRAME_COUNT, 1);
        ops.setVerifyFrame(0, address(account), 1);

        uint8 mode = account.verify(abi.encode(address(fv), bytes("")));
        assertEq(mode, 1);
        uint256[] memory scopes = _approvedScopes();
        assertEq(scopes.length, 1);
        assertEq(scopes[0], 1);
    }

    function testFramesRefusesWhenValidatorReturnsNone() public {
        installValidator();
        vm.prank(address(account));
        account.setBackend(address(frames));
        FixedValidator none = new FixedValidator(0);
        asAccount();
        account.installModule(11, address(none), "");

        ops.setTxparam(FrameParam.TX_CURRENT_FRAME_INDEX, 0);
        ops.setTxparam(FrameParam.TX_FRAME_COUNT, 1);
        ops.setVerifyFrame(0, address(account), 3);

        vm.expectRevert(FramesBackend.ValidationFailed.selector);
        account.verify(abi.encode(address(none), bytes("")));
    }

    function testFramesContractRouteCrossTargetClearsExecution() public {
        installValidator();
        vm.prank(address(account));
        account.setBackend(address(frames));
        FixedValidator fv = new FixedValidator(3);
        asAccount();
        account.installModule(11, address(fv), "");

        ops.setTxparam(FrameParam.TX_CURRENT_FRAME_INDEX, 0);
        ops.setTxparam(FrameParam.TX_FRAME_COUNT, 2);
        ops.setVerifyFrame(0, address(account), 3);
        // SENDER frame resolves to someone else → contract route must clear execution
        ops.setSenderFrame(1, address(0xBAD), 0, 0);

        uint8 mode = account.verify(abi.encode(address(fv), bytes("")));
        assertEq(mode, 1); // payment only
    }

    function testFramesNotVerifyFrameReverts() public {
        installValidator();
        vm.prank(address(account));
        account.setBackend(address(frames));
        FixedValidator fv = new FixedValidator(3);
        asAccount();
        account.installModule(11, address(fv), "");

        ops.setTxparam(FrameParam.TX_CURRENT_FRAME_INDEX, 0);
        ops.setFrameparam(0, FrameParam.FRAME_MODE, FrameParam.MODE_SENDER);
        vm.expectRevert();
        account.verify(abi.encode(address(fv), bytes("")));
    }

    // ---- A-7: backend switch preserves everything --------------------------

    function testSwitchBackendPreservesState() public {
        installValidator();
        TestExecutor ex = new TestExecutor();
        asAccount();
        account.installModule(2, address(ex), "");

        // switch to frames, then back to 4337
        vm.prank(address(account));
        account.setBackend(address(frames));
        assertEq(account.backend(), address(frames));
        // modules survive
        assertTrue(account.isModuleInstalled(2, address(ex), ""));
        assertTrue(account.isModuleInstalled(1, address(ecdsa), ""));

        vm.prank(address(account));
        account.setBackend(address(erc4337));
        assertEq(account.backend(), address(erc4337));
        // and the 4337 path still validates with the same validator
        bytes32 opHash = keccak256("after-switch");
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerKey, opHash);
        bytes memory op = _userOp(address(ecdsa), abi.encode(opHash, abi.encodePacked(r, s, v)));
        assertEq(account.validateUserOp(op, opHash, 0), 0);
    }

    function testBackendEquivalenceSameApproval() public {
        installValidator();
        bytes32 opHash = keccak256("eq");
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerKey, opHash);
        bytes memory sig = abi.encodePacked(r, s, v);

        // 4337: good signature → 0 (valid)
        bytes memory op = _userOp(address(ecdsa), abi.encode(opHash, sig));
        assertEq(account.validateUserOp(op, opHash, 0), 0);

        // frames: no validator installed for type 11 via Ecdsa path — the account
        // verifies the same signature and returns an approval mode
        vm.prank(address(account));
        account.setBackend(address(frames));
        // the ecdsa validator is installed as type 11 too (installValidator does both)
        ops.setTxparam(FrameParam.TX_CURRENT_FRAME_INDEX, 0);
        ops.setTxparam(FrameParam.TX_FRAME_COUNT, 1);
        ops.setVerifyFrame(0, address(account), 3);
        uint8 mode = account.verify(abi.encode(address(ecdsa), abi.encode(opHash, sig)));
        assertEq(mode, 3);

        // and a bad signature grants nothing
        (v, r, s) = vm.sign(0xBEEF, opHash);
        vm.expectRevert(FramesBackend.ValidationFailed.selector);
        account.verify(abi.encode(address(ecdsa), abi.encode(opHash, abi.encodePacked(r, s, v))));
    }
}
