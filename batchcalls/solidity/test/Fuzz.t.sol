// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {MockERC20} from "../src/MockERC20.sol";
import {TokenBatchRouter} from "../src/reference/TokenBatchRouter.sol";

/// B-7 fuzz: random programs never trap the decoder unsafely, and random
/// valid transfer batches conserve balances exactly.
contract FuzzTest is Test {
    MockERC20 token;
    TokenBatchRouter router;

    function setUp() public {
        token = new MockERC20();
        router = new TokenBatchRouter();
        token.mint(address(router), type(uint96).max);
    }

    /// Random bytes: the executor must either run cleanly or revert — never
    /// panic with an arithmetic (0x11) or assert-style code from the decoder
    /// itself (business-logic reverts are fine).
    function testFuzz_random_programs_never_panic(bytes calldata p) external {
        (bool ok, bytes memory ret) = address(router).call(abi.encodeCall(router.run, (p)));
        if (!ok && ret.length >= 36 && bytes4(ret) == bytes4(0x4e487b71)) {
            // Panic(uint256): only 0x32 (out-of-bounds index — the decoder's
            // intended bounds behavior on malformed input) is acceptable.
            // Arithmetic (0x11) or assert (0x01) panics indicate a bug.
            uint256 code; assembly { code := mload(add(ret, 36)) } // ret = len ‖ sel ‖ code
            assertEq(code, 0x32, "decoder panicked with a non-bounds code");
        }
    }

    /// Random VALID transferMany programs conserve value exactly.
    function testFuzz_valid_transfer_batches_conserve(bytes32 seed, uint8 nRaw) external {
        uint256 n = 1 + uint256(nRaw) % 16;
        bytes memory program = bytes.concat(bytes1(0x01), bytes20(address(token)), bytes1(0x00)); // token prefix + empty from prefix
        uint256 total;
        uint8 disc = router.DISC_TRANSFERMANY();
        for (uint256 i; i < n; i++) {
            address to = address(uint160(uint256(keccak256(abi.encode(seed, i)))));
            uint256 amount = uint256(keccak256(abi.encode(seed, "amt", i))) % 1_000_000;
            total += amount;
            program = bytes.concat(program, bytes1(disc), bytes1(0), bytes20(to), bytes32(amount));
        }
        router.run(program);
        assertEq(token.balanceOf(address(router)), type(uint96).max - total, "conservation");
    }
}
