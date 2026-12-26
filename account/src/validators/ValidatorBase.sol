// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC7579Validator, IFrameValidator, IERC7579Module} from "../interfaces/IERC7579.sol";

/// @title ValidatorBase — one module, two backends (ERC-7579 type 1 + ERC-8286 type 11)
/// @notice A validator is installed once and serves both the ERC-4337 backend
///         (`validateUserOp`) and the frames backend (`validateFrame`), so
///         switching the account's backend never re-installs validators.
///
/// @dev Module type: `isModuleType(1)` and `isModuleType(11)` are both true.
///      A validator returns an approval mode; it never approves itself. It must
///      not modify state (both entrypoints are STATICCALLed).
abstract contract ValidatorBase is IERC7579Validator, IFrameValidator {
    function isModuleType(uint256 moduleTypeId) external pure returns (bool) {
        return moduleTypeId == 1 || moduleTypeId == 11;
    }

    function onInstall(bytes calldata) external virtual {}
    function onUninstall(bytes calldata) external virtual {}

    /// @dev Implement in a concrete validator: verify `data` (a signature
    ///      envelope) against the module's configured key(s) for `digest`.
    function _verify(bytes32 digest, bytes memory data) internal view virtual returns (bool);

    /// @notice ERC-8286 type 11: the approval mode this validator authorizes.
    /// @dev `data` is the validator-specific envelope; the frame context is read
    ///      by the *account*, not passed here (ERC-8286). Returns APPROVE_NONE on
    ///      failure, never reverts for a bad signature.
    function validateFrame(bytes calldata data) external view virtual returns (uint8 approvalMode) {
        // The digest to verify is the transaction's signature hash, which the
        // account's frame context commits to. A concrete validator that needs a
        // different digest overrides this.
        (bytes32 digest, bytes memory sig) = _splitEnvelope(data);
        if (!_verify(digest, sig)) return 0;
        return _grantedMode(data);
    }

    /// @notice ERC-7579 type 1: ERC-4337 validation (0 on success, 1 on failure).
    function validateUserOp(bytes calldata userOp, bytes32 userOpHash) external view virtual returns (uint256) {
        (bytes32 digest, bytes memory sig) = _splitEnvelope(userOp);
        digest; // userOpHash is the digest for 4337
        if (!_verify(userOpHash, sig)) return 1;
        return 0;
    }

    /// @dev Split `data` into (digest the validator expects, signature bytes).
    ///      Default layout: `abi.encode(bytes32 digest, bytes signature)`; the
    ///      signature is the tail slice after the first word (a memory slice so
    ///      this is a plain view function).
    function _splitEnvelope(bytes calldata data) internal pure virtual returns (bytes32 digest, bytes memory sig) {
        (digest, sig) = abi.decode(data, (bytes32, bytes));
    }

    /// @dev The approval mode a verified signature grants. Default: execution
    ///      and payment. A concrete validator (e.g. a policy-filtered one) may
    ///      narrow it.
    function _grantedMode(bytes calldata) internal pure virtual returns (uint8) {
        return 0x3; // APPROVE_EXECUTION_AND_PAYMENT
    }
}
