// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {WotsC} from "../src/WotsC.sol";
import {WotsCAccount} from "../src/WotsCAccount.sol";

/// Stateful WOTS+C signer: each signature rotates the key to the next, and a
/// reused leaf index is refused. Three keys (11.., 22.., 33.. seeds) sign
/// messages 0x01.., 0x02.., 0x03.. in a chain; each signature pins the next.
contract WotsCAccountTest is Test {
    bytes32 constant PK_0 = 0xda8f05f361e111d9aa7cec134464b38c398db8ee04bb6231183adc3e2aa467bf;
    bytes32 constant PK_1 = 0xd12be393a91563c785515c692ba7480f79b3f90aa065595f56291e830b03e5cf;
    bytes32 constant PK_2 = 0x1630a648c698117fb84cbb5504c319dbe02d8483fd0261fa6e307a380c57e198;
    bytes16 constant R_0 = 0x3d35e8ea8b9c909b10ca7e39a16519dd;
    bytes16 constant R_1 = 0x1700befa8fa0eade965c7be0a0bdcfc9;
    bytes16 constant R_2 = 0xbb30e6d380460a9225099a766dbb2898;
    bytes32 constant MSG_0 = 0x0101010101010101010101010101010101010101010101010101010101010101;
    bytes32 constant MSG_1 = 0x0202020202020202020202020202020202020202020202020202020202020202;
    bytes32 constant MSG_2 = 0x0303030303030303030303030303030303030303030303030303030303030303;

    function sig0() internal pure returns (WotsC.Signature memory sig) {
        sig.randomizer = R_0;
        sig.values[0] = bytes16(0xba1dc2b7e695b332e105737de0530d6f);
        sig.values[1] = bytes16(0x207e0785b32323cab558e443b40dd3a9);
        sig.values[2] = bytes16(0xc5cbcc4b609b6443a1258a506091f5a0);
        sig.values[3] = bytes16(0x4bc1071e13071b79bf1955838f4e08a1);
        sig.values[4] = bytes16(0xdaeae71dd788d5e3bcc9a4b88176070f);
        sig.values[5] = bytes16(0xc68ede0bcc36439ee2b492dc6d1d196f);
        sig.values[6] = bytes16(0x7db52eae0ea763f139a694ff4e5ae1c5);
        sig.values[7] = bytes16(0xed1071ae18637103b0eeb7c0603e170a);
        sig.values[8] = bytes16(0x7190fc0564f3a78e8599c2a999422bc0);
        sig.values[9] = bytes16(0xb6ef2f613810ed6451e6a6b1c6573572);
        sig.values[10] = bytes16(0xe71712066948a639c03c3820a7977aed);
        sig.values[11] = bytes16(0xcd4c74d34db7203e44dc607de7a20b82);
        sig.values[12] = bytes16(0xc6cdbbc7dc67f44376f892f987ea2531);
        sig.values[13] = bytes16(0x177e805fc3759c8bc81e8e4814ac663d);
        sig.values[14] = bytes16(0x9fb0cb7ba15b6d3ad45868cd461575ff);
        sig.values[15] = bytes16(0xa664416c20b3f04fa1d76517745fd7b5);
        sig.values[16] = bytes16(0xf58c84bf74cfa57191ba38479dfa8af8);
        sig.values[17] = bytes16(0x342011582ab9ec8042758fcda9b765ac);
        sig.values[18] = bytes16(0x7841223d35a4ce89ba96439795265302);
        sig.values[19] = bytes16(0x4519f66a187f0f584ed371feafb34300);
        sig.values[20] = bytes16(0xe090eb456e0e375131d8ca668817f3fc);
        sig.values[21] = bytes16(0x292a4051c9587119c33ed64f89fcdcec);
        sig.values[22] = bytes16(0x6b221d579a3eb88969c1d1d115bd7eeb);
        sig.values[23] = bytes16(0xb092a0f9561b588214ebcaae78a54aa1);
        sig.values[24] = bytes16(0x963db185461b04e419a75989c2b71a46);
        sig.values[25] = bytes16(0xdfe6f5c55455217d69a2a91af7602d3f);
        sig.values[26] = bytes16(0x7433e1812d95043a9edfdc1e36c02bc8);
        sig.values[27] = bytes16(0xcee72030aeda17792fd87e7f84879a54);
        sig.values[28] = bytes16(0x952404e3626967d0b10bf586e69332da);
        sig.values[29] = bytes16(0x48be26e353679cdcdb09e93cf3bc2f05);
        sig.values[30] = bytes16(0x0ce5633039d2777e603c520d414c852f);
        sig.values[31] = bytes16(0x978a530e8db93cb024fe543c4a07e9bc);
        sig.values[32] = bytes16(0x5352668f6bfb83d46df02177b525e32a);
        sig.values[33] = bytes16(0xef5dbed63772670a68ad4757e618f6f0);
        sig.values[34] = bytes16(0x2c4b7d3faa601472978ec30bd8ba6247);
        sig.values[35] = bytes16(0xe35d6e8aa13022459185289fc839ed15);
        sig.values[36] = bytes16(0x501720e234d0acebe0d3306577365007);
        sig.values[37] = bytes16(0xfb486bfc2ad5e718c31697b8d50f4b03);
        sig.values[38] = bytes16(0xfbc23c5d8a6e855653df1eb7bc73e076);
        sig.values[39] = bytes16(0xe1a6be63f9b6344f9b71d66d54e7f432);
        sig.values[40] = bytes16(0x13d237345d7b39fc22e4ec16b9670cc3);
        sig.values[41] = bytes16(0x5d8b8d68af8ce0626387dde75ffee070);
        sig.values[42] = bytes16(0x1c2eef430fbbc8f8222b11bdec9b4aaf);
        sig.values[43] = bytes16(0xd8fd9bae66751c0e7d4425a1c7dd657a);
        sig.values[44] = bytes16(0x595dc63c7a5a417ef5f6a09d6d807a7a);
        sig.values[45] = bytes16(0x481526c8313f1603911693a6b69f771f);
        sig.values[46] = bytes16(0xd8b2ca9c28b21016d926f94532f5b358);
        sig.values[47] = bytes16(0x0d30d6ad8b109bcbbb413e975f7a639e);
        sig.values[48] = bytes16(0x65494c07c16cf240ffb75d45d032ecbe);
        sig.values[49] = bytes16(0x335acf8c4de2da96ad65bd8471dff554);
        sig.values[50] = bytes16(0xf4044e334a9667927db51670509ff837);
        sig.values[51] = bytes16(0x35bcc0df6f8db90e3c2248629c39a715);
        sig.values[52] = bytes16(0x4a658cf52864ad343d8ce910ae9cf6d7);
        sig.values[53] = bytes16(0x49d0b2ca17502400653980dc0538fb92);
        sig.values[54] = bytes16(0xa10ce352c594a55816e3a4fd4573af93);
        sig.values[55] = bytes16(0x2649f4ca851d688c8092c9ef6b0862ad);
        sig.values[56] = bytes16(0xacc3823daff92003a5ec75e1064f48de);
        sig.values[57] = bytes16(0x76c57af3b508b5457eb564599eccb693);
    }

    function sig1() internal pure returns (WotsC.Signature memory sig) {
        sig.randomizer = R_1;
        sig.values[0] = bytes16(0x816f62305f986cf53de5eb07d7a8fefb);
        sig.values[1] = bytes16(0xbad0e1066d7ebf0bd192d380b0e25a05);
        sig.values[2] = bytes16(0x881bd2f1c37b7841d8cf3ea9b897635e);
        sig.values[3] = bytes16(0x7c8ab8e2a1b54f3b0ca859d1aad79a3e);
        sig.values[4] = bytes16(0xa20ea4388320b5f0d408c89e1b6e99c4);
        sig.values[5] = bytes16(0x89ff47c925d7b41f366c9b8f8ef83310);
        sig.values[6] = bytes16(0x74bc7b384ddcf07c1788016f898c8135);
        sig.values[7] = bytes16(0x12e1c4163db2886157a6e76c3f640b04);
        sig.values[8] = bytes16(0x3bec4d0dc6fe0d47857256772a59086b);
        sig.values[9] = bytes16(0x53995d76b146809557343ecbcfc33355);
        sig.values[10] = bytes16(0x6d408467a7a6ae2512ac751468e059d6);
        sig.values[11] = bytes16(0x39acb3f668f16593a0bc492cc95b4235);
        sig.values[12] = bytes16(0x558282112eda9c0b4bd0683732a571db);
        sig.values[13] = bytes16(0x2233372a8ad3b0b7bbbe939290a8cca5);
        sig.values[14] = bytes16(0xa358ecea73deec5b504a707910d10253);
        sig.values[15] = bytes16(0x73ea02716dd305b1573f4215388c919f);
        sig.values[16] = bytes16(0xa1aae07f2f1acaf4da7921d30d4beda6);
        sig.values[17] = bytes16(0x1a380acd1d71dee7e185800db666c0df);
        sig.values[18] = bytes16(0xf58c7b9d70054e64cb5a3cb2db30838e);
        sig.values[19] = bytes16(0xe0ba0e949d4aeffb109e87b1245806bd);
        sig.values[20] = bytes16(0x2a90c6b96e0dd0caefcff1f06dae9bd6);
        sig.values[21] = bytes16(0x57a15fc277b5a0a311c42eb3349e4eb1);
        sig.values[22] = bytes16(0x2c364e530d52c2bd1193c63d5bd785c3);
        sig.values[23] = bytes16(0xf244ef2568d2a2561e19f937209d2a51);
        sig.values[24] = bytes16(0x1c15f04e1d3b51ff12f12e142ba58ff3);
        sig.values[25] = bytes16(0xa48366803759c492ed3b06f3b3fa2917);
        sig.values[26] = bytes16(0x42f6bfda2d2d67ff9eaa07f379f418f2);
        sig.values[27] = bytes16(0xfa7a766e175f1e84cc6870383e24f5d7);
        sig.values[28] = bytes16(0x0867422b1f33a6f7d4c55f95dbddc5ca);
        sig.values[29] = bytes16(0x3a69b238557ddfc7b49ecfe8551d56eb);
        sig.values[30] = bytes16(0x270638f8f0bf9469d36e3fda69df3d3b);
        sig.values[31] = bytes16(0x89fbc48d35cd9e5fa012b4c1c1aad578);
        sig.values[32] = bytes16(0x863d20bc9d628b6c718576545f19e354);
        sig.values[33] = bytes16(0x7dd5b6d7e576527ad85230d2f899b32b);
        sig.values[34] = bytes16(0x407b7b164f241c79e54f9f8738514f1d);
        sig.values[35] = bytes16(0xd1b7719c8aa54dab04d6521f944377a2);
        sig.values[36] = bytes16(0xb6631afe03eab1d0ab18130cb98dae9b);
        sig.values[37] = bytes16(0x8164080363b8a3c61459e82362b9ae45);
        sig.values[38] = bytes16(0xb791c17aad2b5abea1eb42fbca82ee06);
        sig.values[39] = bytes16(0xf8cc5b37f8918e99d81c9d32fca1ad9b);
        sig.values[40] = bytes16(0xc942ae0f88b8306bb241a149ece1ea88);
        sig.values[41] = bytes16(0x5765022025465fc2d9b95690666b2284);
        sig.values[42] = bytes16(0x25d272f84f014c350e758f2ba7ba5046);
        sig.values[43] = bytes16(0x99fa88c7f987b6909cf3fe1161267073);
        sig.values[44] = bytes16(0x8801a6953f3708fd74059755ca68bd26);
        sig.values[45] = bytes16(0xf88344085c35109d817c6ee29e544f6e);
        sig.values[46] = bytes16(0x50d51bdfc615233cbcebc35c008b914a);
        sig.values[47] = bytes16(0x9fb1228bebce22c928e7b22f803ee1c5);
        sig.values[48] = bytes16(0xb0492f88e19a375a0b048a38ebdfab10);
        sig.values[49] = bytes16(0xe646d579665792a6eabc26958d3e03a6);
        sig.values[50] = bytes16(0x56d65d6e8be083f6962ce5a0abf802d7);
        sig.values[51] = bytes16(0x9c22ac51a3f766cc3e6891b9f1e91ec1);
        sig.values[52] = bytes16(0x06d18c7b4013d0dfe476808fcf0e99db);
        sig.values[53] = bytes16(0xde4d17dcbc49a38a6bfeda778d8e6da2);
        sig.values[54] = bytes16(0xb3bc4d2638f3e5c342471ff5a07804cf);
        sig.values[55] = bytes16(0x9fab2e46b9e55dbf5eb387dc69ef1f42);
        sig.values[56] = bytes16(0x114bb196d8d9c7a746af4b7c0183d84d);
        sig.values[57] = bytes16(0x6c43c048ee23b09ba061db26b584eaed);
    }

    function sig2() internal pure returns (WotsC.Signature memory sig) {
        sig.randomizer = R_2;
        sig.values[0] = bytes16(0xbc58fc3ad455e30d44f0fe53fcf87a75);
        sig.values[1] = bytes16(0x61a23136dd798ce661cfce971b6451ef);
        sig.values[2] = bytes16(0x3ffe3a168cb0b7e06918ab983e15c0de);
        sig.values[3] = bytes16(0xb199ef1d9179523a20a0680144e96116);
        sig.values[4] = bytes16(0x32a14015294071fba35220fd25985c41);
        sig.values[5] = bytes16(0xc9f096b0d008e0606e7d9829794cf51c);
        sig.values[6] = bytes16(0x7be57ccae56fbe013251efcb10bdb398);
        sig.values[7] = bytes16(0x327ba430e461cf9dd24a8646beaac26e);
        sig.values[8] = bytes16(0xa0960f0e2651d7e1cea8c5e38d7651f3);
        sig.values[9] = bytes16(0x87b01f29ef714a967ff9d54960cbafe7);
        sig.values[10] = bytes16(0x04ba01e978ee64f82375157de12b43c4);
        sig.values[11] = bytes16(0x3e928a06b4ef70da425f73ffb4ef03cf);
        sig.values[12] = bytes16(0x732cd4e77a88c8743b410e088f028f81);
        sig.values[13] = bytes16(0x9e1337c273b16e0321ab1095fa5eabe9);
        sig.values[14] = bytes16(0xcdf8f37cfd7aba4d926fcc27f214a51b);
        sig.values[15] = bytes16(0x75e1a59997bdf99656fcd9b901399258);
        sig.values[16] = bytes16(0x4aab72e6d77db897bd0baedbe836e213);
        sig.values[17] = bytes16(0xcc3a577be62500b8cdf1fef32a0f0f0a);
        sig.values[18] = bytes16(0xc54d16eb53be6d63040ef89f5e44a83b);
        sig.values[19] = bytes16(0x6379dda7ea3c20f9315593c98db141d2);
        sig.values[20] = bytes16(0x3fc98210298af3ec1b0ba2a03bb79cdf);
        sig.values[21] = bytes16(0xc48e5ec6931c1d94067f56a862913ea0);
        sig.values[22] = bytes16(0x6ad34611bbc58329884ea37610365e43);
        sig.values[23] = bytes16(0xa7b07575d9601c56d7c644be4095230f);
        sig.values[24] = bytes16(0xc85173c8505e7dc0a760e3a168416080);
        sig.values[25] = bytes16(0x205d5e73b56cfcb0d09787c000259dd1);
        sig.values[26] = bytes16(0x5dd2bc2060a9cbc06ab9a1efc8569f93);
        sig.values[27] = bytes16(0x166cdd1a139f24730632da3c32ca55ac);
        sig.values[28] = bytes16(0xa133e63d75d96c3cfa7fcbbef9db5e11);
        sig.values[29] = bytes16(0xa91f4f1849d0b431f31b89cce43cdbd7);
        sig.values[30] = bytes16(0xc5d1cbf926409c024ebece6a357ed30e);
        sig.values[31] = bytes16(0x09fdcfd9a796693c50eede766a07c965);
        sig.values[32] = bytes16(0x2b5c42fbe3edf7e881c8ba00015d2c4d);
        sig.values[33] = bytes16(0x8ae94e4e6cf9aa6f89f0d8ed1d415089);
        sig.values[34] = bytes16(0x1f3590e54520575095123b981df15fd4);
        sig.values[35] = bytes16(0x241c44ba3aaa7c4fdc229f03ab47047f);
        sig.values[36] = bytes16(0xac76a5d63fc47fe73ef04938b236a761);
        sig.values[37] = bytes16(0x33dbf12e1cce5a38388ff331b1d7974a);
        sig.values[38] = bytes16(0x093e0165f0ac56f12b52845b75276ceb);
        sig.values[39] = bytes16(0xd00fd9127b3d6a4a1e74ef67dc49ce18);
        sig.values[40] = bytes16(0xbfc858d82b9d8c0ec4b478dd4953609d);
        sig.values[41] = bytes16(0x39ac9e15a56b49d5bcd319378f825449);
        sig.values[42] = bytes16(0x84b7f130323ed38f00734fc8a3614db0);
        sig.values[43] = bytes16(0x217e69812712a6be24bad93d6f716c7e);
        sig.values[44] = bytes16(0xdc79b06778a38c2642a947d173bca13e);
        sig.values[45] = bytes16(0xf77c46508069dae2077f1424f1677c9a);
        sig.values[46] = bytes16(0xcd55c95b17cf9c0286c013ee9c2e9326);
        sig.values[47] = bytes16(0x4b7ab5fbee7996e2899a42a896a9515b);
        sig.values[48] = bytes16(0xa00de29a76c679392152a7f908723ad8);
        sig.values[49] = bytes16(0x24d50085f0a1dc3a2047407d7693473d);
        sig.values[50] = bytes16(0x45888b47e5eb76ce1c2b1bae878e44c2);
        sig.values[51] = bytes16(0x889e9aaa1804097b0c15c3b7269a3bba);
        sig.values[52] = bytes16(0xf428c12725b48caedf0f8bc051fb2df3);
        sig.values[53] = bytes16(0xd6a569f499fe2d22cab7dcc01a7d9c08);
        sig.values[54] = bytes16(0xa9ee765d98c21b69e31712542fe3a8f0);
        sig.values[55] = bytes16(0xd3b678b044a03e5c2203ce0f5f3f3705);
        sig.values[56] = bytes16(0x8c11b92f1c9014623d07f90e0bf3db51);
        sig.values[57] = bytes16(0x998783ee17eed705bf14e544d7e00856);
    }

    function _op(bytes memory sig) internal pure returns (WotsCAccount.UserOperation memory op) {
        op.signature = sig;
    }

    function testKeyRotatesOnEverySignature() public {
        WotsCAccount a = new WotsCAccount(PK_0, 0);
        assertEq(a.currentPublicKey(), PK_0);
        // signature 0 (leaf 0) -> pins PK_1
        bytes memory s0 = abi.encode(uint64(0), PK_1, sig0());
        assertTrue(a.isValidSignature(MSG_0, s0) == bytes4(0x1626ba7e));
        vm.prank(address(a));
        assertEq(a.validateUserOp(_op(s0), MSG_0, 0), 0);
        assertEq(a.currentPublicKey(), PK_1);
        assertEq(a.lastLeafIndex(), 0);
        // key1 signs the next one:
        bytes memory s1 = abi.encode(uint64(1), PK_2, sig1());
        assertTrue(a.isValidSignature(MSG_1, s1) == bytes4(0x1626ba7e));
        vm.prank(address(a));
        assertEq(a.validateUserOp(_op(s1), MSG_1, 0), 0);
        assertEq(a.currentPublicKey(), PK_2);
        // the OLD signature no longer verifies (key moved on):
        assertTrue(a.isValidSignature(MSG_0, s0) == bytes4(0xffffffff));
    }

    function testReusedLeafIndexIsRefused() public {
        WotsCAccount a = new WotsCAccount(PK_0, 0);
        bytes memory s0 = abi.encode(uint64(0), PK_1, sig0());
        vm.prank(address(a));
        a.validateUserOp(_op(s0), MSG_0, 0);
        bytes memory again = abi.encode(uint64(0), PK_1, sig1());
        vm.prank(address(a));
        vm.expectRevert(abi.encodeWithSelector(WotsCAccount.LeafIndexReused.selector, uint64(0), uint64(0)));
        a.validateUserOp(_op(again), MSG_1, 0);
    }

    function testWrongSignatureDoesNotRotate() public {
        WotsCAccount a = new WotsCAccount(PK_0, 0);
        bytes memory wrong = abi.encode(uint64(0), PK_1, sig1());   // signed by key1, not key0
        assertTrue(a.isValidSignature(MSG_1, wrong) == bytes4(0xffffffff));
        vm.prank(address(a));
        assertEq(a.validateUserOp(_op(wrong), MSG_1, 0), 1);
        assertEq(a.currentPublicKey(), PK_0);
    }

    function testOnlySelfCanExecute() public {
        WotsCAccount a = new WotsCAccount(PK_0, 0);
        vm.expectRevert(WotsCAccount.CallerNotEntryPoint.selector);
        a.execute(address(this), 0, "");
    }

    function testInitializeRefusedAfterConstruction() public {
        WotsCAccount a = new WotsCAccount(PK_0, 0);
        vm.expectRevert(WotsCAccount.AlreadyInitialized.selector);
        a.initialize(PK_1, 0);
    }
}
