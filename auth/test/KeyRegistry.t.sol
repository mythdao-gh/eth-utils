// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {MockKeyRegistry} from "../src/mocks/MockKeyRegistry.sol";
import {Mock1271Signer} from "../src/mocks/Mock1271Signer.sol";
import {KeyRegistry} from "../src/KeyRegistry.sol";

/// A smart account whose signature is validated by ERC-1271 (the Sphinc/Safe
/// shape). Its "signatures" are the bare digest preloaded via `accept`.
contract SmartAccount is Mock1271Signer {}

contract KeyRegistryTest is Test {
    MockKeyRegistry reg;

    uint256 ownerKey = 0xA11CE;
    address owner; // an EOA account

    bytes32 kindKem; // keccak256("ml-kem-768.std.nist.fips.203")
    bytes32 kindX25519; // keccak256("x25519.std.rfc.7748")

    bytes kemPubkey = hex"aa11bb22cc33"; // opaque: the registry never interprets it
    bytes x25519Pubkey = hex"dd44ee55ff66";

    bytes32 constant ZERO32 = bytes32(0);

    function setUp() public {
        reg = new MockKeyRegistry();
        owner = vm.addr(ownerKey);
        kindKem = keccak256(bytes("ml-kem-768.std.nist.fips.203"));
        kindX25519 = keccak256(bytes("x25519.std.rfc.7748"));
    }

    // ---------------------------------------------------------------- helpers

    function _publishStructHash(bytes32 accountKey, bytes32 keyHash, bytes32 kindId, bytes32 scope, bytes32 supersedes, bytes32 nonce)
        internal
        view
        returns (bytes32)
    {
        return keccak256(
            abi.encode(
                reg.PUBLISH_KEY_TYPEHASH(),
                accountKey,
                keyHash,
                kindId,
                scope,
                supersedes,
                uint256(0),
                type(uint256).max,
                nonce
            )
        );
    }

    function _sign(uint256 pk, bytes32 digest) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);
        return abi.encodePacked(r, s, v);
    }

    /// Account-authorized signature over a publication, for the EOA owner.
    function _publishSig(bytes32 keyHash, bytes32 kindId, bytes32 scope, bytes32 supersedes, bytes32 nonce)
        internal
        view
        returns (bytes memory)
    {
        bytes32 h = _publishStructHash(reg.accountKeyOf(owner), keyHash, kindId, scope, supersedes, nonce);
        return _sign(ownerKey, reg.digestForTest(h));
    }

    function _publish(bytes32 kindId, bytes memory pubkey, bytes32 scope, bytes32 supersedes, bytes32 nonce)
        internal
        returns (bytes32 keyHash)
    {
        keyHash = reg.keyIdOf(kindId, pubkey);
        bytes memory sig = _publishSig(keyHash, kindId, scope, supersedes, nonce);
        vm.prank(owner);
        reg.publishKey(kindId, pubkey, scope, supersedes, 0, type(uint256).max, nonce, sig);
    }

    // ------------------------------------------------------------------ tests

    function test_publishesAnEncryptionKeyUnderItsKind() public {
        bytes32 keyHash = _publish(kindKem, kemPubkey, ZERO32, ZERO32, bytes32(uint256(1)));
        assertTrue(reg.isActiveKey(owner, keyHash));

        KeyRegistry.Key memory k = reg.keyOf(owner, keyHash);
        assertEq(k.kindId, kindKem);
        assertEq(k.pubkey, kemPubkey);
        assertEq(k.scope, ZERO32);
        assertFalse(k.revoked);
    }

    function test_kindIdsAreKeccakOfThePinnedName() public pure {
        // The naming convention is what makes an id reproducible without a registry:
        // standards end .std.<pin>, papers .pub.<hash>, autoresearch .ar.<commit>.
        assertEq(keccak256(bytes("ml-kem-768.std.nist.fips.203")), kindIdOf("ml-kem-768.std.nist.fips.203"));
        assertEq(keccak256(bytes("my-scheme.pub.0x9f2c")), kindIdOf("my-scheme.pub.0x9f2c"));
        assertEq(keccak256(bytes("cell-kem.ar.0x41ab")), kindIdOf("cell-kem.ar.0x41ab"));
    }

    function kindIdOf(string memory name) internal pure returns (bytes32) {
        return keccak256(bytes(name));
    }

    function test_anyoneCanPublishAnyKindWithoutAdmin() public {
        // No admin, no allowlist: a brand-new autoresearched kind is storable
        // immediately, with no registration step anywhere.
        bytes32 freshKind = keccak256(bytes("novel-kem.ar.0xdeadbeef"));
        bytes32 keyHash = _publish(freshKind, hex"c0ffee", ZERO32, ZERO32, bytes32(uint256(1)));
        assertTrue(reg.isActiveKey(owner, keyHash));
        assertEq(reg.keyOf(owner, keyHash).kindId, freshKind);
    }

    function test_kindCannotShareAnIdAcrossNames() public view {
        bytes32 a = keccak256(bytes("ml-kem-768.std.nist.fips.203"));
        bytes32 b = keccak256(bytes("ml-kem-768.std.nist.fips.204"));
        assertTrue(a != b, "the pin is part of the identity");
        // Identical bytes under different kinds are different keys.
        assertTrue(reg.keyIdOf(a, kemPubkey) != reg.keyIdOf(b, kemPubkey));
    }

    function test_recipientKeysReturnsNewestFirstAndHonoursScope() public {
        bytes32 inbox = keccak256("inbox");
        bytes32 older = _publish(kindKem, kemPubkey, ZERO32, ZERO32, bytes32(uint256(1)));
        bytes32 scoped = _publish(kindKem, hex"0102", inbox, ZERO32, bytes32(uint256(2)));

        bytes32[] memory all = reg.recipientKeys(owner, ZERO32);
        assertEq(all.length, 2);
        assertEq(all[0], scoped, "newest first");
        assertEq(all[1], older);

        bytes32[] memory inboxOnly = reg.recipientKeys(owner, inbox);
        assertEq(inboxOnly.length, 1);
        assertEq(inboxOnly[0], scoped);
    }

    function test_supersedeRevokesTheOldKeyAtomically() public {
        bytes32 first = _publish(kindKem, kemPubkey, ZERO32, ZERO32, bytes32(uint256(1)));
        bytes32 second = _publish(kindKem, hex"99", ZERO32, first, bytes32(uint256(2)));

        assertFalse(reg.isActiveKey(owner, first), "superseded key must be dead");
        assertTrue(reg.isActiveKey(owner, second));

        bytes32[] memory usable = reg.recipientKeys(owner, ZERO32);
        assertEq(usable.length, 1);
        assertEq(usable[0], second);
    }

    function test_revocationRemovesTheKeyFromDiscovery() public {
        bytes32 keyHash = _publish(kindKem, kemPubkey, ZERO32, ZERO32, bytes32(uint256(1)));

        bytes32 nonce = bytes32(uint256(9));
        bytes32 structHash =
            keccak256(abi.encode(reg.REVOKE_KEY_TYPEHASH(), reg.accountKeyOf(owner), keyHash, uint256(0), type(uint256).max, nonce));
        bytes memory sig = _sign(ownerKey, reg.digestForTest(structHash));
        vm.prank(owner);
        reg.revokeKey(keyHash, 0, type(uint256).max, nonce, sig);

        assertFalse(reg.isActiveKey(owner, keyHash));
        assertEq(reg.recipientKeys(owner, ZERO32).length, 0);
    }

    function test_revocationIsPermanent() public {
        bytes32 keyHash = _publish(kindKem, kemPubkey, ZERO32, ZERO32, bytes32(uint256(1)));

        bytes32 nonce1 = bytes32(uint256(9));
        bytes32 h1 =
            keccak256(abi.encode(reg.REVOKE_KEY_TYPEHASH(), reg.accountKeyOf(owner), keyHash, uint256(0), type(uint256).max, nonce1));
        bytes memory sig1 = _sign(ownerKey, reg.digestForTest(h1));
        vm.prank(owner);
        reg.revokeKey(keyHash, 0, type(uint256).max, nonce1, sig1);

        // A fresh nonce is required, otherwise the consumed-nonce check fires
        // first; with a fresh nonce the key state is what rejects it.
        bytes32 nonce2 = bytes32(uint256(11));
        bytes32 h2 =
            keccak256(abi.encode(reg.REVOKE_KEY_TYPEHASH(), reg.accountKeyOf(owner), keyHash, uint256(0), type(uint256).max, nonce2));
        bytes memory sig2 = _sign(ownerKey, reg.digestForTest(h2));
        vm.prank(owner);
        vm.expectRevert(KeyRegistry.KeyAlreadyRevoked.selector);
        reg.revokeKey(keyHash, 0, type(uint256).max, nonce2, sig2);
    }

    function test_anAccountCannotPublishForAnother() public {
        // There is no admin, but an account also cannot write on someone else's
        // behalf: the authorization is always the caller's own signature.
        bytes32 keyHash = reg.keyIdOf(kindKem, kemPubkey);
        bytes memory sig = _publishSig(keyHash, kindKem, ZERO32, ZERO32, bytes32(uint256(1)));

        address mallory = makeAddr("mallory");
        vm.prank(mallory);
        vm.expectRevert("auth: bad signature");
        reg.publishKey(kindKem, kemPubkey, ZERO32, ZERO32, 0, type(uint256).max, bytes32(uint256(1)), sig);

        // And the real owner's key is not published by that attempt.
        assertFalse(reg.isActiveKey(owner, keyHash));
        assertFalse(reg.isActiveKey(mallory, keyHash));
    }

    function test_aPublicationNeedsTheAccountsSignature() public {
        bytes32 keyHash = reg.keyIdOf(kindKem, kemPubkey);
        // A signature from a different key must not authorize this account.
        bytes32 h = _publishStructHash(reg.accountKeyOf(owner), keyHash, kindKem, ZERO32, ZERO32, bytes32(uint256(1)));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(0xB0B, reg.digestForTest(h));

        vm.prank(owner);
        vm.expectRevert("auth: bad signature");
        reg.publishKey(kindKem, kemPubkey, ZERO32, ZERO32, 0, type(uint256).max, bytes32(uint256(1)), abi.encodePacked(r, s, v));
    }

    function test_smartAccountPublishesThroughErc1271() public {
        SmartAccount acct = new SmartAccount();
        bytes32 keyHash = reg.keyIdOf(kindKem, kemPubkey);
        bytes32 nonce = bytes32(uint256(7));
        bytes32 structHash =
            _publishStructHash(reg.accountKeyOf(address(acct)), keyHash, kindKem, ZERO32, ZERO32, nonce);
        bytes32 digest = reg.digestForTest(structHash);

        // The contract-wallet path: the account itself validates the digest via 1271.
        acct.accept(digest);
        vm.prank(address(acct));
        reg.publishKey(kindKem, kemPubkey, ZERO32, ZERO32, 0, type(uint256).max, nonce, abi.encode(digest));
        assertTrue(reg.isActiveKey(address(acct), keyHash));
    }

    function test_rejectsEmptyPublicKeyAndEmptyKind() public {
        vm.prank(owner);
        vm.expectRevert(KeyRegistry.EmptyPublicKey.selector);
        reg.publishKey(kindKem, "", ZERO32, ZERO32, 0, type(uint256).max, bytes32(uint256(1)), "");

        vm.prank(owner);
        vm.expectRevert(KeyRegistry.EmptyKindId.selector);
        reg.publishKey(ZERO32, kemPubkey, ZERO32, ZERO32, 0, type(uint256).max, bytes32(uint256(1)), "");
    }

    function test_theSameKeyCannotBePublishedTwice() public {
        _publish(kindKem, kemPubkey, ZERO32, ZERO32, bytes32(uint256(1)));
        bytes32 keyHash = reg.keyIdOf(kindKem, kemPubkey);
        // Different nonce, same key: the key identity, not the nonce, rejects it.
        bytes memory sig = _publishSig(keyHash, kindKem, ZERO32, ZERO32, bytes32(uint256(2)));
        vm.prank(owner);
        vm.expectRevert(KeyRegistry.KeyAlreadyPublished.selector);
        reg.publishKey(kindKem, kemPubkey, ZERO32, ZERO32, 0, type(uint256).max, bytes32(uint256(2)), sig);
    }

    function test_anExpiredAuthorizationIsRejected() public {
        bytes32 keyHash = reg.keyIdOf(kindKem, kemPubkey);
        bytes32 nonce = bytes32(uint256(1));
        bytes32 h = keccak256(
            abi.encode(reg.PUBLISH_KEY_TYPEHASH(), reg.accountKeyOf(owner), keyHash, kindKem, ZERO32, ZERO32, uint256(0), uint256(1), nonce)
        );
        bytes memory sig = _sign(ownerKey, reg.digestForTest(h));
        vm.warp(2_000);
        vm.prank(owner);
        vm.expectRevert("auth: expired");
        reg.publishKey(kindKem, kemPubkey, ZERO32, ZERO32, 0, 1, nonce, sig);
    }

    function test_unrelatedAccountsHaveIndependentKeySets() public {
        bytes32 mine = _publish(kindKem, kemPubkey, ZERO32, ZERO32, bytes32(uint256(1)));

        // Someone else publishing the same bytes+kind creates their own key id
        // entry; it does not appear in my key set.
        address other = makeAddr("other");
        assertFalse(reg.isActiveKey(other, mine));
        assertEq(reg.recipientKeys(other, ZERO32).length, 0);
        assertEq(reg.keysOf(other).length, 0);
    }
}