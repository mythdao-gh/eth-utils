// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccountStorage} from "./AccountStorage.sol";
import {IAccount, IAccountBackendSlot, IValidationBackend} from "./IAccount.sol";
import {ModuleManager} from "./components/ModuleManager.sol";
import {ExecutionLib} from "./components/ExecutionLib.sol";
import {DelegationLib} from "./components/DelegationLib.sol";
import {IDelegationAccount} from "./delegation/DelegationManager.sol";
import {IERC7579AccountConfig, IERC7579ModuleConfig} from "./interfaces/IERC7579.sol";

/// @title Account — the thin, user-mutable smart-account shell
/// @notice A stable surface around pluggable parts. Every validation/execution
///         entrypoint `delegatecall`s into the implementation in one storage
///         slot (the *backend*: `FramesBackend` or `Erc4337Backend`), so the
///         account address and all state are preserved across a backend switch.
///         No owner, no admin: the slot is written only by an account-authorized
///         action (a validated userOp or an approved SENDER frame).
///
/// @dev Two forms, same targets: deploy directly (constructor), or deploy the
///      ERC-1967 proxy (`AccountProxy`) and `initialize`. Both are permissionless:
///      `initialize` is guarded by the initial signature (the signature *is* the
///      permission), matching the `wots` package's pattern.
contract Account is IAccount, IAccountBackendSlot, IERC7579AccountConfig, IERC7579ModuleConfig, IDelegationAccount {
    /// @dev marker for the proxy form's initialize (never set on the plain form)
    bool private _initialized;

    event BackendSwitched(address indexed previousBackend, address indexed nextBackend);
    event EntryPointSet(address indexed entryPoint);
    event Initialized(address indexed backend, address indexed entryPoint);

    error AlreadyInitialized();
    error NotInitialized();
    error NoBackend();
    error BackendCallFailed(bytes reason);
    error OnlySelf();
    error Unauthorized();

    /// @param backend_ the validation backend (FramesBackend or Erc4337Backend)
    /// @param entryPoint_ the ERC-4337 entry point (zero in frames-only mode)
    constructor(address backend_, address entryPoint_) {
        _initialize(backend_, entryPoint_);
    }

    function _initialize(address backend_, address entryPoint_) internal {
        if (_initialized) revert AlreadyInitialized();
        if (backend_ == address(0)) revert NoBackend();
        _initialized = true;
        AccountStorage.setBackend(backend_);
        AccountStorage.setEntryPoint(entryPoint_);
        emit Initialized(backend_, entryPoint_);
    }

    /// @notice The proxy form's initializer (same arguments as the constructor).
    function initialize(address backend_, address entryPoint_) external {
        _initialize(backend_, entryPoint_);
    }

    function initialized() external view returns (bool) {
        return _initialized;
    }

    // ---- the user-mutable backend slot -------------------------------------

    /// @inheritdoc IAccountBackendSlot
    function backend() external view returns (address) {
        return AccountStorage.backend();
    }

    /// @inheritdoc IAccountBackendSlot
    function entryPoint() external view returns (address) {
        return AccountStorage.entryPoint();
    }

    /// @inheritdoc IAccountBackendSlot
    function nonce() external view returns (uint256) {
        return AccountStorage.nonce();
    }

    /// @notice Switch the backend. Only callable by the account itself (an
    ///         executed, validated call arrives with `msg.sender == address(this)`),
    ///         never by a bare external caller. Emits an event so indexers can
    ///         re-derive which backend validates this account.
    function setBackend(address next) external {
        if (msg.sender != address(this)) revert OnlySelf();
        if (next == address(0)) revert NoBackend();
        address prev = AccountStorage.backend();
        AccountStorage.setBackend(next);
        emit BackendSwitched(prev, next);
    }

    /// @notice Register the ERC-4337 entry point (the account's own decision).
    function setEntryPoint(address ep) external {
        if (msg.sender != address(this)) revert OnlySelf();
        AccountStorage.setEntryPoint(ep);
        emit EntryPointSet(ep);
    }

    /// @notice Register the EIP-8141 opcode seam (used by the frames backend).
    function setOps(address ops) external {
        if (msg.sender != address(this)) revert OnlySelf();
        AccountStorage.setOps(ops);
    }

    function ops() external view returns (address) {
        return AccountStorage.ops();
    }

    // ---- delegatecall dispatch to the backend ------------------------------

    /// @notice ERC-8286 verify → backend.
    function verify(bytes calldata data) external returns (uint8) {
        _dispatch();
    }

    /// @notice ERC-4337 validateUserOp → backend.
    function validateUserOp(bytes calldata userOp, bytes32 userOpHash, uint256 missingAccountFunds)
        external
        returns (uint256)
    {
        _dispatch();
    }

    /// @notice ERC-7579 execute → backend.
    function execute(bytes32 mode, bytes calldata executionData) external payable {
        _dispatch();
    }

    /// @notice ERC-7579 executeFromExecutor → backend.
    function executeFromExecutor(bytes32 mode, bytes calldata executionData)
        external
        payable
        returns (bytes[] memory)
    {
        _dispatch();
    }

    /// @dev Forward the current call to the backend with `delegatecall`, so the
    ///      backend executes as the account (same ADDRESS and storage). Calldata
    ///      and return data are passed through untouched; reverts bubble up.
    function _dispatch() private {
        address impl = AccountStorage.backend();
        if (impl == address(0)) revert NoBackend();
        assembly ("memory-safe") {
            calldatacopy(0, 0, calldatasize())
            let ok := delegatecall(gas(), impl, 0, calldatasize(), 0, 0)
            returndatacopy(0, 0, returndatasize())
            if iszero(ok) { revert(0, returndatasize()) }
            return(0, returndatasize())
        }
    }

    // ---- ERC-7579 module config / account config (shared components) ------

    function installModule(uint256 moduleTypeId, address module, bytes calldata initData) external {
        if (msg.sender != address(this) && msg.sender != AccountStorage.entryPoint()) revert Unauthorized();
        ModuleManager.install(moduleTypeId, module, initData);
    }

    function uninstallModule(uint256 moduleTypeId, address module, bytes calldata deInitData) external {
        if (msg.sender != address(this) && msg.sender != AccountStorage.entryPoint()) revert Unauthorized();
        ModuleManager.uninstall(moduleTypeId, module, deInitData);
    }

    function isModuleInstalled(uint256 moduleTypeId, address module, bytes calldata)
        external
        view
        returns (bool)
    {
        return ModuleManager.isInstalled(moduleTypeId, module);
    }

    function accountId() external view returns (string memory) {
        return ModuleManager.accountId();
    }

    function supportsExecutionMode(bytes32 mode) external view returns (bool) {
        uint8 route = ModuleManager.executionRoute();
        if (route == 0x01) return ExecutionLib.supportsMode(mode);
        // frame modes (callType 0x02/0x03) are declared by the backend
        return ExecutionLib.supportsMode(mode) || _supportsFrameMode(mode);
    }

    function supportsModule(uint256 moduleTypeId) external pure returns (bool) {
        return moduleTypeId == 1 || moduleTypeId == 2 || moduleTypeId == 4 || moduleTypeId == 6 || moduleTypeId == 11;
    }

    function supportsApprovalMode(uint8 approvalMode) external view returns (bool) {
        return IValidationBackend(AccountStorage.backend()).supportsApprovalMode(approvalMode);
    }

    function executionRoute() external view returns (uint8) {
        return IValidationBackend(AccountStorage.backend()).executionRoute();
    }

    function backendVersion() external view returns (uint256) {
        return IValidationBackend(AccountStorage.backend()).backendVersion();
    }

    // ---- ERC-7710 account side (delegation component) ---------------------

    function grantNativeTransfer(address session, address recipient, uint256 cap, uint48 expiry)
        external
        returns (bytes32)
    {
        if (msg.sender != address(this)) revert OnlySelf();
        return DelegationLib.grantNativeTransfer(session, recipient, cap, expiry);
    }

    function revokeNativeTransfer(bytes32 id) external {
        if (msg.sender != address(this)) revert OnlySelf();
        DelegationLib.revokeNativeTransfer(id);
    }

    function revokeAllNativeTransfers() external {
        if (msg.sender != address(this)) revert OnlySelf();
        DelegationLib.revokeAllNativeTransfers();
    }

    function nativeTransferEpoch() external view returns (uint256) {
        return DelegationLib.nativeTransferEpoch();
    }

    function nativeTransferGrant(bytes32 id) external view returns (DelegationLib.Grant memory, bool) {
        return DelegationLib.nativeTransferGrant(id);
    }

    /// @inheritdoc IDelegationAccount
    /// @dev Called by the manager; the session is `session`, verified against the
    ///      grant. Context = abi.encode(account, grantId) at the manager, grantId here.
    function redeemFromManager(bytes32 grantId, address session, bytes32 mode, bytes calldata execution)
        external
    {
        // The manager must be an installed type-2 executor (registered through the
        // shell). This makes the call authenticated without a stored list.
        if (!ModuleManager.isInstalled(2, msg.sender)) revert Unauthorized();
        if (mode == bytes32(0)) {
            if (execution.length != 52) revert Unauthorized();
            DelegationLib.spendNative(grantId, session, address(bytes20(execution[:20])), uint256(bytes32(execution[20:52])));
        } else {
            revert Unauthorized();
        }
    }

    // ---- internals ---------------------------------------------------------

    function _supportsFrameMode(bytes32 mode) private pure returns (bool) {
        uint256 callType = uint256(uint8(uint256(mode) >> 248));
        uint256 execType = uint256(uint8(uint256(mode) >> 240));
        if (uint256(mode) & ((1 << 240) - 1) != 0) return false;
        return (callType == 0x02 || callType == 0x03) && execType <= 0x01;
    }

    receive() external payable {}
}
