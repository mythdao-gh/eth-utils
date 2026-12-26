// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title FrameOpsIntrinsics — the deployment handle for the real EIP-8141 ops
/// @notice Solidity (0.8.37) rejects `verbatim` in inline assembly, so the
///         intrinsic opcodes (`0xaa`, `0xb0`–`0xb4`) are written in pure Yul
///         (`yul/FrameOps.yul`) and compiled with a Yul-capable solc. This
///         library carries the runtime bytecode once built, plus the ABI
///         selectors the backend's `IFrameOps` calls use, so the account's op
///         seam can point at the intrinsics without changing the backend.
///
/// @dev Until the intrinsics are built, `code()` is empty and the account uses
///      `MockFrameOps` on stock Foundry (tier 1). The backend's logic is
///      identical either way — only the seam address differs.
library FrameOpsIntrinsics {
    /// @notice the runtime bytecode of the Yul FrameOps contract (set on build).
    ///         hex"" until the Yul build is embedded.
    function code() internal pure returns (bytes memory) {
        return hex"";
    }

    function available() internal pure returns (bool) {
        return code().length > 0;
    }

    /// @notice ABI selectors the seam calls (kept here so the Yul template and
    ///         the backend agree). Replace with real selectors from the built
    ///         intrinsics when the Yul build is wired in.
    uint32 internal constant SEL_APPROVE = 0x00000001;
    uint32 internal constant SEL_TXPARAM = 0x00000002;
    uint32 internal constant SEL_FRAMEDATALOAD = 0x00000003;
    uint32 internal constant SEL_FRAMEPARAM = 0x00000004;
    uint32 internal constant SEL_HASCLAIM = 0x00000005;
}
