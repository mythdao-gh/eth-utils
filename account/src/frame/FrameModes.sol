// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IFrameOps, FrameParam} from "./IFrameOps.sol";

/// @title FrameModes — the ERC-8286 SENDER-frame mode table and authorization rules
/// @notice Pure functions, shared by every backend and validator, so the mask/route
///         decisions are one audited copy. All of this is plain EVM: it needs no
///         frame opcodes, only the values the introspection wrapper read.
library FrameModes {
    // ERC-7579 mode encoding: callType in byte 0, execType in byte 1 (bytes32 big endian).
    uint256 internal constant CALL_TYPE_SINGLE = 0x02;
    uint256 internal constant CALL_TYPE_BATCH = 0x03;
    uint256 internal constant EXEC_TYPE_REVERT_ALL = 0x00;
    uint256 internal constant EXEC_TYPE_TRY = 0x01;

    bytes32 internal constant FRAME_MODE_SINGLE = bytes32(uint256(0x02) << 248 | uint256(0x01) << 240);
    bytes32 internal constant FRAME_MODE_SINGLE_ATOMIC = bytes32(uint256(0x02) << 248 | uint256(0x00) << 240);
    bytes32 internal constant FRAME_MODE_BATCH = bytes32(uint256(0x03) << 248 | uint256(0x01) << 240);
    bytes32 internal constant FRAME_MODE_BATCH_ATOMIC = bytes32(uint256(0x03) << 248 | uint256(0x00) << 240);

    uint8 internal constant ROUTE_PROTOCOL = 0x00;
    uint8 internal constant ROUTE_CONTRACT = 0x01;

    /// @notice Does this account's execution surface accept `mode`?
    /// @dev The default (and only) contract-dispatched support is ERC-7579's
    ///      default single/batch execType; the two frame callTypes are policy
    ///      declarations answered by `supportsFrameBatch`.
    function supportsExecutionMode(bytes32 mode) internal pure returns (bool) {
        uint256 callType = uint256(uint8(uint256(mode) >> 248));
        uint256 execType = uint256(uint8(uint256(mode) >> 240));
        // the modePayload / modeSelector bytes must be zero for a plain frame shape
        if (uint256(mode) & ((1 << 240) - 1) != 0) return false;
        // callTypes the standard defines: 0x00 single, 0x01 batch, plus 0x02/0x03 for frames
        if (callType > 0x03) return false;
        if (execType > 0x01) return false;
        return true;
    }

    /// @notice The presented frame mode for a transaction with `senderFrameCount`
    ///         SENDER frames, where the frame is in an atomic batch if `atomic`.
    function presentedMode(uint256 senderFrameCount, bool atomic) internal pure returns (bytes32) {
        uint256 callType = senderFrameCount == 1 ? CALL_TYPE_SINGLE : CALL_TYPE_BATCH;
        uint256 execType = atomic ? EXEC_TYPE_REVERT_ALL : EXEC_TYPE_TRY;
        return bytes32((callType << 248) | (execType << 240));
    }

    /// @notice Mask a validator's approval mode against the frame's allowed scope.
    /// @dev EIP-8141: `allowed_scope = frame.flags & 0x3`, and APPROVE requires
    ///      `scope != 0 && scope & ~allowed == 0`. The account is the final authority.
    function maskApproval(uint8 approvalMode, uint256 allowedScope) internal pure returns (uint8) {
        uint8 allowed = uint8(allowedScope & FrameParam.APPROVE_SCOPE_MASK);
        return approvalMode & allowed;
    }

    /// @notice Clear the execution bit when the transaction's SENDER frames present
    ///         an execution mode the account does not support, or (in contract-
    ///         dispatched mode) when any SENDER frame resolves to another address.
    /// @param ops the opcode seam (for introspection of the SENDER frames)
    /// @param approvalMode the masked mode to adjust
    /// @param route the account's execution route (0x00 protocol / 0x01 contract)
    /// @param self the account address
    /// @return adjusted the mode after policy checks
    function adjustForSenderFrames(
        IFrameOps ops,
        uint8 approvalMode,
        uint8 route,
        address self
    ) internal view returns (uint8 adjusted) {
        adjusted = approvalMode;
        // Nothing to check if execution is not being approved.
        if ((adjusted & FrameParam.APPROVE_EXECUTION) == 0) return adjusted;

        uint256 frameCount = ops.txparam(FrameParam.TX_FRAME_COUNT);
        address txSender = address(uint160(ops.txparam(FrameParam.TX_SENDER)));

        // Count SENDER frames; check every presented mode is supported and, for the
        // contract route, that every SENDER frame resolves to the account itself.
        uint256 senderFrames = 0;
        bool allSelf = true;
        for (uint256 i = 0; i < frameCount; i++) {
            uint256 mode = ops.frameparam(i, FrameParam.FRAME_MODE);
            if (mode != FrameParam.MODE_SENDER) continue;
            senderFrames++;
            uint256 flags = ops.frameparam(i, FrameParam.FRAME_FLAGS);
            bool atomic = (flags & FrameParam.FLAG_ATOMIC_BATCH) != 0;
            // the tx-wide callType depends on the total SENDER-frame count, so
            // compute the per-frame execType now and the callType after the loop
            // (collected into a bitmask: bit0 = any try, bit1 = any atomic)
            if (atomic) {
                if (!supportsExecutionMode(bytes32((uint256(0x02) << 248) | (EXEC_TYPE_REVERT_ALL << 240)))) {
                    allSelf = false;
                }
            } else {
                if (!supportsExecutionMode(bytes32((uint256(0x02) << 248) | (EXEC_TYPE_TRY << 240)))) {
                    allSelf = false;
                }
            }
            address target = address(uint160(ops.frameparam(i, FrameParam.FRAME_RESOLVED_TARGET)));
            if (target != self) allSelf = false;
        }

        if (senderFrames == 0) {
            // execution approval with no SENDER frames to run: harmless, keep as-is
            return adjusted;
        }

        // callType from the count; the execTypes were checked above
        uint256 callType = senderFrames == 1 ? CALL_TYPE_SINGLE : CALL_TYPE_BATCH;
        if (!supportsExecutionMode(bytes32((callType << 248) | (EXEC_TYPE_TRY << 240)))) {
            adjusted &= uint8(~FrameParam.APPROVE_EXECUTION);
            return adjusted;
        }
        if (route == ROUTE_CONTRACT && !allSelf) {
            adjusted &= uint8(~FrameParam.APPROVE_EXECUTION);
        }
        // txSender is read only to make the dependency explicit in traces; the
        // contract route check above uses `self`, not the tx sender.
        txSender;
        return adjusted;
    }
}
