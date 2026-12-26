// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccountStorage} from "../AccountStorage.sol";
import {IValidationBackend} from "../IAccount.sol";
import {IFrameOps, FrameParam} from "../frame/IFrameOps.sol";
import {FrameModes} from "../frame/FrameModes.sol";
import {ModuleManager} from "../components/ModuleManager.sol";
import {ExecutionLib} from "../components/ExecutionLib.sol";
import {IFrameValidator} from "../interfaces/IERC7579.sol";

/// @title FramesBackend — the EIP-8141 / ERC-8286 validation backend
/// @notice A delegatecall target for the account shell. Runs *as the account*
///         (ADDRESS and storage are the account's) — which is exactly what
///         EIP-8141's APPROVE requires (`ADDRESS == resolved_target`), and why
///         the backend can be swapped by one storage write.
///
/// @dev The flow (from the plan, SPEC-account.md):
///   1. read the executing frame index and allowed scope (TXPARAM/FRAMEPARAM)
///   2. STATICCALL the selected type-11 validator → approvalMode
///   3. mask with allowed scope
///   4. clear the execution bit if the SENDER frames present an unsupported
///      mode or (contract route) resolve to another address
///   5. if NONE → revert (the frame reverts, invalidating the tx); else
///      DELEGATECALL the opcode seam to emit APPROVE once.
///
///   Every opcode goes through `IFrameOps` (an address on the backend):
///   the intrinsic implementation on an 8141 fork is Yul bytecode, tests use
///   MockFrameOps — the logic here is identical either way.
contract FramesBackend is IValidationBackend {
    /// @dev ERC-8286: approval modes this backend can grant.
    function supportsApprovalMode(uint8 approvalMode) external pure returns (bool) {
        // the account can grant any of the four modes; the validator decides
        return approvalMode <= FrameParam.APPROVE_SCOPE_MASK;
    }

    function executionRoute() external pure returns (uint8) {
        // contract-dispatched: every SENDER frame targets the account and runs
        // through execute(); the VERIFY frame enforces that (step 4).
        return FrameModes.ROUTE_CONTRACT;
    }

    function backendVersion() external pure returns (uint256) {
        return 1;
    }

    /// @notice ERC-8286 `verify(data)`: the selector a VERIFY frame calls.
    /// @param data `abi.encode(address validator, bytes validatorData)`
    /// @return approvalMode the mode actually approved (0 is impossible — the
    ///         frame reverts when the result is NONE)
    function verify(bytes calldata data) external returns (uint8 approvalMode) {
        IFrameOps ops = IFrameOps(AccountStorage.ops());
        address self = address(this);

        // 1. The executing frame must be a VERIFY frame on this account.
        uint256 frameIndex = ops.txparam(FrameParam.TX_CURRENT_FRAME_INDEX);
        uint256 mode = ops.frameparam(frameIndex, FrameParam.FRAME_MODE);
        if (mode != FrameParam.MODE_VERIFY) revert NotVerifyFrame(mode);
        if (address(uint160(ops.frameparam(frameIndex, FrameParam.FRAME_RESOLVED_TARGET))) != self) {
            revert NotAccountFrame();
        }
        uint256 allowedScope = ops.frameparam(frameIndex, FrameParam.FRAME_ALLOWED_SCOPE);

        // 2. Select an installed type-11 (frame) validator and ask it.
        (address validator, bytes memory validatorData) = abi.decode(data, (address, bytes));
        if (!ModuleManager.isInstalled(11, validator)) revert InvalidValidator(validator);
        uint8 proposed = IFrameValidator(validator).validateFrame(validatorData);

        // 3. Mask with the frame's allowed scope.
        approvalMode = FrameModes.maskApproval(proposed, allowedScope);

        // 4. SENDER-frame policy: unsupported modes / cross-target clear execution.
        // this backend declares the contract-dispatched route (executionRoute())
        approvalMode = FrameModes.adjustForSenderFrames(ops, approvalMode, FrameModes.ROUTE_CONTRACT, self);

        // 5. NONE → refuse the transaction. Otherwise emit APPROVE once, through
        //    a delegatecall so the seam executes with the account's ADDRESS.
        if (approvalMode == FrameParam.APPROVE_NONE) revert ValidationFailed();
        _approve(ops, approvalMode);
    }

    /// @dev Emit EIP-8141 APPROVE with the mode as the scope operand. The seam is
    ///      delegatecalled so ADDRESS stays the account's (the spec's check).
    function _approve(IFrameOps ops, uint8 scope) private {
        (bool ok, bytes memory ret) = address(ops).delegatecall(
            abi.encodeWithSelector(IFrameOps.approve.selector, 0, 0, uint256(scope))
        );
        if (!ok) revert ApproveFailed(ret);
    }

    /// @notice ERC-7579 execute, account-auth only (the account itself, or the
    ///         EntryPoint is *not* authorization — this backend has no EntryPoint).
    function execute(bytes32 mode, bytes calldata executionData) external payable {
        if (msg.sender != address(this)) revert OnlyAccount();
        ExecutionLib.run(mode, executionData);
    }

    /// @notice ERC-7579 executeFromExecutor: only an installed type-2 executor.
    function executeFromExecutor(bytes32 mode, bytes calldata executionData)
        external
        payable
        returns (bytes[] memory)
    {
        if (!ModuleManager.isInstalled(2, msg.sender) && msg.sender != address(this)) {
            revert UnauthorizedExecutor();
        }
        return ExecutionLib.run(mode, executionData);
    }

    error NotVerifyFrame(uint256 mode);
    error NotAccountFrame();
    error InvalidValidator(address validator);
    error ValidationFailed();
    error ApproveFailed(bytes reason);
    error UnauthorizedExecutor();
    error OnlyAccount();

    receive() external payable {}
}
