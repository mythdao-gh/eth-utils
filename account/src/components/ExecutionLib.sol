// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title ExecutionLib — ERC-7579 execution modes, shared by every account
/// @notice `execute(mode, executionData)` and `executeFromExecutor(mode, data)`
///         semantics: callType byte 0 (0x00 single, 0x01 batch), execType byte 1
///         (0x00 revert-all, 0x01 try). The account's execution route is
///         contract-dispatched, so every operation goes through here and hooks
///         and executor modules can gate it.
library ExecutionLib {
    uint256 internal constant CALLTYPE_SINGLE = 0x00;
    uint256 internal constant CALLTYPE_BATCH = 0x01;
    uint256 internal constant EXECTYPE_REVERT_ALL = 0x00;
    uint256 internal constant EXECTYPE_TRY = 0x01;

    error UnsupportedMode(bytes32 mode);
    error ExecutionFailed(uint256 index, bytes reason);

    struct Call {
        address target;
        uint256 value;
        bytes data;
    }

    function supportsMode(bytes32 mode) internal pure returns (bool) {
        uint256 callType = uint256(uint8(uint256(mode) >> 248));
        uint256 execType = uint256(uint8(uint256(mode) >> 240));
        if (uint256(mode) & ((1 << 240) - 1) != 0) return false;
        if (callType > CALLTYPE_BATCH) return false;
        if (execType > EXECTYPE_TRY) return false;
        return true;
    }

    /// @notice Decode `executionData` for `mode` and execute each call.
    /// @return results per-call return data (empty on a try-mode failure)
    function run(bytes32 mode, bytes calldata executionData) internal returns (bytes[] memory results) {
        if (!supportsMode(mode)) revert UnsupportedMode(mode);
        uint256 callType = uint256(uint8(uint256(mode) >> 248));
        uint256 execType = uint256(uint8(uint256(mode) >> 240));
        if (callType == CALLTYPE_SINGLE) {
            (address target, uint256 value, bytes memory data) = abi.decode(executionData, (address, uint256, bytes));
            results = new bytes[](1);
            results[0] = _call(0, target, value, data, execType == EXECTYPE_TRY);
        } else {
            (address[] memory targets, uint256[] memory values, bytes[] memory datas) =
                abi.decode(executionData, (address[], uint256[], bytes[]));
            if (targets.length != values.length || targets.length != datas.length) revert UnsupportedMode(mode);
            results = new bytes[](targets.length);
            for (uint256 i = 0; i < targets.length; i++) {
                results[i] = _call(i, targets[i], values[i], datas[i], execType == EXECTYPE_TRY);
            }
        }
    }

    function _call(uint256 index, address target, uint256 value, bytes memory data, bool tryMode)
        private
        returns (bytes memory ret)
    {
        bool ok;
        (ok, ret) = target.call{value: value}(data);
        if (!ok && !tryMode) revert ExecutionFailed(index, ret);
    }
}
