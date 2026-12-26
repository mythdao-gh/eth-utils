// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title Minimal ERC-7579 + ERC-8286 interfaces
/// @notice Hand-written (no external dependency) so the package is a standalone
///         compartment. Signatures match ERC-7579 / ERC-8286.
interface IERC7579Module {
    function onInstall(bytes calldata data) external;
    function onUninstall(bytes calldata data) external;
    function isModuleType(uint256 moduleTypeId) external view returns (bool);
}

interface IERC7579Validator is IERC7579Module {
    /// @dev ERC-4337 validation. Returns 0 on success, 1 on signature failure.
    function validateUserOp(bytes calldata userOp, bytes32 userOpHash) external view returns (uint256);
}

/// @dev ERC-8286 module type 11.
interface IFrameValidator is IERC7579Module {
    /// @dev Called by the account (via the frames backend) inside a VERIFY frame.
    ///      Must read frame context through introspection, not arguments; must not
    ///      modify state; returns the approval mode (0x0..0x3), 0 on failure.
    function validateFrame(bytes calldata data) external view returns (uint8 approvalMode);
}

interface IERC7579Executor is IERC7579Module {
    function execute(bytes32 mode, bytes calldata executionData) external payable;
}

interface IERC7579Hook is IERC7579Module {
    function preCheck(address msgSender, uint256 value, bytes calldata data) external returns (bytes memory);
    function postCheck(bytes calldata hookData) external;
}

/// @dev ERC-7579 account configuration surface.
interface IERC7579AccountConfig {
    function accountId() external view returns (string memory);
    function supportsExecutionMode(bytes32 encodedMode) external view returns (bool);
    function supportsModule(uint256 moduleTypeId) external view returns (bool);
}

interface IERC7579ModuleConfig {
    function installModule(uint256 moduleTypeId, address module, bytes calldata initData) external;
    function uninstallModule(uint256 moduleTypeId, address module, bytes calldata deInitData) external;
    function isModuleInstalled(uint256 moduleTypeId, address module, bytes calldata additionalContext)
        external
        view
        returns (bool);
}

/// @dev ERC-8286 account interface (frame transactions). Extends the two above.
interface IERC8286FrameAccount {
    function verify(bytes calldata data) external returns (uint8 approvalMode);
    function supportsApprovalMode(uint8 approvalMode) external view returns (bool);
    /// @return route 0x00 protocol-dispatched, 0x01 contract-dispatched
    function executionRoute() external view returns (uint8);
}
