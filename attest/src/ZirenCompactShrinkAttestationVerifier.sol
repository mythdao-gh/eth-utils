// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IAttestationVerifier} from "./IAttestationVerifier.sol";

/// @notice The Ziren compact-shrink terminal's verify entrypoint as measured
///         on chain in the K-1 work: `verify(programVKey, wire, outputDigest)`.
interface IZirenCompactShrinkTerminal {
    function verify(
        bytes32 programVKey,
        bytes calldata wire,
        bytes32 outputDigest
    ) external view returns (bool);
}

/// @title ZirenCompactShrinkAttestationVerifier — a hash-based backend for the hub.
///
/// The outer aggregator proof is a Ziren compact shrink (WHIR/Keccak-256,
/// no pairing, no trusted setup). The aggregator guest commits one 32-byte
/// value — the `batchDigest` — with `commit_slice`, so Ziren's public-values
/// digest for the outer proof is `sha256(batchDigest)` (the guest commits raw
/// bytes, not a bincode-prefixed value; see the guest's `commit_slice`).
///
/// The adapter maps the hub's `batchDigest` to that public-values digest and
/// calls the already-measured terminal. `programVKey` is the *aggregator*
/// guest's verifying key (distinct from any inner program's).
contract ZirenCompactShrinkAttestationVerifier is IAttestationVerifier {
    IZirenCompactShrinkTerminal public immutable terminal;
    /// @notice Verifying key of the aggregator guest ELF.
    bytes32 public immutable programVKey;

    constructor(IZirenCompactShrinkTerminal terminal_, bytes32 programVKey_) {
        terminal = terminal_;
        programVKey = programVKey_;
    }

    /// @inheritdoc IAttestationVerifier
    /// @param batchDigest the hub's set commitment (32 bytes).
    /// @param attestation the compact-shrink packet (`wire`), including its
    ///        mode byte and version header.
    function verify(bytes32 batchDigest, bytes calldata attestation) external view returns (bool) {
        // Ziren's public-values digest is sha256 over the committed buffer.
        // The aggregator guest commits the 32 raw bytes of the batch digest
        // with `commit_slice`, so the digest is sha256(batchDigest).
        bytes32 outputDigest = sha256(abi.encodePacked(batchDigest));
        return terminal.verify(programVKey, attestation, outputDigest);
    }
}
