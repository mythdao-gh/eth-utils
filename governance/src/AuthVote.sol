// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title AuthVote — EIP-712 envelopes for signed votes and committee txs
/// @notice The `AuthCore` pattern (random 32-byte nonce, `validAfter`/
///         `validBefore` window, consume-once), with a scheme-uniform signature
///         check: `SignatureChecker`-style verification that accepts an EOA
///         `ecrecover` and an ERC-1271 smart account (and, through 1271, a
///         WOTS+C account or a floret host account).
///
///         This file is the **library** half: domain separator, struct hashes,
///         and the verification helper. Consumers (`Committee`,
///         `GovernanceExecutor`, `markets`) embed it and own the nonce state.
library AuthVote {
    /// @dev keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)")
    bytes32 internal constant DOMAIN_TYPEHASH =
        0x8b73c3c69bb8fe3d512ecc4cf759cc79239f7b179b0ffacaa9a75d522b39400f;

    /// @dev keccak256("VoteAuth(bytes32 proposalId,uint8 choice,uint256 amount,uint256 validAfter,uint256 validBefore,bytes32 nonce)")
    bytes32 internal constant VOTE_TYPEHASH =
        keccak256("VoteAuth(bytes32 proposalId,uint8 choice,uint256 amount,uint256 validAfter,uint256 validBefore,bytes32 nonce)");

    /// @dev keccak256("CommitteeTx(address committee,uint256 chainId,uint256 nonce,bytes32 callsHash)")
    bytes32 internal constant COMMITTEE_TX_TYPEHASH =
        keccak256("CommitteeTx(address committee,uint256 chainId,uint256 nonce,bytes32 callsHash)");

    struct VoteAuth {
        bytes32 proposalId;
        uint8 choice;
        uint256 amount;
        uint256 validAfter;
        uint256 validBefore;
        bytes32 nonce;
    }

    function domainSeparator(string memory name, string memory version, uint256 chainId, address verifyingContract)
        internal
        pure
        returns (bytes32)
    {
        return keccak256(
            abi.encode(DOMAIN_TYPEHASH, keccak256(bytes(name)), keccak256(bytes(version)), chainId, verifyingContract)
        );
    }

    function voteStructHash(VoteAuth memory v) internal pure returns (bytes32) {
        return keccak256(
            abi.encode(VOTE_TYPEHASH, v.proposalId, v.choice, v.amount, v.validAfter, v.validBefore, v.nonce)
        );
    }

    function digest(bytes32 domainSeparator_, bytes32 structHash) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator_, structHash));
    }

    function committeeTxStructHash(address committee, uint256 chainId, uint256 nonce, bytes32 callsHash)
        internal
        pure
        returns (bytes32)
    {
        return keccak256(abi.encode(COMMITTEE_TX_TYPEHASH, committee, chainId, nonce, callsHash));
    }

    /// @notice Signature-scheme-uniform verification: EOA (ecrecover) or
    ///         ERC-1271 contract (`isValidSignature` == 0x1626ba7e).
    /// @dev Mirrors OZ `SignatureChecker.isValidSignatureNow` without importing
    ///      OZ (the package is dependency-light by design).
    function isValidSignature(address signer, bytes32 hash, bytes memory signature) internal view returns (bool) {
        if (signer.code.length == 0) {
            return _isValidEOA(signer, hash, signature);
        }
        if (signature.length == 65 && _isValidEOA(signer, hash, signature)) {
            // A contract signer may still present a raw key if it happens to be
            // an EOA-shaped contract (rare); the 1271 path is authoritative.
        }
        return _isValidERC1271(signer, hash, signature);
    }

    function _isValidEOA(address signer, bytes32 hash, bytes memory signature) private pure returns (bool) {
        if (signature.length != 65) return false;
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly ("memory-safe") {
            r := mload(add(signature, 0x20))
            s := mload(add(signature, 0x40))
            v := byte(0, mload(add(signature, 0x60)))
        }
        if (v < 27) v += 27;
        address recovered = ecrecover(hash, v, r, s);
        return recovered != address(0) && recovered == signer;
    }

    function _isValidERC1271(address signer, bytes32 hash, bytes memory signature) private view returns (bool) {
        (bool ok, bytes memory ret) =
            signer.staticcall(abi.encodeWithSignature("isValidSignature(bytes32,bytes)", hash, signature));
        return ok && ret.length >= 32 && bytes4(ret) == bytes4(0x1626ba7e);
    }

    /// @notice Verify-and-consume a `VoteAuth` against `state` (nonce 0 unused,
    ///         1 used, 2 cancelled) — the `AuthCore` window/nonce semantics.
    ///         Reverts on not-yet-valid, expired, used/cancelled, bad signature.
    /// @dev `state` is the consumer's own nonce mapping, keyed by authorizer and
    ///      nonce, so the consumer owns the storage layout (ERC-7201).
    function consume(
        mapping(address => mapping(bytes32 => uint8)) storage state,
        address authorizer,
        VoteAuth memory v,
        bytes calldata sig,
        bytes32 domainSeparator_
    ) internal {
        require(block.timestamp > v.validAfter, "vote: not yet valid");
        require(block.timestamp < v.validBefore, "vote: expired");
        require(state[authorizer][v.nonce] == 0, "vote: used or canceled");
        state[authorizer][v.nonce] = 1;
        require(
            isValidSignature(authorizer, digest(domainSeparator_, voteStructHash(v)), sig),
            "vote: bad signature"
        );
    }

    /// @notice Cancel a nonce permanently (the authorizer only — consumers
    ///         expose this on `msg.sender`).
    function cancel(
        mapping(address => mapping(bytes32 => uint8)) storage state,
        address authorizer,
        bytes32 nonce
    ) internal {
        require(state[authorizer][nonce] == 0, "vote: used or canceled");
        state[authorizer][nonce] = 2;
    }

    function stateOf(
        mapping(address => mapping(bytes32 => uint8)) storage state,
        address authorizer,
        bytes32 nonce
    ) internal view returns (uint8) {
        return state[authorizer][nonce];
    }
}
