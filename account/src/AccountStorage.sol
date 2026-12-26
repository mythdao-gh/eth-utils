// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title AccountStorage — the storage layout shared by the shell and its backends
/// @notice Every component uses an ERC-7201 namespaced slot, so a component can be
///         installed, replaced or removed without colliding with another's slots.
///         These are the slots the shell itself owns; components declare their own.
library AccountStorage {
    /// @dev ERC-7201: keccak256(abi.encode(uint256(keccak256("mythdao.account.v1")) - 1)) & ~0xff
    ///      Slot 0 of this struct is the backend implementation address — the one
    ///      user-mutable choice. Because the shell and both backends execute in the
    ///      same context (delegatecall), they all read and write these fields through
    ///      this library, so the layout is one definition.
    bytes32 internal constant ACCOUNT_SLOT = 0xf02f32de34f0a19231f7aedf112b45c84508d4f8fe959c05f5fd2d2a910b3b00;

    struct Layout {
        /// @dev the validation backend (FramesBackend or Erc4337Backend)
        address backend;
        /// @dev ERC-4337 entry point (set once at initialize; zero until then)
        address entryPoint;
        /// @dev the EIP-8141 opcode seam (IFrameOps): delegatecalled so APPROVE
        ///      executes with the account as ADDRESS (the spec's check)
        address ops;
        /// @dev reentrancy guard for execute
        uint256 locked;
        /// @dev monotonic nonce for account-originated actions (ERC-7201 style)
        uint256 nonce;
    }

    function store() internal pure returns (Layout storage l) {
        assembly ("memory-safe") {
            l.slot := ACCOUNT_SLOT
        }
    }

    // ---- typed readers the shell and backends share --------------------------

    function backend() internal view returns (address) {
        return store().backend;
    }

    function setBackend(address next) internal {
        store().backend = next;
    }

    function entryPoint() internal view returns (address) {
        return store().entryPoint;
    }

    function setEntryPoint(address ep) internal {
        store().entryPoint = ep;
    }

    function ops() internal view returns (address) {
        return store().ops;
    }

    function setOps(address o) internal {
        store().ops = o;
    }

    function nonce() internal view returns (uint256) {
        return store().nonce;
    }

    function bumpNonce() internal returns (uint256 n) {
        n = store().nonce++;
    }

    /// @dev Simple reentrancy lock shared by execute paths.
    modifier nonReentrant() {
        Layout storage l = store();
        require(l.locked == 0, "reentrant");
        l.locked = 1;
        _;
        l.locked = 0;
    }
}
