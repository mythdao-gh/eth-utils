// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title IFrameOps — the seam every EIP-8141 instruction goes through
/// @notice Stock EVMs cannot execute `APPROVE` (0xaa) or `TXPARAM`/`FRAMEPARAM`/
///         `FRAMEDATALOAD` (0xb0–0xb2): an unknown opcode halts and burns all gas.
///         So the frames backend never emits them directly — it calls this
///         interface, whose address is a slot on the backend. On a fork that has
///         EIP-8141 the intrinsic implementation is Yul-compiled bytecode; in tests
///         and on stock Foundry it is `MockFrameOps`, a storage-backed stand-in.
///         The backend's logic is identical in both cases.
interface IFrameOps {
    /// @notice EIP-8141 `APPROVE(offset, length, scope)`: exits the current call
    ///         frame successfully and sets the transaction-scoped approval context.
    function approve(uint256 offset, uint256 length, uint256 scope) external;

    /// @notice EIP-8141 `TXPARAM(param)`.
    function txparam(uint256 param) external view returns (uint256);

    /// @notice EIP-8141 `FRAMEPARAM(frameIndex, param)`.
    function frameparam(uint256 frameIndex, uint256 param) external view returns (uint256);

    /// @notice EIP-8141 `FRAMEDATALOAD(frameIndex, offset)`.
    function framedataload(uint256 frameIndex, uint256 offset) external view returns (bytes32);

    /// @notice EIP-8141 `HASCLAIM(verifier, offset, length)`.
    function hasclaim(uint256 verifier, uint256 offset, uint256 length) external view returns (uint256);
}

/// @notice EIP-8141 introspection parameter ids (TXPARAM / FRAMEPARAM).
library FrameParam {
    // TXPARAM
    uint256 internal constant TX_TYPE = 0x00;
    uint256 internal constant TX_NONCE = 0x01;
    uint256 internal constant TX_SENDER = 0x02;
    uint256 internal constant TX_MAX_PRIORITY_FEE_PER_GAS = 0x03;
    uint256 internal constant TX_MAX_FEE = 0x04;
    uint256 internal constant TX_BLOB_COUNT = 0x07;
    uint256 internal constant TX_FRAME_COUNT = 0x09;
    uint256 internal constant TX_CURRENT_FRAME_INDEX = 0x0A;
    uint256 internal constant TX_STATE_GAS_LEFT = 0x0B;

    // FRAMEPARAM
    uint256 internal constant FRAME_RESOLVED_TARGET = 0x00;
    uint256 internal constant FRAME_EXECUTION_GAS_LIMIT = 0x01;
    uint256 internal constant FRAME_MODE = 0x02;
    uint256 internal constant FRAME_FLAGS = 0x03;
    uint256 internal constant FRAME_DATA_LENGTH = 0x04;
    uint256 internal constant FRAME_STATUS = 0x05;
    uint256 internal constant FRAME_ALLOWED_SCOPE = 0x06;
    uint256 internal constant FRAME_ATOMIC_BATCH = 0x07;
    uint256 internal constant FRAME_VALUE = 0x08;
    uint256 internal constant FRAME_STATE_GAS_LIMIT = 0x09;
    uint256 internal constant FRAME_EXECUTION_GAS_USED = 0x0A;
    uint256 internal constant FRAME_STATE_GAS_USED = 0x0B;

    // modes
    uint8 internal constant MODE_DEFAULT = 0;
    uint8 internal constant MODE_VERIFY = 1;
    uint8 internal constant MODE_SENDER = 2;
    uint8 internal constant MODE_PROOF = 3;

    // APPROVE scope bits
    uint8 internal constant APPROVE_NONE = 0x0;
    uint8 internal constant APPROVE_PAYMENT = 0x1;
    uint8 internal constant APPROVE_EXECUTION = 0x2;
    uint8 internal constant APPROVE_EXECUTION_AND_PAYMENT = 0x3;
    uint8 internal constant APPROVE_SCOPE_MASK = 0x3;

    // frame flags
    uint256 internal constant FLAG_ATOMIC_BATCH = 0x4;
    uint256 internal constant FLAG_ELIDED = 0x40;
}

/// @title MockFrameOps — the storage-backed IFrameOps stand-in used on stock Foundry
/// @notice Holds programmable TXPARAM/FRAMEPARAM values and records every APPROVE.
///         A test drives the frames backend exactly as a real frame transaction
///         would, by writing the values a VERIFY frame would see.
contract MockFrameOps is IFrameOps {
    mapping(uint256 => uint256) public txparams;
    mapping(uint256 => mapping(uint256 => uint256)) public frameparams;
    mapping(uint256 => mapping(uint256 => bytes32)) public framedata;
    mapping(uint256 => bool) public claims;

    /// @notice Emitted when APPROVE runs. The account delegatecalls this mock, so
    ///         the mock cannot write its own storage here (the account's storage
    ///         is the active context); an event is the observable record, exactly
    ///         as the intrinsic APPROVE would be observed on-chain.
    event Approved(uint256 offset, uint256 length, uint256 scope);

    function approve(uint256 offset, uint256 length, uint256 scope) external {
        emit Approved(offset, length, scope);
    }

    function txparam(uint256 param) external view returns (uint256) {
        return txparams[param];
    }

    function frameparam(uint256 frameIndex, uint256 param) external view returns (uint256) {
        return frameparams[frameIndex][param];
    }

    function framedataload(uint256 frameIndex, uint256 offset) external view returns (bytes32) {
        return framedata[frameIndex][offset];
    }

    function hasclaim(uint256 verifier, uint256 offset, uint256 length) external view returns (uint256) {
        return claims[uint256(keccak256(abi.encode(verifier, offset, length)))] ? 1 : 0;
    }

    // ---- test helpers -------------------------------------------------------

    function setTxparam(uint256 param, uint256 value) external {
        txparams[param] = value;
    }

    function setFrameparam(uint256 frameIndex, uint256 param, uint256 value) external {
        frameparams[frameIndex][param] = value;
    }

    function setFramedata(uint256 frameIndex, uint256 offset, bytes32 value) external {
        framedata[frameIndex][offset] = value;
    }

    /// @notice configure a SENDER frame at `i`: target, mode, flags, value
    function setSenderFrame(uint256 i, address target, uint256 flags, uint256 value) external {
        frameparams[i][FrameParam.FRAME_RESOLVED_TARGET] = uint256(uint160(target));
        frameparams[i][FrameParam.FRAME_MODE] = FrameParam.MODE_SENDER;
        frameparams[i][FrameParam.FRAME_FLAGS] = flags;
        frameparams[i][FrameParam.FRAME_VALUE] = value;
    }

    /// @notice configure a VERIFY frame at `i` targeting `target` with `allowedScope`
    function setVerifyFrame(uint256 i, address target, uint256 allowedScope) external {
        frameparams[i][FrameParam.FRAME_RESOLVED_TARGET] = uint256(uint160(target));
        frameparams[i][FrameParam.FRAME_MODE] = FrameParam.MODE_VERIFY;
        frameparams[i][FrameParam.FRAME_FLAGS] = allowedScope;
        frameparams[i][FrameParam.FRAME_ALLOWED_SCOPE] = allowedScope;
    }
}
