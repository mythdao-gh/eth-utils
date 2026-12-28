// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IAttestationVerifier} from "./IAttestationVerifier.sol";
import {Initializable7201} from "governance/Initializable7201.sol";
import {IGovernanceAuthority} from "governance/IGovernanceAuthority.sol";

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
contract AttestationHub is Initializable7201 {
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

    /// @dev ERC-7201 namespace for the hub's storage (a storage rewrite: the hub
    ///      is a core behind a GovernedProxy over the MultiBeacon id
    ///      `attest.AttestationHub`, so its state lives in namespaced slots).
    struct Layout {
        /// @notice Configured proof backend.
        IAttestationVerifier verifier;
        /// @notice Config gate: a governance authority (a GovernanceExecutor
        ///         via FutarchyStructure, or a Committee). address(0) = nobody.
        address authority;
        /// @notice bootstrap owner: may configure only while authority == 0
        address bootstrapOwner;
        /// @notice statementId => record, where statementId =
        ///         keccak256(abi.encode(programId, statementDigest))
        mapping(bytes32 => Record) records;
        /// @notice batchDigest => whether this set was ever accepted
        mapping(bytes32 => bool) batches;
    }

    /// @notice keccak256(abi.encode(uint256(keccak256("mythdao.attest.hub.v1")) - 1)) & ~0xff
    bytes32 private constant HUB_SLOT = 0x5b0eee2e291609a0ca6165fc72b3d3fbe7216a1200d3b356f06a536723775900;

    function _l() private pure returns (Layout storage l) {
        assembly ("memory-safe") {
            l.slot := HUB_SLOT
        }
    }

    /// @notice The configured proof backend.
    function verifier() external view returns (IAttestationVerifier) {
        return _l().verifier;
    }

    /// @notice The config gate (a governance authority; 0 while bootstrapping).
    function authority() external view returns (address) {
        return _l().authority;
    }

    /// @notice The bootstrap owner (0 once the gate is handed to an authority).
    function owner() external view returns (address) {
        return _owner();
    }

    function _owner() internal view returns (address) {
        Layout storage l = _l();
        return l.authority == address(0) ? l.bootstrapOwner : address(0);
    }

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /// @notice Initialize the hub through its proxy: the proof backend and the
    ///         bootstrap config owner (who hands the gate to an authority).
    function initialize(IAttestationVerifier verifier_, address owner_) external onlyInit {
        if (address(verifier_) == address(0)) revert NoVerifier();
        Layout storage l = _l();
        l.verifier = verifier_;
        l.bootstrapOwner = owner_ == address(0) ? msg.sender : owner_;
    }

    /// @notice Hand the config gate to a governance authority (owner only, once).
    function setAuthority(address next) external {
        if (msg.sender != _owner() || next == address(0)) revert NotOwner();
        _l().authority = next;
    }

    function _onlyConfig() private view {
        Layout storage l = _l();
        address a = l.authority;
        if (a == address(0)) {
            if (msg.sender != l.bootstrapOwner) revert NotOwner();
        } else {
            (bool ok, bytes memory ret) =
                a.staticcall(abi.encodeCall(IGovernanceAuthority.isAuthorized, (address(this), msg.sender, msg.sig, msg.data)));
            if (!ok || ret.length < 32 || !abi.decode(ret, (bool))) revert NotOwner();
        }
    }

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
        Layout storage l = _l();
        if (address(l.verifier) == address(0)) revert NoVerifier();
        if (statements.length == 0) revert EmptyStatements();
        if (batchDigestOf(statements) != batchDigest) revert BatchDigestMismatch();
        if (!l.verifier.verify(batchDigest, attestation)) revert UnsupportedAttestation();

        if (!l.batches[batchDigest]) {
            l.batches[batchDigest] = true;
            emit BatchAttested(batchDigest, statements.length, msg.sender);
        }
        for (uint256 i = 0; i < statements.length; i++) {
            bytes32 id = statementId(statements[i]);
            if (l.records[id].exists) continue;
            l.records[id] = Record({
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

    /// @notice Change the proof backend (config-gated: bootstrap owner, then the
    ///         governance authority).
    function setVerifier(IAttestationVerifier next) external {
        _onlyConfig();
        Layout storage l = _l();
        emit VerifierChanged(address(l.verifier), address(next));
        l.verifier = next;
    }

    // ---------------------------------------------------------------- reading

    /// @notice Is this statement attested?
    function isAttested(bytes32 programId, bytes32 statementDigest) external view returns (bool) {
        return _l().records[statementId2(programId, statementDigest)].exists;
    }

    /// @notice The record of a statement (zero record if not attested).
    function recordOf(bytes32 programId, bytes32 statementDigest) external view returns (Record memory) {
        return _l().records[statementId2(programId, statementDigest)];
    }

    /// @notice Whether a batch digest was ever accepted.
    function isBatchAttested(bytes32 batchDigest) external view returns (bool) {
        return _l().batches[batchDigest];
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
