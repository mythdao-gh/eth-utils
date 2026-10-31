// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {MockERC20} from "../MockERC20.sol";
import {TokenBatchRouterBatchExec} from "./TokenBatchRouterBatchExec.sol";

/// Reference consumer: executes token batch programs as itself. The router
/// must hold balances (transfer) or allowances (transferFrom).
contract TokenBatchRouter is TokenBatchRouterBatchExec {
    address public lastCaller;
    bytes32 public lastTag;
    bytes public lastData;
    bool public lastFlag;

    constructor() {
        _initAuthDomain("TokenBatchRouter");
    }

    function run(bytes calldata program) external {
        _runBatch(program);
    }

    function runContinue(bytes calldata program) external {
        _runBatchContinue(program);
    }

    function _guardTransferMany(address, address, uint256 amount) internal pure override returns (bool) {
        return amount > 0;
    }

    function _opTransferMany(address token, address to, uint256 amount) internal override {
        require(MockERC20(token).transfer(to, amount), "transfer failed");
    }

    function _opTransferFromMany(address token, address from, address to, uint256 amount) internal override {
        require(MockERC20(token).transferFrom(from, to, amount), "transferFrom failed");
    }

    function _opApproveMany(address token, address spender, uint256 amount) internal override {
        require(MockERC20(token).approve(spender, amount), "approve failed");
    }

    function _opNote(bytes32 tag, bytes calldata data, bool flag) internal override {
        lastCaller = _authCaller();
        lastTag = tag;
        lastData = data;
        lastFlag = flag;
    }
}
