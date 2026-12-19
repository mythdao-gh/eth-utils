// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice A pluggable verifier for ONE public-key kind.
///
/// Key kinds are identified on chain by `keccak256(kind)` where `kind` is the
/// canonical lowercase name (e.g. `keccak256("ecdsa-secp256k1")`). A verifier
/// answers a single question: does `signature` over `digest` belong to
/// `pubkey`, for the kind it was registered under?
///
/// The registry never interprets key bytes itself — it only hashes them for
/// identity and hands verification to the kind's verifier. That is what makes
/// key types pluggable without touching the account/registry logic.
interface IKeyVerifier {
    /// @notice Verify `signature` over `digest` for `pubkey`.
    /// @dev MUST NOT revert for malformed input; return false instead, so a
    ///      garbage signature can never brick a caller's loop.
    function verify(bytes32 digest, bytes calldata pubkey, bytes calldata signature)
        external
        view
        returns (bool);
}