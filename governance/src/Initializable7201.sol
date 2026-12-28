// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title Initializable7201 — a per-core initializer with an ERC-7201 slot
/// @notice Every core that becomes a `GovernedProxy` target needs the same
///         three things: (a) an `initialized` flag in its own namespaced storage
///         (never slot 0 raw, never the proxy's own storage), (b) an
///         implementation-side lock (`_disableInitializers`) so the shared core
///         cannot be initialized directly, and (c) a version counter so a later
///         core version can add a re-initializer.
///
///         Usage (a core):
///
///           bytes32 private constant NS = keccak256("mythdao.core.dataRegistry.v1");
///           contract DataRegistryCore is Initializable7201 { ... }
///           function initialize(...) external onlyInit { _init(); _l().x = ...; }
///
///         The `onlyInit` modifier reverts if the caller is mid-initialize (the
///         flag is set) or has already completed a version. A core that wants a
///         versioned re-init (v2 adding a field) calls `_reinit(2)`.
///
///         The slot is `keccak256(abi.encode(uint256(keccak256(ns)) - 1)) & ~0xff`
///         — the ERC-7201 formula — so a core's storage is derived, documented
///         and collision-free against the proxy's own slots.
abstract contract Initializable7201 {
    /// @dev the version counter (0 = uninitialized; 1 = initialized)
    /// @dev ERC-7201 slot: keccak256(abi.encode(uint256(keccak256("mythdao.governance.init.v1")) - 1)) & ~0xff
    bytes32 private constant INIT_SLOT = 0x3f92d669398e8a2bd7c98910d497b9b7d8dfaa4b51d27c12c3ef02f2e2376a00;

    modifier onlyInit() {
        uint64 v;
        bytes32 s = INIT_SLOT;
        assembly ("memory-safe") {
            v := sload(s)
        }
        require(v == 0, "already initialized");
        assembly ("memory-safe") {
            sstore(s, 1)
        }
        _;
    }

    /// @dev Bump from `from` to `from + 1` for a versioned re-initializer.
    modifier reinitializer(uint64 from) {
        uint64 v;
        bytes32 s = INIT_SLOT;
        assembly ("memory-safe") {
            v := sload(s)
        }
        require(v == from, "wrong version");
        require(from != type(uint64).max, "no more versions");
        assembly ("memory-safe") {
            sstore(s, add(from, 1))
        }
        _;
    }

    /// @notice Version of the initializer state (0 = uninitialized).
    function initializerVersion() external view returns (uint64 v) {
        bytes32 s = INIT_SLOT;
        assembly ("memory-safe") {
            v := sload(s)
        }
    }

    /// @notice Lock the implementation itself (`@custom:oz-upgrades-unsafe-allow constructor`).
    ///         Core constructors call `_disableInitializers()` so nobody
    ///         initializes the shared core, only proxies.
    function _disableInitializers() internal {
        bytes32 s = INIT_SLOT;
        assembly ("memory-safe") {
            sstore(s, 2) // "initialized and locked"
        }
    }

    /// @notice Derive a core's ERC-7201 storage slot from its namespace string.
    /// @dev Public so tests/deploy checks can compute and collision-check a core's
    ///      slot off-chain (call `Initializable7201.erc7201Slot(ns)`).
    function erc7201Slot(string memory ns) public pure returns (bytes32) {
        return keccak256(abi.encode(uint256(keccak256(bytes(ns))) - 1)) & ~bytes32(uint256(0xff));
    }

    /// @notice Re-initializer guard for an upgraded core that adds storage
    ///         (v2 replacing v1 on the same id): call `reinitializer(1)` instead
    ///         of `onlyInit` — `onlyInit` refuses once v == 1, by design.
}
