// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccountStorage} from "../AccountStorage.sol";
import {IValidationBackend} from "../IAccount.sol";
import {ModuleManager} from "../components/ModuleManager.sol";
import {ExecutionLib} from "../components/ExecutionLib.sol";
import {IERC7579Validator} from "../interfaces/IERC7579.sol";

/// @title Erc4337Backend — the ERC-4337 validation + execution backend
/// @notice A delegatecall target for the account shell. Runs *as the account*
///         (ADDRESS and storage are the account's), so switching the account's
///         backend slot changes validation without moving state. This is the
///         plain-EVM path: the whole account (modules, delegation, hooks,
///         execution) is testable on stock Foundry through it.
///
/// @dev Signature envelope: `abi.encode(address validator, bytes validatorData)`.
///      The validator must be an installed module (type 1, ERC-7579 validator).
contract Erc4337Backend is IValidationBackend {
    using AccountStorage for AccountStorage.Layout;

    error NotEntryPoint();
    error NoValidator();
    error InvalidValidator(address validator);
    error UnauthorizedExecutor();
    error OnlyAccount();

    function backendVersion() external pure returns (uint256) {
        return 1;
    }

    /// @notice ERC-7579 validator set: type 1.
    function supportsModuleType() internal pure returns (uint256) {
        return 1;
    }

    function supportsApprovalMode(uint8 approvalMode) external pure returns (bool) {
        // 4337 grants no EIP-8141 approval scopes; the field is part of the
        // shared backend interface so the shell can answer ERC-8286 queries
        // uniformly whatever backend is installed.
        approvalMode;
        return false;
    }

    function executionRoute() external pure returns (uint8) {
        // contract-dispatched: every operation goes through execute()
        return 0x01;
    }

    /// @notice ERC-4337 validation. Returns 0 on success, 1 on signature failure.
    function validateUserOp(bytes calldata userOp, bytes32 userOpHash, uint256 missingAccountFunds)
        external
        returns (uint256 validationData)
    {
        address ep = AccountStorage.entryPoint();
        if (ep != address(0) && msg.sender != ep) revert NotEntryPoint();

        (address validator, bytes memory validatorData) = abi.decode(userOp, (address, bytes));
        // ERC-7579: the validator must be an installed type-1 module.
        if (!ModuleManager.isInstalled(1, validator)) revert InvalidValidator(validator);
        if (validator == address(0)) revert NoValidator();

        // ERC-7579: the account passes the validator-specific calldata, not the
        // whole userOp envelope (which carries the validator address).
        uint256 result = IERC7579Validator(validator).validateUserOp(validatorData, userOpHash);
        // Prefund the EntryPoint if asked (ERC-4337's missingAccountFunds).
        if (missingAccountFunds > 0 && msg.sender == ep) {
            (bool ok,) = ep.call{value: missingAccountFunds}("");
            ok;
        }
        return result;
    }

    /// @notice ERC-7579 execute: only the EntryPoint or the account itself.
    function execute(bytes32 mode, bytes calldata executionData) external payable {
        address ep = AccountStorage.entryPoint();
        if (msg.sender != address(this) && msg.sender != ep) revert OnlyAccount();
        ExecutionLib.run(mode, executionData);
    }

    /// @notice ERC-7579 executeFromExecutor: only an installed type-2 executor.
    function executeFromExecutor(bytes32 mode, bytes calldata executionData)
        external
        payable
        returns (bytes[] memory returnData)
    {
        if (!ModuleManager.isInstalled(2, msg.sender) && msg.sender != address(this)) {
            revert UnauthorizedExecutor();
        }
        return ExecutionLib.run(mode, executionData);
    }

    receive() external payable {}
}
