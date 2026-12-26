// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {WotsC} from "../src/WotsC.sol";

/// The cross-language vectors (vectors/wots-c.json, emitted by the Rust
/// reference) must verify byte-for-byte in Solidity, and the same values must
/// be reproduced by the JS signer (js/test).
contract WotsCVectorsTest is Test {
    string internal constant VECTORS = "./vectors/wots-c.json";

    /// Parse a 16-byte hex value from a JSON string.
    function _b16(string memory hexStr) internal pure returns (bytes16 out) {
        bytes memory b = bytes(hexStr);
        require(b.length == 34, "expected 0x + 32 hex chars");
        uint128 v;
        for (uint256 i = 0; i < 32; i++) {
            uint8 c = uint8(b[2 + i]);
            uint8 nib = c <= 0x39 ? (c - 0x30) : ((c | 0x20) - 0x57);
            v = (v << 4) | nib;
        }
        out = bytes16(uint128(v));
    }

    function _sig(uint256 which) internal view returns (WotsC.Signature memory sig) {
        string memory j = vm.readFile(VECTORS);
        sig.randomizer = _b16(vm.parseJsonString(j, which == 0 ? ".randomizer" : ".secondRandomizer"));
        string memory arr = which == 0 ? ".values" : ".secondValues";
        for (uint256 i = 0; i < 58; i++) {
            sig.values[i] = _b16(vm.parseJsonString(j, string.concat(arr, "[", vm.toString(i), "]")));
        }
    }

    function testFixedDigestMatchesRust() public {
        string memory j = vm.readFile(VECTORS);
        bytes16 pp = _b16(vm.parseJsonString(j, ".publicParam"));
        bytes32 message = vm.parseJsonBytes32(j, ".message");
        bytes16 fixedR = _b16(vm.parseJsonString(j, ".fixedRandomizer"));
        bytes16 want = _b16(vm.parseJsonString(j, ".fixedDigest"));
        bytes16 got = WotsC.messageDigest(pp, 0, 3, message, fixedR, _scratch());
        assertEq(got, want, "message digest");
        assertEq(WotsC.isCodeword(got), false, "fixed digest is not a codeword");
    }

    function testChainStepMatchesRust() public {
        string memory j = vm.readFile(VECTORS);
        bytes16 pp = _b16(vm.parseJsonString(j, ".publicParam"));
        bytes16 start = _b16(vm.parseJsonString(j, ".chainStart"));
        bytes16 want = _b16(vm.parseJsonString(j, ".chain2"));
        // chain(pp, layer 0, e 3, index 5, from 0, steps 2, start): the step byte
        // is the position each step leaves (0, then 1).
        bytes16 c1 = _th2(pp, addressOfChain(3, 0), start, 5);
        bytes16 c2 = _th2(pp, addressOfChain(3, 1), c1, 5);
        assertEq(c2, want, "two chain steps");
    }

    function testVectorSignatureVerifies() public {
        string memory j = vm.readFile(VECTORS);
        bytes16 pp = _b16(vm.parseJsonString(j, ".publicParam"));
        bytes16 leaf = _b16(vm.parseJsonString(j, ".leaf"));
        bytes32 message = vm.parseJsonBytes32(j, ".message");
        WotsC.Signature memory sig = _sig(0);
        assertEq(sig.randomizer, _b16(vm.parseJsonString(j, ".randomizer")), "randomizer");
        assertEq(sig.values[0], _b16(vm.parseJsonString(j, ".values[0]")), "value0");
        assertTrue(WotsC.verify(pp, 0, 3, message, sig, leaf), "vector signature verifies");
        // Wrong message, wrong leaf, wrong key index: all false.
        assertFalse(WotsC.verify(pp, 0, 3, bytes32(uint256(message) ^ 1), sig, leaf), "wrong message");
        assertFalse(WotsC.verify(pp, 0, 3, message, sig, bytes16(uint128(leaf) ^ 1)), "wrong leaf");
        assertFalse(WotsC.verify(pp, 0, 4, message, sig, leaf), "wrong key index");
    }

    function testSecondVectorVerifies() public {
        string memory j = vm.readFile(VECTORS);
        bytes16 pp = _b16(vm.parseJsonString(j, ".secondPublicParam"));
        bytes16 leaf = _b16(vm.parseJsonString(j, ".secondLeaf"));
        bytes32 message = vm.parseJsonBytes32(j, ".secondMessage");
        WotsC.Signature memory sig = _sig(1);
        assertEq(sig.randomizer, _b16(vm.parseJsonString(j, ".secondRandomizer")), "randomizer");
        assertTrue(WotsC.verify(pp, 0, 7, message, sig, leaf), "second vector verifies");
        assertFalse(WotsC.verify(pp, 0, 7, bytes32(uint256(message) ^ 1), sig, leaf), "wrong message");
    }

    function testPackUnpack() public pure {
        bytes16 pp = bytes16(bytes4(0x11223344));
        bytes16 leaf = bytes16(bytes4(0x55667788));
        bytes32 pk = WotsC.packPublicKey(pp, leaf);
        (bytes16 pp2, bytes16 leaf2) = WotsC.unpackPublicKey(pk);
        assertEq(pp2, pp);
        assertEq(leaf2, leaf);
    }

    function testGasVerify() public {
        string memory j = vm.readFile(VECTORS);
        bytes16 pp = _b16(vm.parseJsonString(j, ".publicParam"));
        bytes16 leaf = _b16(vm.parseJsonString(j, ".leaf"));
        bytes32 message = vm.parseJsonBytes32(j, ".message");
        WotsC.Signature memory sig = _sig(0);
        uint256 g0 = gasleft();
        bool ok = WotsC.verify(pp, 0, 3, message, sig, leaf);
        uint256 used = g0 - gasleft();
        assertTrue(ok);
        emit log_named_uint("WotsC.verify gas", used);
    }

    // ---- helpers mirroring WotsC's private pieces (only for the chain test) ----

    function _scratch() internal pure returns (uint256 ptr) {
        assembly ("memory-safe") {
            ptr := mload(0x40)
        }
    }

    function addressOfChain(uint32 e, uint8 step) internal pure returns (bytes16) {
        return WotsC.addressOf(WotsC.TWEAK_CHAIN, 0, e, step);
    }

    function _th2(bytes16 pp, bytes16 a, bytes16 value, uint256 index) internal pure returns (bytes16 out) {
        uint256 ptr = _scratch();
        bytes16 le = WotsC.le16(index);
        assembly ("memory-safe") {
            mstore(ptr, pp)
            mstore(add(ptr, 0x10), a)
            mstore(add(ptr, 0x20), value)
            mstore(add(ptr, 0x30), le)
            out := and(keccak256(ptr, 0x40), 0xffffffffffffffffffffffffffffffff00000000000000000000000000000000)
        }
    }
}
