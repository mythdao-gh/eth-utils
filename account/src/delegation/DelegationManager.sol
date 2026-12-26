// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title DelegationManager — the ERC-7710 redeem side
/// @notice One manager, shared by every account kind: it receives
///         `redeemDelegations(contexts, modes, executions)` from a session account
///         and enforces the account's registered grants by calling into the
///         account. The manager is registered as an authorized executor on the
///         account (through the shell's authorized path), so the account can
///         authenticate the call by `msg.sender == manager`.
///
/// @dev The manager is stateless: all grant state lives in the account's
///      `DelegationLib` storage. Contexts are `abi.encode(grantId)` (32 bytes).
interface IDelegationAccount {
    /// @notice Called by the manager to redeem one delegation tuple.
    /// @param session the session account that initiated the redemption
    function redeemFromManager(bytes32 grantId, address session, bytes32 mode, bytes calldata execution) external;
}

contract DelegationManager {
    // ERC-7579 executor module surface: installed on an account as type 2, so
    // the account can authenticate `redeemFromManager` by installation.
    function isModuleType(uint256 t) external pure returns (bool) {
        return t == 2;
    }

    function onInstall(bytes calldata) external {}
    function onUninstall(bytes calldata) external {}

    uint256 internal constant MAX_REDEMPTION_CALLS = 32;
    bytes32 internal constant BATCH = bytes32(uint256(1) << 248);

    error InvalidRedemption();
    error UnauthorizedManager();

    /// @notice ERC-7710 redemption. The manager records nothing; it dispatches
    ///         each context to the account it belongs to (the account is the
    ///         delegate caller identity: the manager calls the account, and the
    ///         account checks the session/limits in its own storage).
    function redeemDelegations(bytes[] calldata contexts, bytes32[] calldata modes, bytes[] calldata executions)
        external
    {
        uint256 len = contexts.length;
        if (len == 0 || len > MAX_REDEMPTION_CALLS || len != modes.length || len != executions.length) {
            revert InvalidRedemption();
        }
        for (uint256 i = 0; i < len; i++) {
            if (contexts[i].length != 64) revert InvalidRedemption();
            // context = abi.encode(account, grantId)
            (address account, bytes32 grantId) = abi.decode(contexts[i], (address, bytes32));
            IDelegationAccount(account).redeemFromManager(grantId, msg.sender, modes[i], executions[i]);
        }
    }
}
