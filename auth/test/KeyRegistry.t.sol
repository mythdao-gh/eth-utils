// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {MockKeyRegistry} from "../src/mocks/MockKeyRegistry.sol";
import {MockKeyVerifier} from "../src/mocks/MockKeyVerifier.sol";
import {Mock1271Signer} from "../src/mocks/Mock1271Signer.sol";
import {KeyRegistry} from "../src/KeyRegistry.sol";

/// A smart account whose signature is validated by ERC-1271 (the Sphinc/Safe
/// shape). Its "signatures" are the bare digest preloaded via `accept`.
contract SmartAccount is Mock1271Signer {}

contract KeyRegistryTest is Test {
    MockKeyRegistry reg;
    MockKeyVerifier kemVerifier;

    uint256 ownerKey = 0xA11CE;
    address owner; // an EOA account

    bytes32 kindKem; // keccak256("ml-kem-768")
    bytes32 kindX25519; // keccak256("x25519")

    bytes kemPubkey = hex"aa11bb22cc33"; // opaque: only the kind's verifier interprets it
    bytes x25519Pubkey = hex"dd44ee55ff66";

    function setUp() public {
        reg = new MockKeyRegistry();
        kemVerifier = new MockKeyVerifier();
        owner = vm.addr(ownerKey);
        kindKem = reg.kindId("ml-kem-768");
        kindX25519 = reg.kindId("x25519");
        reg.registerKeyKind("ml-kem-768", address(kemVerifier));
    }

    // ---------------------------------------------------------------- helpers

    function _publishDigest(address account, bytes32 keyHash, bytes32 kind, bytes32 supersedes, bytes32 nonce)
        internal
        view
        returns (bytes32)
    {
        return keccak256(
            abi.encode(
                reg.PUBLISH_KEY_TYPEHASH(),
                account,
                keyHash,
                kind,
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

    function _eoaSig(address account, bytes32 keyHash, bytes32 kind, bytes32 supersedes, bytes32 nonce)
        internal
        view
        returns (bytes memory)
    {
        // AuthCore wraps the struct hash in the EIP-712 domain.
        bytes32 structHash = _publishDigest(account, keyHash, kind, supersedes, nonce);
        return _sign(ownerKey, reg.digestForTest(structHash));
    }

    function _publish(
        address account,
        bytes32 kind,
        bytes memory pubkey,
        bytes32 scope,
        bytes32 supersedes,
        bytes32 nonce
    ) internal returns (bytes32 keyHash) {
        keyHash = reg.keyIdOf(kind, pubkey);
        bytes memory sig = _eoaSig(account, keyHash, kind, supersedes, nonce);
        vm.prank(account); // must be the last call before the pranked target
        reg.publishKey(account, kind, pubkey, scope, supersedes, 0, type(uint256).max, nonce, sig);
    }

    // ------------------------------------------------------------------ tests

    function test_publishesAnEncryptionKeyUnderItsKind() public {
        bytes32 keyHash = _publish(owner, kindKem, kemPubkey, bytes32(0), bytes32(0), bytes32(uint256(1)));
        assertTrue(reg.isActiveKey(owner, keyHash));

        KeyRegistry.Key memory k = reg.keyOf(owner, keyHash);
        assertEq(k.kind, kindKem);
        assertEq(k.pubkey, kemPubkey);
        assertEq(k.scope, bytes32(0));
        assertFalse(k.revoked);
    }

    function test_keyKindsAreIdentifiedByKeccakOfName() public view {
        assertEq(kindKem, keccak256("ml-kem-768"));
        assertEq(reg.kindId("x25519"), keccak256("x25519"));
        // Distinct names are distinct kinds, even when the key bytes are identical.
        assertTrue(reg.keyIdOf(kindKem, kemPubkey) != reg.keyIdOf(kindX25519, kemPubkey));
    }

    function test_recipientKeysReturnsNewestFirstAndHonoursScope() public {
        bytes32 inbox = keccak256("inbox");
        bytes32 old_ = _publish(owner, kindKem, kemPubkey, bytes32(0), bytes32(0), bytes32(uint256(1)));
        bytes32 scoped = _publish(owner, kindKem, hex"0102", inbox, bytes32(0), bytes32(uint256(2)));

        bytes32[] memory all = reg.recipientKeys(owner, bytes32(0));
        assertEq(all.length, 2);
        assertEq(all[0], scoped, "newest first");
        assertEq(all[1], old_);

        bytes32[] memory inboxOnly = reg.recipientKeys(owner, inbox);
        assertEq(inboxOnly.length, 1);
        assertEq(inboxOnly[0], scoped);
    }

    function test_supersedeRevokesTheOldKeyAtomically() public {
        bytes32 first = _publish(owner, kindKem, kemPubkey, bytes32(0), bytes32(0), bytes32(uint256(1)));
        bytes32 second = _publish(owner, kindKem, hex"99", bytes32(0), first, bytes32(uint256(2)));

        assertFalse(reg.isActiveKey(owner, first), "superseded key must be dead");
        assertTrue(reg.isActiveKey(owner, second));

        bytes32[] memory usable = reg.recipientKeys(owner, bytes32(0));
        assertEq(usable.length, 1);
        assertEq(usable[0], second);
    }

    function test_revocationRemovesTheKeyFromDiscovery() public {
        bytes32 keyHash = _publish(owner, kindKem, kemPubkey, bytes32(0), bytes32(0), bytes32(uint256(1)));
        bytes32 nonce = bytes32(uint256(9));
        bytes32 structHash = keccak256(
            abi.encode(reg.REVOKE_KEY_TYPEHASH(), owner, keyHash, uint256(0), type(uint256).max, nonce)
        );
        bytes memory sig = _sign(ownerKey, reg.digestForTest(structHash));

        vm.prank(owner);
        reg.revokeKey(owner, keyHash, 0, type(uint256).max, nonce, sig);

        assertFalse(reg.isActiveKey(owner, keyHash));
        assertEq(reg.recipientKeys(owner, bytes32(0)).length, 0);

        // Revocation is permanent. A fresh nonce is required, otherwise the
        // consumed-nonce check fires first; with a fresh nonce the key state does.
        bytes32 nonce2 = bytes32(uint256(11));
        bytes32 structHash2 = keccak256(
            abi.encode(reg.REVOKE_KEY_TYPEHASH(), owner, keyHash, uint256(0), type(uint256).max, nonce2)
        );
        bytes memory sig2 = _sign(ownerKey, reg.digestForTest(structHash2));
        vm.prank(owner);
        vm.expectRevert(KeyRegistry.KeyAlreadyRevoked.selector);
        reg.revokeKey(owner, keyHash, 0, type(uint256).max, nonce2, sig2);
    }

    function test_onlyTheAccountCanPublishForItself() public {
        bytes32 keyHash = reg.keyIdOf(kindKem, kemPubkey);
        vm.prank(makeAddr("mallory"));
        vm.expectRevert("keys: not the account");
        reg.publishKey(owner, kindKem, kemPubkey, 0, 0, 0, type(uint256).max, bytes32(uint256(1)), "");
    }

    function test_aPublicationNeedsTheAccountsSignature() public {
        bytes32 keyHash = reg.keyIdOf(kindKem, kemPubkey);
        // Valid signature from a *different* key must not authorize this account.
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(0xB0B, reg.digestForTest(_publishDigest(owner, keyHash, kindKem, 0, bytes32(uint256(1)))));
        vm.prank(owner);
        vm.expectRevert("auth: bad signature");
        reg.publishKey(owner, kindKem, kemPubkey, 0, 0, 0, type(uint256).max, bytes32(uint256(1)), abi.encodePacked(r, s, v));
    }

    function test_smartAccountPublishesThroughErc1271() public {
        SmartAccount acct = new SmartAccount();
        bytes32 keyHash = reg.keyIdOf(kindKem, kemPubkey);
        bytes32 nonce = bytes32(uint256(7));
        bytes32 digest = reg.digestForTest(_publishDigest(address(acct), keyHash, kindKem, 0, nonce));

        // The contract-wallet path: the account itself validates the digest via 1271.
        acct.accept(digest);
        vm.prank(address(acct));
        reg.publishKey(
            address(acct), kindKem, kemPubkey, 0, 0, 0, type(uint256).max, nonce, abi.encode(digest)
        );
        assertTrue(reg.isActiveKey(address(acct), keyHash));
    }

    function test_unknownKindIsStillStorableButCannotProvePossession() public {
        // A kind with no registered verifier: storable (addressable) ...
        bytes32 keyHash = _publish(owner, kindX25519, x25519Pubkey, 0, 0, bytes32(uint256(1)));
        assertTrue(reg.isActiveKey(owner, keyHash));

        // ... but a possession claim is refused rather than silently accepted.
        vm.expectRevert(abi.encodeWithSelector(KeyRegistry.UnknownKeyKind.selector, kindX25519));
        reg.provePossession(owner, kindX25519, x25519Pubkey, hex"00");
    }

    function test_possessionIsDelegatedToTheKindsVerifier() public {
        bytes32 keyHash = _publish(owner, kindKem, kemPubkey, 0, 0, bytes32(uint256(1)));
        bytes32 digest = reg.possessionDigest(owner, kindKem);
        bytes memory good = kemVerifier.expectedProof(digest, kemPubkey);

        reg.provePossession(owner, kindKem, kemPubkey, good); // routed + accepted

        kemVerifier.setResult(false);
        vm.expectRevert(KeyRegistry.PossessionProofFailed.selector);
        reg.provePossession(owner, kindKem, kemPubkey, good);
    }

    function test_nonAdminCannotRegisterKeyKinds() public {
        vm.prank(makeAddr("mallory"));
        vm.expectRevert(KeyRegistry.NotKeyAdmin.selector);
        reg.registerKeyKind("x25519", address(kemVerifier));
    }

    function test_anAccountCanRefuseNewKeysOfAKind() public {
        vm.prank(owner);
        reg.disableKeyKind(kindKem);

        bytes32 keyHash = reg.keyIdOf(kindKem, kemPubkey);
        // Compute the signature BEFORE setting cheatcodes: `_eoaSig` makes an
        // external call, which would otherwise consume the pending prank/expect.
        bytes memory sig = _eoaSig(owner, keyHash, kindKem, 0, bytes32(uint256(1)));
        vm.prank(owner);
        vm.expectRevert(KeyRegistry.KindDisabledForAccount.selector);
        reg.publishKey(owner, kindKem, kemPubkey, 0, 0, 0, type(uint256).max, bytes32(uint256(1)), sig);
    }
}