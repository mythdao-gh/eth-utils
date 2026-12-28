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
    /// @dev ERC-7201 namespaced storage (G-7): the executor is a core behind a
    ///      GovernedProxy over the MultiBeacon id `flow.SteelFlowExecutor`, so the
    ///      former constructor immutables live in storage set by `initialize`.
    struct Layout {
        /// @notice Proof verifier (swapping it is authorization-critical: a
        ///         different verifier accepts different proofs).
        IFlowVerifier verifier;
        bytes32 imageId;
        /// @notice Config gate: a governance authority. address(0) = nobody.
        address authority;
        /// @notice bootstrap owner: may configure only while authority == 0
        address bootstrapOwner;
    }

    /// @notice ERC-7201 slot: keccak256(abi.encode(uint256(keccak256("mythdao.flow.executor.v1")) - 1)) & ~0xff
    bytes32 private constant EXECUTOR_SLOT = 0xc8a933b0f90b5227025a180f3a60216ffc3e581b9cb9683bdd45a80882c76c00;

    function _l() private pure returns (Layout storage l) {
        assembly ("memory-safe") {
            l.slot := EXECUTOR_SLOT
        }
    }

    error AlreadyInitialized();
    error NotOwner();

    /// @notice One-shot initializer (called atomically by the GovernedProxy ctor).
    function initialize(IFlowVerifier verifier_, bytes32 imageId_, address owner_) external {
        Layout storage l = _l();
        if (address(l.verifier) != address(0)) revert AlreadyInitialized();
        l.verifier = verifier_;
        l.imageId = imageId_;
        l.bootstrapOwner = owner_ == address(0) ? msg.sender : owner_;
    }

    function verifier() public view returns (IFlowVerifier) {
        return _l().verifier;
    }

    function imageId() public view returns (bytes32) {
        return _l().imageId;
    }

    function authority() external view returns (address) {
        return _l().authority;
    }

    function owner() external view returns (address) {
        Layout storage l = _l();
        return l.authority == address(0) ? l.bootstrapOwner : address(0);
    }

    function _onlyConfig() private view {
        Layout storage l = _l();
        address a = l.authority;
        if (a == address(0)) {
            if (msg.sender != l.bootstrapOwner) revert NotOwner();
        } else {
            (bool ok, bytes memory ret) = a.staticcall(
                abi.encodeWithSignature(
                    "isAuthorized(address,address,bytes4,bytes)", address(this), msg.sender, msg.sig, msg.data
                )
            );
            if (!ok || ret.length < 32 || !abi.decode(ret, (bool))) revert NotOwner();
        }
    }

    /// @notice Hand the config gate to a governance authority (owner only, once).
    function setAuthority(address next) external {
        Layout storage l = _l();
        if (msg.sender != l.bootstrapOwner || l.authority != address(0) || next == address(0)) revert NotOwner();
        l.authority = next;
    }

    /// @notice Rotate the proof backend (config-gated: bootstrap owner, then the
    ///         governance authority). Swapping the verifier accepts different
    ///         proofs, so this is never an unrestricted key after handover.
    function setVerifier(IFlowVerifier next) external {
        _onlyConfig();
        _l().verifier = next;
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
        Layout storage l = _l();
        l.verifier.verify(seal, l.imageId, sha256(journal));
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
