// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {GuardedVault} from "../src/guarded/GuardedVault.sol";

contract MockBatchVerifier {
    bytes32 public expectedDigest;
    bytes32 public expectedImage;

    function expect(bytes32 digest, bytes32 imageId) external {
        expectedDigest = digest;
        expectedImage = imageId;
    }

    function verify(bytes calldata proof, bytes32 imageId, bytes32 journalDigest) external view {
        require(proof.length == 1 && proof[0] == 0x01, "bad proof");
        require(imageId == expectedImage, "bad imageId");
        require(journalDigest == expectedDigest, "bad digest");
    }
}

contract GuardedTest is Test {
    GuardedVault vault;
    MockBatchVerifier verifier;

    /// A fixed 96-byte fake Steel commitment (the vault's hook checks the
    /// hash, not the semantics — Steel verification is the consumer's hook).
    function commit() internal pure returns (bytes memory c) {
        c = new bytes(96);
        for (uint256 i; i < 96; i++) c[i] = bytes1(uint8(0x5e));
    }

    function setUp() public {
        vault = new GuardedVault();
        verifier = new MockBatchVerifier();
        vault.expectCommit(commit());
    }

    function program() internal view returns (bytes memory) {
        return vm.parseBytes(vm.readFile("../vectors/guarded.hex"));
    }

    function journal() internal view returns (bytes memory) {
        return bytes.concat(program(), commit());
    }

    /// Unguarded path: the inline guard runs and reverts when locked.
    function test_unguarded_respects_guard() public {
        vm.expectRevert("batchcalls: guard release");
        vault.run(program());
        vault.setUnlocked(true);
        vault.run(program());
        assertEq(vault.released(), 500);
        assertEq(vault.touches(), 1);
    }

    /// Steel-guarded path: the commitment checks once, the guard is skipped.
    function test_steel_skips_guard() public {
        vault.runSteel(journal()); // still locked — guard skipped
        assertEq(vault.released(), 500);
        assertEq(vault.touches(), 1);
    }

    /// A wrong commitment reverts before any op executes.
    function test_bad_commit_reverts() public {
        bytes memory bad = journal();
        bad[bad.length - 1] = 0xff;
        vm.expectRevert("bad steel commit");
        vault.runSteel(bad);
    }

    /// Proof-guarded path: one proof over sha256(journal) authorizes the
    /// whole batch (digest covers the Steel suffix).
    function test_proven_skips_guard() public {
        bytes memory j = journal();
        bytes32 imageId = bytes32(uint256(7));
        verifier.expect(sha256(j), imageId);
        vault.runProven(j, hex"01", address(verifier), imageId);
        assertEq(vault.released(), 500);
        assertEq(vault.touches(), 1);
    }

    /// A proof over a different journal digest fails verification.
    function test_proven_digest_mismatch_reverts() public {
        bytes memory j = journal();
        verifier.expect(sha256(bytes.concat(j, "x")), bytes32(uint256(7)));
        vm.expectRevert("bad digest");
        vault.runProven(j, hex"01", address(verifier), bytes32(uint256(7)));
    }
}
