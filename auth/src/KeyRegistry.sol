// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AuthCore} from "./AuthCore.sol";

/// @title KeyRegistry — permissionless directory of an account's *encryption* keys.
///
/// This is a key directory, not a signature scheme. Contract signatures already
/// exist on this stack and stay authoritative: publishing, replacing, and
/// revoking a key is an AuthCore authorization (`SignatureChecker` →
/// ecrecover for EOAs, ERC-1271 for smart accounts), so a Sphinc SLH-DSA
/// wallet, a Safe, and a plain EOA all authorize exactly the same way.
///
/// ## Permissionless by design
///
/// There is **no admin**, **no verifier registry**, and **no key-kind
/// allowlist**. Anyone may publish any key bytes under any kind, and only the
/// account itself may publish for itself or revoke its own keys. That is the
/// whole authority model, and it is deliberate:
///
/// - The registry is a *bulletin board*, not a trust anchor. It records what an
///   account says its encryption keys are; readers decide what to encrypt to.
/// - **A key kind cannot be verified by the chain in general.** Encryption keys
///   have no chain-checkable possession property: the account does not hold the
///   private half, so there is nothing for the EVM to check. A verifier hook
///   would only ever cover the subset of kinds that happen to be checkable
///   while implying the rest are vetted — that implication is the hazard, so
///   the hook is absent.
/// - **Autoresearched key schemes are first-class.** Because kinds are
///   convention, not registry entries, a newly designed scheme can be published
///   and consumed the moment its naming convention is agreed — no admin action,
///   no upgrade, no gatekeeping.
/// - **Registering bogus keys is outside the threat model**, exactly as
///   publishing a bogus address is: an account lying about its own keys only
///   harms people who chose to encrypt to it.
///
/// ## Key kinds are scoped and pinned by convention
///
/// A kind name is a canonical string; its on-chain id is `keccak256(name)`.
/// Names carry their provenance and an exact pin, so two tools that agree on
/// the convention agree on the id without any shared registry:
///
/// | Origin            | Suffix          | Example                                     |
/// | ----------------- | --------------- | ------------------------------------------- |
/// | a standard        | `.std.<hash>`   | `ml-kem-768.std.nist.fips.203`              |
/// | a published paper | `.pub.<hash>`   | `my-scheme.pub.0x9f2c…`                     |
/// | autoresearch     | `.ar.<commit>`  | `cell-kem-ar.0x41ab…`                        |
///
/// The suffix is what makes a kind unambiguous and reproducible: the pin names
/// the exact revision of the standard, paper, or commit whose key encoding the
/// bytes follow. The registry does not parse or enforce the convention — it
/// only hashes the name — but `kindId` and the SDK helpers document it, and a
/// consumer that cares checks the pin itself.
///
/// ## Scopes
///
/// Every key names the traffic it serves (`scope`; `bytes32(0)` = the account
/// default). Scope is the addressable unit other layers build on: a group
/// conversation publishes a key under the conversation's scope, an inbox uses
/// the default, and so on. Superseding a key retires it atomically so a reader
/// that always takes the newest key never encrypts to a retired one.
abstract contract KeyRegistry is AuthCore {
    /// keccak256("PublishKey(bytes32 account,bytes32 keyHash,bytes32 kindId,bytes32 scope,bytes32 supersedes,uint256 validAfter,uint256 validBefore,bytes32 nonce)")
    bytes32 public constant PUBLISH_KEY_TYPEHASH = 0x5f5fa5d85251c5304524a79eb950cf8d62d05c022c978e01cde8c160bf32a0b0;
    /// keccak256("RevokeKey(bytes32 account,bytes32 keyHash,uint256 validAfter,uint256 validBefore,bytes32 nonce)")
    bytes32 public constant REVOKE_KEY_TYPEHASH = 0xf72140c0fb34a074cefa0476f181f5950115e784fd8c13191fcc5591f329e63a;

    /// @notice One published encryption key.
    struct Key {
        bytes pubkey; // kind-specific bytes; interpreted only by whoever speaks that kind
        bytes32 kindId; // keccak256(canonical kind name), e.g. keccak256("ml-kem-768.std.nist.fips.203")
        bytes32 scope; // traffic this key serves; bytes32(0) = account default
        bytes32 supersedes; // keyHash this replaced (0 = new)
        uint64 publishedAt;
        bool revoked;
    }

    /// account (address normalized to bytes32) => keyHash => key
    mapping(bytes32 account => mapping(bytes32 keyHash => Key)) private _keys;
    /// account => published key hashes, in publication order
    mapping(bytes32 account => bytes32[] keyHashes) private _accountKeys;

    event KeyPublished(
        bytes32 indexed account,
        bytes32 indexed kindId,
        bytes32 indexed keyHash,
        bytes32 scope,
        bytes32 supersedes
    );
    event KeyRevoked(bytes32 indexed account, bytes32 indexed kindId, bytes32 indexed keyHash);

    error NotTheAccount();
    error EmptyPublicKey();
    error EmptyKindId();
    error KeyNotFound();
    error KeyAlreadyRevoked();
    error KeyAlreadyPublished();

    // ----------------------------------------------------------------------- keys

    /// @notice Publish an encryption key for the calling account.
    /// @param kindId `keccak256(canonical kind name)` — see the naming convention above.
    /// @param pubkey The public key bytes for this kind (opaque to the registry).
    /// @param scope Traffic this key serves; `bytes32(0)` = the account default.
    /// @param supersedes A keyHash to retire atomically, or 0.
    /// @param validAfter Earliest chain time the authorization is valid.
    /// @param validBefore Latest chain time the authorization is valid.
    /// @param nonce Random 32-byte authorization nonce (never sequential).
    /// @param sig Account authorization (EOA ecrecover or contract ERC-1271).
    /// @return keyHash The identity of the published key: `keccak256(abi.encode(kindId, pubkey))`.
    function publishKey(
        bytes32 kindId,
        bytes calldata pubkey,
        bytes32 scope,
        bytes32 supersedes,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        bytes calldata sig
    ) external returns (bytes32 keyHash) {
        if (pubkey.length == 0) revert EmptyPublicKey();
        if (kindId == bytes32(0)) revert EmptyKindId();

        address account = msg.sender;
        bytes32 accountKey = _account(account);

        keyHash = keyIdOf(kindId, pubkey);
        if (_keys[accountKey][keyHash].publishedAt != 0) revert KeyAlreadyPublished();

        _authorize(
            account,
            keccak256(
                abi.encode(
                    PUBLISH_KEY_TYPEHASH, accountKey, keyHash, kindId, scope, supersedes, validAfter, validBefore, nonce
                )
            ),
            validAfter,
            validBefore,
            nonce,
            sig
        );

        if (supersedes != bytes32(0)) _revoke(accountKey, supersedes);

        _keys[accountKey][keyHash] = Key({
            pubkey: pubkey,
            kindId: kindId,
            scope: scope,
            supersedes: supersedes,
            publishedAt: uint64(block.timestamp),
            revoked: false
        });
        _accountKeys[accountKey].push(keyHash);
        emit KeyPublished(accountKey, kindId, keyHash, scope, supersedes);
    }

    /// @notice Revoke one of the caller's keys. No key material needed.
    function revokeKey(
        bytes32 keyHash,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        bytes calldata sig
    ) external {
        address account = msg.sender;
        bytes32 accountKey = _account(account);
        if (_keys[accountKey][keyHash].publishedAt == 0) revert KeyNotFound();

        _authorize(
            account,
            keccak256(abi.encode(REVOKE_KEY_TYPEHASH, accountKey, keyHash, validAfter, validBefore, nonce)),
            validAfter,
            validBefore,
            nonce,
            sig
        );
        _revoke(accountKey, keyHash);
    }

    // --------------------------------------------------------------------- views

    /// @notice The identity of a key: `keccak256(abi.encode(kindId, pubkey))`.
    function keyIdOf(bytes32 kindId, bytes memory pubkey) public pure returns (bytes32) {
        return keccak256(abi.encode(kindId, pubkey));
    }

    /// @notice `keccak256(kind name)` — the on-chain identifier of a key kind.
    function kindIdOf(string memory name) public pure returns (bytes32) {
        return keccak256(bytes(name));
    }

    /// @notice Read one key.
    function keyOf(address account, bytes32 keyHash) external view returns (Key memory) {
        return _keys[_account(account)][keyHash];
    }

    /// @notice Every keyHash the account ever published (revoked included).
    function keysOf(address account) external view returns (bytes32[] memory) {
        return _accountKeys[_account(account)];
    }

    /// @notice Whether the account currently vouches for this key.
    function isActiveKey(address account, bytes32 keyHash) public view returns (bool) {
        Key storage k = _keys[_account(account)][keyHash];
        return k.publishedAt != 0 && !k.revoked;
    }

    /// @notice Keys to encrypt to, newest first, optionally filtered by scope.
    ///
    /// Revoked and superseded keys are omitted, so `result[0]` is always safe to
    /// use. `scope == bytes32(0)` means "every scope"; pass a specific scope to
    /// select one traffic class.
    function recipientKeys(address account, bytes32 scope) external view returns (bytes32[] memory hashes) {
        bytes32 accountKey = _account(account);
        bytes32[] storage all = _accountKeys[accountKey];

        uint256 n = 0;
        for (uint256 i = 0; i < all.length; i++) {
            Key storage k = _keys[accountKey][all[i]];
            if (k.revoked) continue;
            if (scope != bytes32(0) && k.scope != scope) continue;
            n++;
        }

        hashes = new bytes32[](n);
        uint256 j = 0;
        for (uint256 i = all.length; i > 0; i--) {
            Key storage k = _keys[accountKey][all[i - 1]];
            if (k.revoked) continue;
            if (scope != bytes32(0) && k.scope != scope) continue;
            hashes[j++] = all[i - 1];
        }
        return hashes;
    }

    // ------------------------------------------------------------------- internal

    /// @dev Addresses are normalized to bytes32 so one key space can later serve
    ///      non-address principals without a migration.
    function _account(address account) internal pure returns (bytes32) {
        return bytes32(uint256(uint160(account)));
    }

    function _revoke(bytes32 accountKey, bytes32 keyHash) private {
        Key storage k = _keys[accountKey][keyHash];
        if (k.publishedAt == 0) revert KeyNotFound();
        if (k.revoked) revert KeyAlreadyRevoked();
        k.revoked = true;
        emit KeyRevoked(accountKey, k.kindId, keyHash);
    }
}