// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title IAttestationVerifier — the pluggable seam between the hub and a proof backend.
///
/// The hub knows only this interface. A backend (Ziren compact shrink, leanVM
/// stage-3, a future hash-based prover) deploys one of these and the hub is
/// configured with it. Everything is hash-based: no pairing or trusted setup
/// is assumed by this interface.
///
/// The verifier MUST:
/// - return true only when `attestation` proves the backend's program committed
///   exactly `batchDigest` (the 32-byte set commitment defined in
///   `AttestationHub`), and
/// - never mutate state (it is a `view`), so the hub can call it freely.
interface IAttestationVerifier {
    /// @param batchDigest `keccak256(abi.encode(BATCH_DOMAIN, sorted(unique(statementIds))))`
    ///        as computed by `AttestationHub.batchDigestOf`.
    /// @param attestation the backend's proof bytes, meaningful only to this verifier.
    /// @return ok true iff the proof is valid for this digest.
    function verify(bytes32 batchDigest, bytes calldata attestation) external view returns (bool ok);
}
