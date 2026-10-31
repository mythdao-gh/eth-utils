// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {MockERC20} from "../src/MockERC20.sol";
import {TokenBatchRouter} from "../src/reference/TokenBatchRouter.sol";

contract ReferenceTest is Test {
    MockERC20 token;
    TokenBatchRouter router;
    // The golden vector's fixed actors (see vectors/reference.json).
    address constant ALICE = 0xA1A1a1a1A1A1A1A1A1a1a1a1a1a1A1A1a1A1a1a1;
    address constant BOB = 0xB0B0b0B0B0B0B0b0B0B0B0b0b0b0b0B0b0b0B0B0;

    event OpFailed(uint256 index, uint8 discriminant);

    function setUp() public {
        // The golden vector pins token = 0xaaaa...; etch the mock there (the
        // same pattern autolift's vector tests use for pinned addresses).
        MockERC20 impl = new MockERC20();
        vm.etch(0xaAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa, address(impl).code);
        token = MockERC20(0xaAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa);
        router = new TokenBatchRouter();
        token.mint(address(router), 100_000);
        token.mint(ALICE, 1_000);
        vm.prank(ALICE);
        token.approve(address(router), 1_000);
    }

    function program() internal view returns (bytes memory) {
        return vm.parseBytes(vm.readFile("../vectors/reference.hex"));
    }

    /// The differential gate: the Rust-encoded golden program executes the
    /// documented effects on-chain.
    function test_golden_vector_executes() public {
        router.run(program());
        // transferMany x2 (1000 to ALICE, 2000 to BOB), transferFromMany
        // (7 ALICE->BOB), approveMany (uint64.max router->BOB), note.
        assertEq(token.balanceOf(ALICE), 1_000 + 1_000 - 7);
        assertEq(token.balanceOf(BOB), 2_000 + 7);
        assertEq(token.allowance(address(router), BOB), type(uint64).max);
        assertEq(router.lastTag(), 0x4242424242424242424242424242424242424242424242424242424242424242);
        assertEq(router.lastData(), "hello batch");
        assertTrue(router.lastFlag());
    }

    function test_malformed_reverts() public {
        bytes memory p = program();
        bytes memory truncated = slice(p, 0, p.length - 1);
        vm.expectRevert();
        router.run(truncated);
        // Corrupt the first op's discriminant (op stream starts after the
        // two 21-byte prefix sections).
        bytes memory bad = slice(p, 0, p.length);
        bad[42] = 0xff;
        vm.expectRevert("batchcalls: unknown discriminant");
        router.run(bad);
    }

    /// CONTINUE mode: a guard-failing op (amount == 0) is skipped while the
    /// rest of the batch applies.
    function test_continue_mode_skips_failures() public {
        bytes memory good = program();
        bytes memory p = bytes.concat(
            slice(good, 0, 42), // both prefix sections (1 token, 1 from)
            bytes.concat(
                bytes1(router.DISC_TRANSFERMANY()),
                bytes1(0), // token = prefix[0]
                bytes20(ALICE),
                bytes32(uint256(0)) // amount 0 -> guard fails
            ),
            slice(good, 42, good.length - 42) // the five original ops
        );
        vm.expectEmit(false, false, false, true);
        emit OpFailed(0, router.DISC_TRANSFERMANY());
        router.runContinue(p);
        assertEq(token.balanceOf(ALICE), 2_000 - 7);
        assertEq(token.balanceOf(BOB), 2_000 + 7);
    }

    function slice(bytes memory b, uint256 off, uint256 len) internal pure returns (bytes memory) {
        bytes memory out = new bytes(len);
        for (uint256 i; i < len; i++) out[i] = b[off + i];
        return out;
    }
}
