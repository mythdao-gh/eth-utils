// SPDX-License-Identifier: CC0-1.0
pragma solidity ^0.8.24;

/**
 * MockBridge: source-chain deposit + destination-chain fill, relayer-carried.
 * The fill id IS the source deposit's transaction hash, so a flow can await
 * the fill matched on `<step:N.tx>` — the canonical cross-chain pattern.
 */
contract MockBridge {
    event Deposit(address indexed from, uint256 amount);
    event Filled(bytes32 indexed id);

    uint256 public deposits;

    function deposit(uint256 amount) external {
        deposits += amount;
        emit Deposit(msg.sender, amount);
    }

    function fill(bytes32 id) external {
        emit Filled(id);
    }
}

/// Records swaps (stands in for a destination-chain action).
contract MockSwapper {
    event Swapped(address indexed who, uint256 amount);
    mapping(address => uint256) public swapped;

    function swapToUSDC(address who, uint256 amount) external {
        swapped[who] += amount;
        emit Swapped(who, amount);
    }
}
