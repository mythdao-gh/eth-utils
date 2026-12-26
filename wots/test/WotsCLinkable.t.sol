// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {WotsC} from "../src/WotsC.sol";
import {WotsCLinkable} from "../src/WotsCLinkable.sol";

/// End-to-end dependency-cycle link: `WotsCLinkable` at a known address is
/// initialized ONCE by a signature over (role, this, counterpart).
contract WotsCLinkableTest is Test {
    // signature over context 0x3b34dbec... (role "A->B", self 0xbEEF, counterpart 0xCaFe)
    bytes32 constant PUBLIC_KEY = 0x9d60352e64064cf9650c237274c9390c4f4839f7aa50c77a99853bc8eb9e32e0;
    bytes16 constant R = 0x7ebde5617ce52d603f57d626502d2763;
    address constant SELF = address(0xbEEF);
    address constant COUNTERPART = address(0xCaFe);
    bytes32 constant ROLE = "A->B";

    function _sig() internal pure returns (WotsC.Signature memory sig) {
        sig.randomizer = R;
        sig.values[0] = bytes16(0x050800d23ab91b478923439b0f780be4);
        sig.values[1] = bytes16(0x97ac2f8c941644e34f17ab4e3103fa24);
        sig.values[2] = bytes16(0x41ac91d326d9fd5803b883fdf65553e1);
        sig.values[3] = bytes16(0x09bfe2a4c603d0894c7d38761f0b0aac);
        sig.values[4] = bytes16(0x7c759040f80d68c1ec55513e7802070c);
        sig.values[5] = bytes16(0xcc5ef73ed77d74edbb3979323535901a);
        sig.values[6] = bytes16(0xea607e440b00260ce702031ce0b98f29);
        sig.values[7] = bytes16(0x9d12e4163f10a0d15583a98c9d634978);
        sig.values[8] = bytes16(0x25f38b61b4a20ea8e81f02bf8dbee215);
        sig.values[9] = bytes16(0x71bb36e9779e5576a2d3387c088b9c88);
        sig.values[10] = bytes16(0x10173663cf9db8a90f478ba88fa7e58a);
        sig.values[11] = bytes16(0xa6e868e321bc9da936bfd8ef68f6681b);
        sig.values[12] = bytes16(0xc5a7111616e590abcdda416e7e7fdd32);
        sig.values[13] = bytes16(0x06a4faac3bc08a4df09966c1136f4f00);
        sig.values[14] = bytes16(0xd9a3f01c63aa5a57364c564cd1fe889e);
        sig.values[15] = bytes16(0x0e883c583a1df3896b9cfc417bb9ea36);
        sig.values[16] = bytes16(0x4f0605a2d2e5947c7791cbd26d4c2930);
        sig.values[17] = bytes16(0xfecb2c1d01445d255aa1dced4bdfbb24);
        sig.values[18] = bytes16(0xc69f0eb7393dca2c0c861b529ccc0319);
        sig.values[19] = bytes16(0xbcb7e1c4fd2a3bc162ce5f7938ebd630);
        sig.values[20] = bytes16(0x8b025df507d2065d0238bce520debc41);
        sig.values[21] = bytes16(0x03e0fde57f83290d19a1e18f3a7769c1);
        sig.values[22] = bytes16(0x1b6c6282681e767d06341a0b513d30bd);
        sig.values[23] = bytes16(0xda4f6be6f463194e4631f3015d5382b4);
        sig.values[24] = bytes16(0x9853db5ce03e810e7738a409a00ae062);
        sig.values[25] = bytes16(0xdb77c6d57eba07c7845535bcb3eb49dc);
        sig.values[26] = bytes16(0x0101ed8212926777cef67b992c89fa42);
        sig.values[27] = bytes16(0x7c1410e50f078f036050bde82ae65100);
        sig.values[28] = bytes16(0xd061d558ce2c421e089e6d87de6dc58d);
        sig.values[29] = bytes16(0x49dbc7da847e018382902f46c0ae8e6a);
        sig.values[30] = bytes16(0x078fe04675092e7c7568665f80487eba);
        sig.values[31] = bytes16(0x09007cf0acd2b08d18514ce2d5a36e5a);
        sig.values[32] = bytes16(0xd4dc88b86d90495f7cdb76dbe71f7302);
        sig.values[33] = bytes16(0x5b7b0b11a53c2eeedb803a01a934d468);
        sig.values[34] = bytes16(0x6001d517502ebaa9b58f72c3dab6a8f6);
        sig.values[35] = bytes16(0xa21be624c75375740cbfb55320c63f2c);
        sig.values[36] = bytes16(0x726c4ededb89b9f9f441c06365c3eec4);
        sig.values[37] = bytes16(0x6d7ca9e38f1c22e662923900eca22973);
        sig.values[38] = bytes16(0x42991741303872acd8a66c3ea965e048);
        sig.values[39] = bytes16(0x6eea4f18dea6d358a970f8b492160002);
        sig.values[40] = bytes16(0xf11ff9e7ff4a2a11f43f6c8a188c4f90);
        sig.values[41] = bytes16(0x744fe838ac1a4c84ced5aaf1823fa511);
        sig.values[42] = bytes16(0xcde6f8efbfe1c4d6c24744daf109013b);
        sig.values[43] = bytes16(0x4657638492bba705ef4e5fed16af3c10);
        sig.values[44] = bytes16(0xc7943ebf1697534c92dd1d1cc298e14b);
        sig.values[45] = bytes16(0x563c93347590b7fef4b7fd0496eedca9);
        sig.values[46] = bytes16(0xd98dff0f0ebedece9927525c0106a8b3);
        sig.values[47] = bytes16(0xf2ddcd70709d87bad6b88650c6c7da2c);
        sig.values[48] = bytes16(0x8efc2b7449f27e407bc4fabe4e748965);
        sig.values[49] = bytes16(0x692df26c95cb8fc66844e1073f561707);
        sig.values[50] = bytes16(0x783fe0a6b4c4dce29d6300a6f1aa3138);
        sig.values[51] = bytes16(0xe09b60000d32292c298d9a8c549c1d9b);
        sig.values[52] = bytes16(0x6e9afa5f73329d382dcbfb34ec5a9e18);
        sig.values[53] = bytes16(0xed6cc15cd63eb3aa7715024ec53d6b18);
        sig.values[54] = bytes16(0x3be408d8df1db61e015e756b82d8f58c);
        sig.values[55] = bytes16(0xfe64eaaddb2ddd886f755808ee72e1ce);
        sig.values[56] = bytes16(0xd4fa416eaae8e36531e9f21c5f53e567);
        sig.values[57] = bytes16(0xc6e1f3efc058a3712314fb828c979a24);
    }

    function testLinkRegistersWithValidSignature() public {
        // Deploy the contract AT the address the signature commits to.
        vm.etch(SELF, address(new WotsCLinkable()).code);
        WotsCLinkable linkable = WotsCLinkable(SELF);
        assertFalse(linkable.isLinked());
        linkable.initializeLink(COUNTERPART, PUBLIC_KEY, _sig(), ROLE);
        assertTrue(linkable.isLinked());
        WotsCLinkable.Link memory l = linkable.link();
        assertEq(l.publicKey, PUBLIC_KEY);
        assertEq(l.counterpart, COUNTERPART);
        assertEq(l.role, ROLE);
        assertTrue(l.linked);
    }

    function testLinkCannotBeRegisteredTwice() public {
        vm.etch(SELF, address(new WotsCLinkable()).code);
        WotsCLinkable linkable = WotsCLinkable(SELF);
        linkable.initializeLink(COUNTERPART, PUBLIC_KEY, _sig(), ROLE);
        vm.expectRevert(WotsCLinkable.AlreadyLinked.selector);
        linkable.initializeLink(COUNTERPART, PUBLIC_KEY, _sig(), ROLE);
    }

    function testLinkSignatureForAnotherCounterpartIsRefused() public {
        // Deploy at the SAME address, but ask for a different counterpart: the
        // signed context no longer matches.
        vm.etch(SELF, address(new WotsCLinkable()).code);
        WotsCLinkable linkable = WotsCLinkable(SELF);
        vm.expectRevert(WotsCLinkable.LinkSignatureInvalid.selector);
        linkable.initializeLink(address(0x1234), PUBLIC_KEY, _sig(), ROLE);
    }

    function testLinkSignatureForAnotherRoleIsRefused() public {
        vm.etch(SELF, address(new WotsCLinkable()).code);
        WotsCLinkable linkable = WotsCLinkable(SELF);
        vm.expectRevert(WotsCLinkable.LinkSignatureInvalid.selector);
        linkable.initializeLink(COUNTERPART, PUBLIC_KEY, _sig(), "A->C");
    }

    function testLinkSignatureForAnotherContractIsRefused() public {
        // A different address: its context differs, so the same signature fails.
        address other = address(0xF00D);
        vm.etch(other, address(new WotsCLinkable()).code);
        vm.expectRevert(WotsCLinkable.LinkSignatureInvalid.selector);
        WotsCLinkable(other).initializeLink(COUNTERPART, PUBLIC_KEY, _sig(), ROLE);
    }

    function testLinkRefusesZeroCounterpart() public {
        vm.etch(SELF, address(new WotsCLinkable()).code);
        vm.expectRevert(WotsCLinkable.LinkCounterpartZero.selector);
        WotsCLinkable(SELF).initializeLink(address(0), PUBLIC_KEY, _sig(), ROLE);
    }
}
