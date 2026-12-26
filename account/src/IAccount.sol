// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title IAccount — the stable entrypoint selectors of the thin account shell
/// @notice The shell never implements these itself; each selector is
///         `delegatecall`ed into the backend the user chose. Delegatecall keeps
///         `address(this)` and storage, so a backend runs *as the account* (which
///         is what EIP-8141's APPROVE requires) and a backend swap costs one write.
interface IAccount {
    /// @notice EIP-8141 / ERC-8286 frame validation entrypoint (runs in a VERIFY frame).
    function verify(bytes calldata data) external returns (uint8 approvalMode);

    /// @notice ERC-4337 validation entrypoint.
    function validateUserOp(bytes calldata userOp, bytes32 userOpHash, uint256 missingAccountFunds)
        external
        returns (uint256 validationData);

    /// @notice ERC-7579 execution entrypoints.
    function execute(bytes32 mode, bytes calldata executionData) external payable;
    function executeFromExecutor(bytes32 mode, bytes calldata executionData)
        external
        payable
        returns (bytes[] memory returnData);
}

/// @notice The one user-mutable choice: the backend implementation address.
interface IAccountBackendSlot {
    function backend() external view returns (address);
    function entryPoint() external view returns (address);
    function nonce() external view returns (uint256);

    /// @notice Switch the validation backend. Only an account-authorized action
    ///         (validated by the *current* backend) may call this: the shell exposes
    ///         it through an account-only path, never as a loose setter.
    function setBackend(address next) external;

    function setEntryPoint(address ep) external;
}

/// @notice A validation backend is a delegatecall target for the shell's selectors.
interface IValidationBackend {
    /// @dev the backend version; increases when the flow changes so a swap is auditable
    function backendVersion() external pure returns (uint256);

    /// @dev ERC-8286: which approval modes this backend can grant (0x0..0x3).
    function supportsApprovalMode(uint8 approvalMode) external pure returns (bool);

    /// @dev ERC-8286: 0x00 protocol-dispatched, 0x01 contract-dispatched.
    function executionRoute() external pure returns (uint8);
}
