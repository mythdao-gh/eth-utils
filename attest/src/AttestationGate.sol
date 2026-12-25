// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IAttestationVerifier} from "./IAttestationVerifier.sol";

/// @title AttestationGate — a base for consumer contracts that trust the hub.
///
/// A consumer (the messaging `GroupRegistry`, a vault, anything) inherits this
/// and calls `_requireAttested(...)`. The hub address and program id are
/// configuration: with a zero hub the check is skipped (today's behaviour),
/// which is the K-4 fail-open-to-committed-list pattern applied to attestations.
abstract contract AttestationGate {
    struct AttestationConfig {
        address hub;
        bytes32 programId;
    }

    AttestationConfig internal _attestation;

    event AttestationConfigChanged(address indexed hub, bytes32 indexed programId);

    error StatementNotAttested(bytes32 programId, bytes32 statementDigest);

    /// @notice Set (or clear, with hub=0) the attestation the gate requires.
    function _setAttestationConfig(address hub, bytes32 programId) internal {
        _attestation = AttestationConfig({hub: hub, programId: programId});
        emit AttestationConfigChanged(hub, programId);
    }

    /// @notice The configured attestation, if any.
    function attestationConfig() external view returns (AttestationConfig memory) {
        return _attestation;
    }

    /// @notice Revert unless `(programId, statementDigest)` is attested by the
    ///         configured hub. With no hub configured, the gate is open (the
    ///         deployment keeps its committed-list behaviour).
    function _requireAttested(bytes32 statementDigest) internal view {
        address hub = _attestation.hub;
        if (hub == address(0)) return;
        bytes32 programId = _attestation.programId;
        (bool ok, bytes memory ret) = hub.staticcall(
            abi.encodeWithSignature("isAttested(bytes32,bytes32)", programId, statementDigest)
        );
        if (!ok || ret.length < 32 || abi.decode(ret, (bool)) == false) {
            revert StatementNotAttested(programId, statementDigest);
        }
    }

    /// @notice Whether the gate is configured (a hub is set).
    function attestationRequired() external view returns (bool) {
        return _attestation.hub != address(0);
    }
}
