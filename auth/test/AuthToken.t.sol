// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {AuthCore} from "../src/AuthCore.sol";
import {AuthToken} from "../src/AuthToken.sol";
import {MockAuthToken} from "../src/mocks/MockAuthToken.sol";
import {Mock1271Signer} from "../src/mocks/Mock1271Signer.sol";

contract AuthTokenTest is Test {
    MockAuthToken token;
    Mock1271Signer contractSigner;

    uint256 signerKey = 0xA11CE;
    address signer;
    address bob = makeAddr("bob");
    bytes32 nonce = bytes32(uint256(0xdead));

    function setUp() public {
        token = new MockAuthToken();
        contractSigner = new Mock1271Signer();
        signer = vm.addr(signerKey);
        token.mint(signer, 10_000);
        token.mint(address(contractSigner), 5_000);
    }

    function structHashTWA(address from, address to, uint256 value, uint256 va, uint256 vb, bytes32 n)
        internal
        view
        returns (bytes32)
    {
        return keccak256(abi.encode(token.TRANSFER_AUTH_TYPEHASH(), from, to, value, va, vb, n));
    }

    function digest712(bytes32 structHash) internal view returns (bytes32) {
        return keccak256(abi.encodePacked("\x19\x01", token.domainSeparator(), structHash));
    }

    function sign(uint256 key, bytes32 digest) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, digest);
        return abi.encodePacked(r, s, v);
    }

    /// EOA path: ecrecover over the EIP-712 digest.
    function test_eoa_transfer_with_authorization() public {
        bytes32 sh = structHashTWA(signer, bob, 300, 0, type(uint256).max, nonce);
        bytes memory sig = sign(signerKey, digest712(sh));
        token.transferWithAuthorization(signer, bob, 300, 0, type(uint256).max, nonce, sig);
        assertEq(token.balanceOf(bob), 300);
        assertEq(token.authorizationState(signer, nonce), 1);
    }

    /// ERC-1271 path: a contract authorizer (the SLH-DSA/Safe shape).
    function test_1271_contract_signer() public {
        bytes32 sh = structHashTWA(address(contractSigner), bob, 700, 0, type(uint256).max, nonce);
        bytes32 digest = digest712(sh);
        contractSigner.accept(digest);
        // The "signature" is the mock's accepted digest — mirrors a raw-digest
        // smart-account sig passing through 1271 untouched.
        token.transferWithAuthorization(address(contractSigner), bob, 700, 0, type(uint256).max, nonce, abi.encodePacked(digest));
        assertEq(token.balanceOf(bob), 700);
    }

    function test_replay_reverts() public {
        bytes32 sh = structHashTWA(signer, bob, 300, 0, type(uint256).max, nonce);
        bytes memory sig = sign(signerKey, digest712(sh));
        token.transferWithAuthorization(signer, bob, 300, 0, type(uint256).max, nonce, sig);
        vm.expectRevert("auth: used or canceled");
        token.transferWithAuthorization(signer, bob, 300, 0, type(uint256).max, nonce, sig);
    }

    function test_window_bounds() public {
        // EIP-3009 semantics: strictly after validAfter, strictly before validBefore.
        bytes32 sh = structHashTWA(signer, bob, 300, 100, 200, nonce);
        bytes memory sig = sign(signerKey, digest712(sh));
        vm.warp(100);
        vm.expectRevert("auth: not yet valid");
        token.transferWithAuthorization(signer, bob, 300, 100, 200, nonce, sig);
        vm.warp(200);
        vm.expectRevert("auth: expired");
        token.transferWithAuthorization(signer, bob, 300, 100, 200, nonce, sig);
        vm.warp(150);
        token.transferWithAuthorization(signer, bob, 300, 100, 200, nonce, sig);
        assertEq(token.balanceOf(bob), 300);
    }

    function test_cancel_is_permanent() public {
        bytes32 sh = structHashTWA(signer, bob, 300, 0, type(uint256).max, nonce);
        bytes memory sig = sign(signerKey, digest712(sh));
        vm.prank(signer);
        vm.expectEmit(true, true, false, false);
        emit AuthCore.AuthorizationCanceled(signer, nonce);
        token.cancelAuthorization(nonce);
        assertEq(token.authorizationState(signer, nonce), 2);
        vm.expectRevert("auth: used or canceled");
        token.transferWithAuthorization(signer, bob, 300, 0, type(uint256).max, nonce, sig);
        // Cancel is keyed by (authorizer, nonce): bob's cancel touches only
        // bob's entry; the signer's stays canceled.
        vm.prank(bob);
        token.cancelAuthorization(nonce);
        assertEq(token.authorizationState(bob, nonce), 2);
        assertEq(token.authorizationState(signer, nonce), 2);
    }

    function test_bad_signature_reverts() public {
        bytes32 sh = structHashTWA(signer, bob, 300, 0, type(uint256).max, nonce);
        bytes memory sig = sign(0xB0B, digest712(sh)); // wrong key
        vm.expectRevert("auth: bad signature");
        token.transferWithAuthorization(signer, bob, 300, 0, type(uint256).max, nonce, sig);
    }

    function test_receive_payee_only() public {
        bytes32 sh = keccak256(
            abi.encode(token.RECEIVE_AUTH_TYPEHASH(), signer, bob, 300, uint256(0), type(uint256).max, nonce)
        );
        bytes memory sig = sign(signerKey, digest712(sh));
        vm.expectRevert("auth: caller is not the payee");
        token.receiveWithAuthorization(signer, bob, 300, 0, type(uint256).max, nonce, sig);
        vm.prank(bob);
        token.receiveWithAuthorization(signer, bob, 300, 0, type(uint256).max, nonce, sig);
        assertEq(token.balanceOf(bob), 300);
    }

    function test_approve_with_authorization() public {
        bytes32 sh = keccak256(
            abi.encode(token.APPROVE_AUTH_TYPEHASH(), signer, bob, uint256(500), uint256(0), type(uint256).max, nonce)
        );
        bytes memory sig = sign(signerKey, digest712(sh));
        token.approveWithAuthorization(signer, bob, 500, 0, type(uint256).max, nonce, sig);
        assertEq(token.allowance(signer, bob), 500);
        vm.prank(bob);
        token.transferFrom(signer, bob, 500);
        assertEq(token.balanceOf(bob), 500);
    }

    /// Cross-chain/domain separation: a signature for a different domain
    /// (different token name) must not verify.
    function test_domain_binding() public {
        bytes32 sh = structHashTWA(signer, bob, 300, 0, type(uint256).max, nonce);
        // Sign against a DIFFERENT domain separator.
        bytes32 otherDomain = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("OtherToken"),
                keccak256("1"),
                block.chainid,
                address(token)
            )
        );
        bytes memory sig = sign(signerKey, keccak256(abi.encodePacked("\x19\x01", otherDomain, sh)));
        vm.expectRevert("auth: bad signature");
        token.transferWithAuthorization(signer, bob, 300, 0, type(uint256).max, nonce, sig);
    }
}
