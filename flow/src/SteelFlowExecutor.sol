// SPDX-License-Identifier: CC0-1.0
pragma solidity ^0.8.24;

interface IFlowVerifier {
    function verify(bytes calldata seal, bytes32 imageId, bytes32 journalDigest) external view;
}

/**
 * SteelFlowExecutor: the Steel path for GKE1-I flows. A guest (risc0)
 * runs the deflate computation — flow-inflate's deflate_steps — off-chain
 * and commits the journaled calls; this contract verifies ONE proof over
 * the journal digest and executes the journaled calls atomically. The
 * journal binds: sourceHash (the reviewed, signed document) → the exact
 * deflated (to, data, value) program, so the executed effects provably
 * correspond to what the user reviewed.
 *
 * Journal layout: abi.encode(bytes32 sourceHash, address[] tos,
 * bytes[] datas, uint256[] values). Digest: sha256(journal) — matching
 * the batchcalls/risc0 journal convention.
 */
contract SteelFlowExecutor {
    IFlowVerifier public immutable verifier;
    bytes32 public immutable imageId;

    constructor(IFlowVerifier verifier_, bytes32 imageId_) {
        verifier = verifier_;
        imageId = imageId_;
    }

    /// The journal the guest commits.
    function encodeJournal(
        bytes32 sourceHash,
        address[] memory tos,
        bytes[] memory datas,
        uint256[] memory values
    ) public pure returns (bytes memory) {
        return abi.encode(sourceHash, tos, datas, values);
    }

    function executeProven(bytes calldata journal, bytes calldata seal) external payable returns (bytes[] memory results) {
        verifier.verify(seal, imageId, sha256(journal));
        (, address[] memory tos, bytes[] memory datas, uint256[] memory values) =
            abi.decode(journal, (bytes32, address[], bytes[], uint256[]));
        require(tos.length == datas.length && datas.length == values.length, "journal length mismatch");
        results = new bytes[](tos.length);
        for (uint256 i = 0; i < tos.length; i++) {
            (bool ok, bytes memory ret) = tos[i].call{value: values[i]}(datas[i]);
            if (!ok) {
                assembly {
                    revert(add(ret, 32), mload(ret))
                }
            }
            results[i] = ret;
        }
    }
}
