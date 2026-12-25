// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IAttestationVerifier} from "./IAttestationVerifier.sol";

/// @title AttestationHub — one generic registry of proven statements.
///
/// A single outer proof attests a *set* of statements. Each statement is a
/// (programId, statementDigest) pair: the program that produced the inner
/// proof, and the 32-byte digest of what it proved. The hub records the set
/// after one proof check, and consumer contracts (messaging, or anything else)
/// trust the hub rather than each embedding a proof system.
///
/// ## What the hub proves
///
/// `attest(batchDigest, statements, attestation)`:
/// 1. recomputes `batchDigest` from `statements` (sorted + deduplicated), so
///    the recorded set is exactly what the proved digest commits to — a
///    batcher cannot prove one set and register another;
/// 2. asks the configured `IAttestationVerifier` whether `attestation` proves
///    that digest;
/// 3. records every statement id as attested.
///
/// The outer proof backend is a configuration value (K-4 pattern): swapping
/// Ziren compact shrink for a leanVM stage-3 verifier is a constructor/owner
/// change, not a code change. Every statement is recorded once; re-attesting
/// is idempotent.
contract AttestationHub {
    /// @notice Domain tag for the batch set commitment.
    bytes32 public constant BATCH_DOMAIN = keccak256("mythdao.attest.batch.v1");

    /// @notice One statement: the backend program that proved it, and what it proved.
    struct Statement {
        bytes32 programId;
        bytes32 statementDigest;
    }

    /// @notice A recorded attestation.
    struct Record {
        bytes32 batchDigest;
        address attestor;
        uint64 timestamp;
        bool exists;
    }

    /// @notice Configured proof backend.
    IAttestationVerifier public verifier;

    /// @notice Permissionless attestation: anyone may submit a valid proof.
    ///         (A batcher submits; the hub itself does not care who.)
    ///
    /// The verifier can be changed by the owner (e.g. a new proof system);
    /// records stay valid because a statement id is a set of bytes the chain
    /// already committed to.
    address public owner;

    /// @notice statementId => record, where statementId = keccak256(abi.encode(programId, statementDigest))
    mapping(bytes32 => Record) private _records;
    /// @notice batchDigest => whether this set was ever accepted
    mapping(bytes32 => bool) private _batches;

    event StatementAttested(
        bytes32 indexed statementId,
        bytes32 indexed programId,
        bytes32 indexed statementDigest,
        bytes32 batchDigest,
        address attestor
    );
    event BatchAttested(bytes32 indexed batchDigest, uint256 count, address attestor);
    event VerifierChanged(address indexed previous, address indexed next);

    error NoVerifier();
    error EmptyStatements();
    error BatchDigestMismatch();
    error UnsupportedAttestation();
    error NotOwner();

    constructor(IAttestationVerifier verifier_) {
        verifier = verifier_;
        owner = msg.sender;
    }

    // --------------------------------------------------------------- writing

    /// @notice Attest a set of statements with one outer proof.
    /// @param batchDigest the digest the proof commits to; checked against
    ///        `batchDigestOf(statements)` so the recorded set is exactly the
    ///        proven one.
    /// @param statements the set the batcher claims the proof is about.
    /// @param attestation backend proof bytes (opaque to the hub).
    function attest(
        bytes32 batchDigest,
        Statement[] calldata statements,
        bytes calldata attestation
    ) external {
        if (address(verifier) == address(0)) revert NoVerifier();
        if (statements.length == 0) revert EmptyStatements();
        if (batchDigestOf(statements) != batchDigest) revert BatchDigestMismatch();
        if (!verifier.verify(batchDigest, attestation)) revert UnsupportedAttestation();

        if (!_batches[batchDigest]) {
            _batches[batchDigest] = true;
            emit BatchAttested(batchDigest, statements.length, msg.sender);
        }
        for (uint256 i = 0; i < statements.length; i++) {
            bytes32 id = statementId(statements[i]);
            if (_records[id].exists) continue;
            _records[id] = Record({
                batchDigest: batchDigest,
                attestor: msg.sender,
                timestamp: uint64(block.timestamp),
                exists: true
            });
            emit StatementAttested(
                id,
                statements[i].programId,
                statements[i].statementDigest,
                batchDigest,
                msg.sender
            );
        }
    }

    /// @notice Change the proof backend (owner only).
    function setVerifier(IAttestationVerifier next) external {
        if (msg.sender != owner) revert NotOwner();
        emit VerifierChanged(address(verifier), address(next));
        verifier = next;
    }

    // ---------------------------------------------------------------- reading

    /// @notice Is this statement attested?
    function isAttested(bytes32 programId, bytes32 statementDigest) external view returns (bool) {
        return _records[statementId2(programId, statementDigest)].exists;
    }

    /// @notice The record of a statement (zero record if not attested).
    function recordOf(bytes32 programId, bytes32 statementDigest) external view returns (Record memory) {
        return _records[statementId2(programId, statementDigest)];
    }

    /// @notice Whether a batch digest was ever accepted.
    function isBatchAttested(bytes32 batchDigest) external view returns (bool) {
        return _batches[batchDigest];
    }

    /// @notice The statement id for a (programId, statementDigest) pair.
    function statementId2(bytes32 programId, bytes32 statementDigest) public pure returns (bytes32) {
        return keccak256(abi.encode(programId, statementDigest));
    }

    /// @notice The statement id for a Statement.
    function statementId(Statement calldata s) public pure returns (bytes32) {
        return keccak256(abi.encode(s.programId, s.statementDigest));
    }

    /// @notice The canonical batch digest over a set of statements.
    ///
    /// `keccak256(abi.encode(BATCH_DOMAIN, sorted(unique(statementId))))`,
    /// where `sorted(unique(...))` is the ascending sorted, deduplicated array
    /// of 32-byte statement ids. Must match `AttestationBatch.digest` in TS
    /// and the Rust aggregator guest.
    function batchDigestOf(Statement[] calldata statements) public pure returns (bytes32) {
        uint256 n = statements.length;
        bytes32[] memory ids = new bytes32[](n);
        for (uint256 i = 0; i < n; i++) {
            ids[i] = keccak256(abi.encode(statements[i].programId, statements[i].statementDigest));
        }
        ids = _sortUnique(ids);
        return keccak256(abi.encode(BATCH_DOMAIN, ids));
    }

    /// @notice The canonical batch digest over raw statement ids (already
    ///         (programId, statementDigest) hashed); sorted and deduplicated here.
    function batchDigestOfIds(bytes32[] calldata ids) public pure returns (bytes32) {
        return keccak256(abi.encode(BATCH_DOMAIN, _sortUnique(ids)));
    }

    /// @dev Insertion sort; the sets are small (one batcher's window).
    function _sortUnique(bytes32[] memory ids) private pure returns (bytes32[] memory) {
        uint256 n = ids.length;
        for (uint256 i = 1; i < n; i++) {
            bytes32 key = ids[i];
            uint256 j = i;
            while (j > 0 && ids[j - 1] > key) {
                ids[j] = ids[j - 1];
                j--;
            }
            ids[j] = key;
        }
        uint256 m = 0;
        for (uint256 i = 0; i < n; i++) {
            if (m == 0 || ids[i] != ids[m - 1]) {
                ids[m] = ids[i];
                m++;
            }
        }
        bytes32[] memory out = new bytes32[](m);
        for (uint256 i = 0; i < m; i++) out[i] = ids[i];
        return out;
    }
}
