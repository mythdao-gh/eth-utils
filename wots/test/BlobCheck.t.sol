// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {Test} from "forge-std/Test.sol";
import {WotsC} from "../src/WotsC.sol";
import {WotsCAccount} from "../src/WotsCAccount.sol";

/// The JS signer's account-signature blob (61 words: leafIndex, nextPublicKey,
/// randomizer, 58 values) must decode with `WotsCAccount.decodeSignature`.
contract BlobCheckTest is Test {
    function testDecodeMatchesAbiEncode() public {
        WotsCAccount acc = new WotsCAccount(bytes32(uint256(1)), 0);
        WotsC.Signature memory sig;
        sig.randomizer = bytes16(0x11111111111111111111111111111111);
        for (uint256 i = 0; i < 58; i++) sig.values[i] = bytes16(uint128(0x02000000000000000000000000000000) + uint128(i));
        bytes32 next = bytes32(uint256(0xabcdef));
        bytes memory blob = abi.encode(uint64(5), next, sig);
        (uint64 li, bytes32 npk, WotsC.Signature memory d) = acc.decodeSignature(blob);
        assertEq(li, 5);
        assertEq(npk, next);
        assertEq(d.randomizer, sig.randomizer);
        assertEq(d.values[0], sig.values[0]);
        assertEq(d.values[57], sig.values[57]);
        assertEq(blob.length, 61 * 32);
    }
}
