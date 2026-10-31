// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {GuardedVaultBatchExec, IBatchVerifier} from "./GuardedVaultBatchExec.sol";

/// Guarded fixture consumer: the `release` op is guarded by `unlocked`
/// unless the batch arrived Steel-verified or proof-guarded.
contract GuardedVault is GuardedVaultBatchExec {
    bool public unlocked;
    uint256 public released;
    uint256 public touches;
    bytes32 public expectedCommitHash;

    function setUnlocked(bool v) external {
        unlocked = v;
    }

    function expectCommit(bytes calldata commit) external {
        expectedCommitHash = keccak256(commit);
    }

    function run(bytes calldata program) external {
        _runBatch(program);
    }

    function runSteel(bytes calldata programWithSuffix) external {
        _runBatchSteel(programWithSuffix);
    }

    function runProven(bytes calldata journal, bytes calldata proof, address verifier, bytes32 imageId) external {
        _runBatchProven(journal, proof, IBatchVerifier(verifier), imageId);
    }

    function _opRelease(address, uint256 amount) internal override {
        released += amount;
    }

    function _opTouch() internal override {
        touches += 1;
    }

    function _guardRelease(address, uint256) internal view override returns (bool) {
        return unlocked;
    }

    function _checkSteelCommit(bytes calldata commit) internal view override {
        require(keccak256(commit) == expectedCommitHash, "bad steel commit");
    }
}
