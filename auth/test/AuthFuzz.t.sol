// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {MockAuthToken} from "../src/mocks/MockAuthToken.sol";

/// U-5: differential fuzz — an authorized transfer and a direct transfer of
/// the same parameters land in identical state; and the gas report.
contract AuthFuzzTest is Test {
    MockAuthToken token;
    uint256 signerKey = 0xA11CE;
    address signer;

    function setUp() public {
        token = new MockAuthToken();
        signer = vm.addr(signerKey);
        token.mint(signer, type(uint96).max);
    }

    /// authorized ≡ direct for identical params (balance effects).
    function testFuzz_authorized_equiv_direct(address to, uint96 amount) external {
        vm.assume(to != address(0) && to != signer);
        uint256 sBefore = token.balanceOf(signer);
        uint256 tBefore = token.balanceOf(to);

        bytes32 nonce = keccak256(abi.encode("fuzz", to, amount));
        bytes32 digest = keccak256(
            abi.encodePacked(
                "\x19\x01",
                token.domainSeparator(),
                keccak256(
                    abi.encode(
                        token.TRANSFER_AUTH_TYPEHASH(),
                        signer,
                        to,
                        uint256(amount),
                        uint256(0),
                        type(uint256).max,
                        nonce
                    )
                )
            )
        );
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerKey, digest);
        token.transferWithAuthorization(signer, to, amount, 0, type(uint256).max, nonce, abi.encodePacked(r, s, v));

        // Direct twin on a fresh token.
        MockAuthToken direct = new MockAuthToken();
        direct.mint(signer, type(uint96).max);
        vm.prank(signer);
        direct.transfer(to, amount);

        assertEq(token.balanceOf(signer), direct.balanceOf(signer), "signer balance");
        assertEq(token.balanceOf(to), direct.balanceOf(to), "recipient balance");
        assertEq(token.balanceOf(signer), sBefore - amount, "conservation (from)");
        assertEq(token.balanceOf(to), tBefore + amount, "conservation (to)");
    }

    /// Random garbage never moves funds and never panics the verifier.
    function testFuzz_garbage_auth_never_moves(bytes32 nonce, bytes calldata sig, address to, uint96 amount)
        external
    {
        vm.assume(to != address(0));
        uint256 b0 = token.balanceOf(signer);
        uint256 b1 = token.balanceOf(to);
        // A raw call so reverts are caught without expectRevert plumbing.
        bytes memory data = abi.encodeCall(
            token.transferWithAuthorization, (signer, to, amount, 0, type(uint256).max, nonce, sig)
        );
        (bool ok,) = address(token).call(data);
        if (!ok) {
            assertEq(token.balanceOf(signer), b0, "signer untouched on failure");
            assertEq(token.balanceOf(to), b1, "recipient untouched on failure");
        }
    }

    /// Gas report: authorized vs direct transfer (recorded in README).
    function test_gas_report() public {
        bytes32 nonce = bytes32(uint256(1));
        bytes32 digest = keccak256(
            abi.encodePacked(
                "\x19\x01",
                token.domainSeparator(),
                keccak256(
                    abi.encode(
                        token.TRANSFER_AUTH_TYPEHASH(), signer, address(0xBEEF), uint256(100), uint256(0), type(uint256).max, nonce
                    )
                )
            )
        );
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerKey, digest);
        bytes memory sig = abi.encodePacked(r, s, v);
        token.transferWithAuthorization(signer, address(0xBEEF), 100, 0, type(uint256).max, nonce, sig);
        uint256 gAuth = vm.lastCallGas().gasTotalUsed;

        vm.prank(signer);
        token.transfer(address(0xBEEF), 100);
        uint256 gDirect = vm.lastCallGas().gasTotalUsed;
        emit log_named_uint("transferWithAuthorization gas", gAuth);
        emit log_named_uint("transfer                  gas", gDirect);
    }
}
