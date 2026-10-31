// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AuthToken} from "../AuthToken.sol";

/// Minimal ERC20 with the auth surface, for the U-1 test suite.
contract MockAuthToken is AuthToken {
    string public name = "AuthMock";
    string public symbol = "AMK";
    uint8 public decimals = 18;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    constructor() {
        _initAuthDomain(name);
    }

    function mint(address to, uint256 amount) external {
        totalSupply += amount;
        balanceOf[to] += amount;
        emit Transfer(address(0), to, amount);
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        _authTransfer(msg.sender, to, amount);
        return true;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        _authApprove(msg.sender, spender, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        require(allowance[from][msg.sender] >= amount, "allowance");
        allowance[from][msg.sender] -= amount;
        _authTransfer(from, to, amount);
        return true;
    }

    function _authTransfer(address from, address to, uint256 value) internal override {
        require(balanceOf[from] >= value, "bal");
        balanceOf[from] -= value;
        balanceOf[to] += value;
        emit Transfer(from, to, value);
    }

    function _authApprove(address from, address spender, uint256 value) internal override {
        allowance[from][spender] = value;
        emit Approval(from, spender, value);
    }
}
