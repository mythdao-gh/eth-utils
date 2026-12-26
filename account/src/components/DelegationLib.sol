// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title DelegationLib — the ERC-7710 account-side component
/// @notice A bounded, revocable permission grant: a session account may spend a
///         capped amount of native value to one recipient until an expiry, and
///         the grantor can revoke one grant or an entire epoch. Generalizes
///         sphinc-wallet's `NativeDelegation` so every account kind can install
///         the same component.
///
/// @dev Account side only: grant/revoke are account-authorized (reached through
///      the shell's executed path). The redeem side is `DelegationManager`
///      (in this package), which the account registers as a delegate.
///      Context is exactly `abi.encode(grantId)`.
library DelegationLib {
    /// @dev ERC-7201: keccak256(abi.encode(uint256(keccak256("mythdao.account.delegation.v1")) - 1)) & ~0xff
    bytes32 internal constant DELEGATION_SLOT =
        0x12d9067bf1a7db4809f79a548cf655bdbbf51c81d789a106bec99358f1bd9c00;

    uint256 internal constant MAX_NATIVE_GRANT_LIFETIME = 30 days;
    uint256 internal constant MAX_NATIVE_REDEMPTION_CALLS = 32;

    struct Grant {
        address session;
        uint48 expiry;
        address recipient;
        uint256 chainId;
        uint256 remaining;
        uint256 epoch;
    }

    struct State {
        uint256 nonce;
        uint256 epoch;
        mapping(bytes32 => Grant) grants;
    }

    error DelegationUnauthorized();
    error InvalidNativeGrant();
    error InvalidRedemption();
    error NativeTransferFailed();

    event NativeTransferGranted(
        bytes32 indexed id, address indexed session, address indexed recipient, uint256 cap, uint48 expiry
    );
    event NativeTransferRedeemed(bytes32 indexed id, uint256 value, uint256 remaining);
    event NativeTransferRevoked(bytes32 indexed id);
    event NativeTransferEpochRevoked(uint256 nextEpoch);

    function state() internal pure returns (State storage s) {
        assembly ("memory-safe") {
            s.slot := DELEGATION_SLOT
        }
    }

    function grantNativeTransfer(address session, address recipient, uint256 cap, uint48 expiry)
        internal
        returns (bytes32 id)
    {
        address grantor = address(this);
        if (
            session == address(0) || session == grantor || recipient == address(0) || recipient == grantor
                || recipient == address(this) || cap == 0 || expiry <= block.timestamp
                || expiry > block.timestamp + MAX_NATIVE_GRANT_LIFETIME
        ) revert InvalidNativeGrant();
        State storage s = state();
        id = keccak256(abi.encode(block.chainid, address(this), ++s.nonce));
        s.grants[id] = Grant(session, expiry, recipient, block.chainid, cap, s.epoch);
        emit NativeTransferGranted(id, session, recipient, cap, expiry);
    }

    function revokeNativeTransfer(bytes32 id) internal {
        State storage s = state();
        if (s.grants[id].session == address(0)) revert InvalidNativeGrant();
        delete s.grants[id];
        emit NativeTransferRevoked(id);
    }

    function revokeAllNativeTransfers() internal {
        State storage s = state();
        emit NativeTransferEpochRevoked(++s.epoch);
    }

    function nativeTransferEpoch() internal view returns (uint256) {
        return state().epoch;
    }

    function nativeTransferGrant(bytes32 id) internal view returns (Grant memory grant, bool active) {
        State storage s = state();
        grant = s.grants[id];
        active = _active(s, grant) && grant.remaining != 0;
    }

    function _active(State storage s, Grant memory grant) private view returns (bool) {
        return grant.session != address(0) && grant.chainId == block.chainid && grant.epoch == s.epoch
            && block.timestamp < grant.expiry;
    }

    /// @notice Spend from a grant during an ERC-7710 redemption (called by the
    ///         account after the manager has authorized the session).
    function spendNative(bytes32 id, address session, address target, uint256 value) internal {
        State storage s = state();
        Grant storage grant = s.grants[id];
        if (!_active(s, grant) || grant.session != session) revert DelegationUnauthorized();
        if (target != grant.recipient || value == 0 || value > grant.remaining) revert InvalidRedemption();
        grant.remaining -= value;
        (bool ok,) = target.call{value: value}("");
        if (!ok) revert NativeTransferFailed();
        emit NativeTransferRedeemed(id, value, grant.remaining);
    }
}
