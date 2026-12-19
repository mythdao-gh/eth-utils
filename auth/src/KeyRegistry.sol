// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AuthCore} from "./AuthCore.sol";
import {IKeyVerifier} from "./IKeyVerifier.sol";

/// @title KeyRegistry — alternate *encryption* public keys for an Ethereum account.
///
/// This is a key directory, not a signature scheme. Contract signatures already
/// exist on this stack and stay authoritative: publishing, replacing, and
/// revoking a key is an AuthCore authorization (`SignatureChecker` →
/// ecrecover for EOAs, ERC-1271 for smart accounts), so a Sphinc SLH-DSA
/// wallet, a Safe, and a plain EOA all authorize exactly the same way with no
/// per-key-type signature path.
///
/// The keys stored here are keys *others use to encrypt to this account* —
/// hybrid PQ KEM, X25519, whatever the kind names. Two consequences shape the
/// design:
///
/// - **The account cannot prove possession**, because it does not hold the
///   private half; the holder of the private key does (some other device, or a
///   peer). So authorization is ownership (AuthCore), and possession proof is
///   optional and delegated to the key kind's verifier.
/// - **Key kinds are pluggable** and identified by `keccak256(kind)`. The
///   registry never interprets key bytes; it hashes them for identity and
///   offers a per-kind verifier hook for kinds where possession is checkable.
///
/// Use `recipientKeys(account)` to discover where to encrypt to someone; prefer
/// the newest key, and treat revocation as immediate.
abstract contract KeyRegistry is AuthCore {
    /// keccak256("PublishKey(bytes32 account,bytes32 keyHash,bytes32 kind,bytes32 supersedes,uint256 validAfter,uint256 validBefore,bytes32 nonce)")
    bytes32 public constant PUBLISH_KEY_TYPEHASH = 0xc41ecee17a67962446b2ed2cffb31c0dec88fe1aaafeaa43da65f8e62d594f0b;
    /// keccak256("RevokeKey(bytes32 account,bytes32 keyHash,uint256 validAfter,uint256 validBefore,bytes32 nonce)")
    bytes32 public constant REVOKE_KEY_TYPEHASH = 0xf72140c0fb34a074cefa0476f181f5950115e784fd8c13191fcc5591f329e63a;

    /// @notice Where the account's incoming encryption traffic should be aimed.
    ///
    /// Scope is encoded in the tag so a tool can request exactly the traffic it
    /// needs (a group key for a conversation, an inbox key for direct messages,
    /// or `bytes32(0)` for the account's default). It exists because it is the
    /// natural extension point for the group-messaging layer: a key scoped to a
    /// conversation is the addressable unit an MLS-style group would publish.
    struct Key {
        bytes pubkey; // kind-specific public key bytes; only its verifier interprets them
        bytes32 kind; // keccak256(canonical kind name)
        bytes32 scope; // traffic this key serves; bytes32(0) = account default
        bytes32 supersedes; // keyHash this replaced (0 = new)
        uint64 publishedAt;
        bool revoked;
    }

    struct Verifier {
        address impl;
        bool active;
    }

    address public immutable keyAdmin;

    mapping(bytes32 account => mapping(bytes32 keyHash => Key)) private _keys;
    mapping(bytes32 account => bytes32[] keyHashes) private _accountKeys;
    mapping(bytes32 account => mapping(bytes32 kind => bool)) public keyKindDisabled;
    mapping(bytes32 kind => Verifier) public verifiers;

    event KeyKindVerifierSet(bytes32 indexed kind, address impl);
    event KeyKindVerifierRetired(bytes32 indexed kind);
    event KeyPublished(
        bytes32 indexed account, bytes32 indexed kind, bytes32 indexed keyHash, bytes32 scope, bytes32 supersedes
    );
    event KeyRevoked(bytes32 indexed account, bytes32 indexed kind, bytes32 indexed keyHash);
    event KeyKindDisabledForAccount(bytes32 indexed account, bytes32 indexed kind);

    error NotKeyAdmin();
    error UnknownKeyKind(bytes32 kind);
    error KindDisabledForAccount();
    error EmptyPublicKey();
    error KeyNotFound();
    error KeyAlreadyRevoked();
    error KeyAlreadyPublished();
    error PossessionProofFailed();

    constructor() {
        keyAdmin = msg.sender;
    }

    modifier onlyKeyAdmin() {
        if (msg.sender != keyAdmin) revert NotKeyAdmin();
        _;
    }

    // ------------------------------------------------------------------ verifiers

    /// @notice Register (or replace) the possession verifier for `keccak256(name)`.
    /// @dev Purely additive: kinds with no verifier are still storable and
    ///      discoverable, they simply cannot make a possession claim.
    function registerKeyKind(string calldata name, address impl) external onlyKeyAdmin {
        bytes32 kind = keccak256(bytes(name));
        verifiers[kind] = Verifier({impl: impl, active: true});
        emit KeyKindVerifierSet(kind, impl);
    }

    /// @notice Retire a kind's verifier (keys remain, possession claims stop).
    function retireKeyKind(bytes32 kind) external onlyKeyAdmin {
        verifiers[kind].active = false;
        emit KeyKindVerifierRetired(kind);
    }

    /// @notice `keccak256(kind)` — the pluggable key-type identifier.
    function kindId(string memory name) public pure returns (bytes32) {
        return keccak256(bytes(name));
    }

    // ----------------------------------------------------------------------- keys

    /// @notice Publish an encryption key for `account`, authorized by `account`.
    /// @param account The account this key serves; must equal `msg.sender`.
    /// @param kind `kindId(name)` of the key type.
    /// @param pubkey The public key bytes for this kind.
    /// @param scope Traffic this key serves; `bytes32(0)` = the account default.
    /// @param supersedes A keyHash to retire atomically, or 0.
    /// @param validAfter / @param validBefore EIP-3009-style authorization window.
    /// @param nonce Random 32-byte authorization nonce (never sequential).
    /// @param sig Account authorization (EOA ecrecover or contract ERC-1271).
    function publishKey(
        address account,
        bytes32 kind,
        bytes calldata pubkey,
        bytes32 scope,
        bytes32 supersedes,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        bytes calldata sig
    ) external returns (bytes32 keyHash) {
        require(account == msg.sender, "keys: not the account");
        if (keyKindDisabled[_account(account)][kind]) revert KindDisabledForAccount();
        if (pubkey.length == 0) revert EmptyPublicKey();

        keyHash = keyIdOf(kind, pubkey);
        if (_keys[_account(account)][keyHash].publishedAt != 0) revert KeyAlreadyPublished();

        _authorize(
            account,
            keccak256(abi.encode(PUBLISH_KEY_TYPEHASH, account, keyHash, kind, supersedes, validAfter, validBefore, nonce)),
            validAfter,
            validBefore,
            nonce,
            sig
        );

        if (supersedes != bytes32(0)) _revoke(_account(account), supersedes);

        _keys[_account(account)][keyHash] = Key({
            pubkey: pubkey,
            kind: kind,
            scope: scope,
            supersedes: supersedes,
            publishedAt: uint64(block.timestamp),  // safe: unix seconds
            revoked: false
        });
        _accountKeys[_account(account)].push(keyHash);
        emit KeyPublished(_account(account), kind, keyHash, scope, supersedes);
    }

    /// @notice Revoke one of `account`'s keys, authorized by `account`.
    function revokeKey(
        address account,
        bytes32 keyHash,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        bytes calldata sig
    ) external {
        require(account == msg.sender, "keys: not the account");
        if (_keys[_account(account)][keyHash].publishedAt == 0) revert KeyNotFound();
        _authorize(
            account,
            keccak256(abi.encode(REVOKE_KEY_TYPEHASH, account, keyHash, validAfter, validBefore, nonce)),
            validAfter,
            validBefore,
            nonce,
            sig
        );
        _revoke(_account(account), keyHash);
    }

    /// @notice Stop accepting new keys of `kind` for `account`. Revocation still works.
    function disableKeyKind(bytes32 kind) external {
        keyKindDisabled[_account(msg.sender)][kind] = true;
        emit KeyKindDisabledForAccount(_account(msg.sender), kind);
    }

    // -------------------------------------------------------------- possession

    /// @notice Claim that a specific key's holder demonstrated possession.
    ///
    /// Optional by design: for an encryption key the account usually does not
    /// hold the private half, so this is owned by whoever does. It routes to the
    /// kind's verifier so each key type defines what "possession" means.
    function provePossession(address account, bytes32 kind, bytes calldata pubkey, bytes calldata proof) external {
        bytes32 accountKey = _account(account);
        if (!_isActiveKey(accountKey, keyIdOf(kind, pubkey))) revert KeyNotFound();
        Verifier memory v = verifiers[kind];
        if (!v.active) revert UnknownKeyKind(kind);
        if (!IKeyVerifier(v.impl).verify(_possessionDigest(accountKey, kind), pubkey, proof)) {
            revert PossessionProofFailed();
        }
    }

    // --------------------------------------------------------------------- views

    /// @notice The identity of a key: keccak256(kind ‖ pubkey).
    function keyIdOf(bytes32 kind, bytes memory pubkey) public pure returns (bytes32) {
        return keccak256(abi.encode(kind, pubkey));
    }

    /// @notice Read a key.
    function keyOf(address account, bytes32 keyHash) external view returns (Key memory) {
        return _keys[_account(account)][keyHash];
    }

    /// @notice Every keyHash the account ever published (revoked included).
    function keysOf(address account) external view returns (bytes32[] memory) {
        return _accountKeys[_account(account)];
    }

    /// @notice Whether the account currently vouches for this key.
    function isActiveKey(address account, bytes32 keyHash) public view returns (bool) {
        return _isActiveKey(_account(account), keyHash);
    }

    function _isActiveKey(bytes32 accountKey, bytes32 keyHash) internal view returns (bool) {
        Key storage k = _keys[accountKey][keyHash];
        return k.publishedAt != 0 && !k.revoked;
    }

    /// @notice Keys others should encrypt to, newest first, optionally filtered by scope.
    ///
    /// Superseded and revoked keys are omitted, so a caller can encrypt to
    /// `result[0]` without checking dates. `scope == bytes32(0)` means "any scope".
    function recipientKeys(address account, bytes32 scope) external view returns (bytes32[] memory hashes) {
        bytes32[] storage all = _accountKeys[_account(account)];
        uint256 n = 0;
        for (uint256 i = 0; i < all.length; i++) {
            Key storage k = _keys[_account(account)][all[i]];
            if (k.revoked) continue;
            if (scope != bytes32(0) && k.scope != scope) continue;
            n++;
        }
        hashes = new bytes32[](n);
        uint256 j = 0;
        for (uint256 i = all.length; i > 0; i--) {
            Key storage k = _keys[_account(account)][all[i - 1]];
            if (k.revoked) continue;
            if (scope != bytes32(0) && k.scope != scope) continue;
            hashes[j++] = all[i - 1];
        }
        return hashes;
    }

    // -------------------------------------------------------------------- digests

    function possessionDigest(address account, bytes32 kind) external view returns (bytes32) {
        return _possessionDigest(_account(account), kind);
    }

    // ------------------------------------------------------------------- internal

    /// @dev Addresses are normalized to a bytes32 so one mapping space serves
    ///      addresses now and other account identifiers (e.g. a future
    ///      non-address principal) without a migration.
    function _account(address account) internal pure returns (bytes32) {
        return bytes32(uint256(uint160(account)));
    }

    function _revoke(bytes32 accountKey, bytes32 keyHash) private {
        Key storage k = _keys[accountKey][keyHash];
        if (k.publishedAt == 0) revert KeyNotFound();
        if (k.revoked) revert KeyAlreadyRevoked();
        k.revoked = true;
        emit KeyRevoked(accountKey, k.kind, keyHash);
    }

    function _possessionDigest(bytes32 accountKey, bytes32 kind) internal view returns (bytes32) {
        bytes32 structHash = keccak256(abi.encode(keccak256("KeyPossession(bytes32 account,bytes32 kind)"), accountKey, kind));
        return _authDigest(structHash);
    }
}