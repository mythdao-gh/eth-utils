// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Committee} from "../src/Committee.sol";
import {GovernanceExecutor} from "../src/GovernanceExecutor.sol";
import {AuthVote} from "../src/AuthVote.sol";
import {CommitteeStructure} from "../src/structures/CommitteeStructure.sol";
import {MultiBeacon} from "../src/MultiBeacon.sol";

/// A minimal ERC-1271 signer for the "smart account member" case.
contract SmartMember {
    address public immutable key;

    constructor(address key_) {
        key = key_;
    }

    function isValidSignature(bytes32 hash, bytes calldata sig) external view returns (bytes4) {
        (uint8 v, bytes32 r, bytes32 s) = abi.decode(sig, (uint8, bytes32, bytes32));
        return ecrecover(hash, v, r, s) == key ? bytes4(0x1626ba7e) : bytes4(0xffffffff);
    }
}

contract Target {
    uint256 public n;
    address public last;

    function setN(uint256 v) external {
        n = v;
    }

    function fail() external pure {
        revert("nope");
    }
}

contract CommitteeTest is Test {
    Committee committee;
    address elector = makeAddr("elector"); // the futarchy executor (bootstrap here)
    uint256 k1 = 0xA11CE;
    uint256 k2 = 0xB0B;
    uint256 k3 = 0xC0C;
    address m1;
    address m2;
    address m3;
    Target target;

    function setUp() public {
        m1 = vm.addr(k1);
        m2 = vm.addr(k2);
        m3 = vm.addr(k3);
        Committee.Member[] memory ms = new Committee.Member[](2);
        ms[0] = Committee.Member({who: m1, weightBps: 6000});
        ms[1] = Committee.Member({who: m2, weightBps: 4000});
        committee = new Committee(elector, ms, 6000);
        target = new Target();
    }

    function _digest(uint256 nonce, address[] memory targets, uint256[] memory values, bytes[] memory datas)
        internal
        view
        returns (bytes32)
    {
        bytes32 callsHash = keccak256(abi.encode(targets, values, datas));
        bytes32 sh = AuthVote.committeeTxStructHash(address(committee), block.chainid, nonce, callsHash);
        return AuthVote.digest(
            AuthVote.domainSeparator("mythdao.committee", "1", block.chainid, address(committee)), sh
        );
    }

    function _sig(uint256 pk, bytes32 d) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, d);
        return abi.encodePacked(r, s, v);
    }

    function _one() internal view returns (address[] memory t, uint256[] memory v, bytes[] memory dd) {
        t = new address[](1);
        v = new uint256[](1);
        dd = new bytes[](1);
        t[0] = address(target);
        v[0] = 0;
        dd[0] = abi.encodeCall(Target.setN, (42));
    }

    // ---- weighted signatures -----------------------------------------------

    function testThresholdEnforcedByWeight() public {
        (address[] memory t, uint256[] memory v, bytes[] memory dd) = _one();
        bytes32 d = _digest(0, t, v, dd);

        // only m2 (40%) signs -> below the 60% threshold
        Committee.Signed[] memory s1 = new Committee.Signed[](1);
        s1[0] = Committee.Signed({signer: m2, sig: _sig(k2, d)});
        vm.expectRevert(abi.encodeWithSelector(Committee.NotEnoughWeight.selector, 4000, uint16(6000)));
        committee.execute(t, v, dd, s1);

        // m1 (60%) alone reaches the threshold
        Committee.Signed[] memory s2 = new Committee.Signed[](1);
        s2[0] = Committee.Signed({signer: m1, sig: _sig(k1, d)});
        committee.execute(t, v, dd, s2);
        assertEq(target.n(), 42);
        assertEq(committee.nonce(), 1, "nonce advanced");
    }

    function testBothMembersSignAndNoncePreventsReplay() public {
        (address[] memory t, uint256[] memory v, bytes[] memory dd) = _one();
        bytes32 d = _digest(0, t, v, dd);
        Committee.Signed[] memory s = new Committee.Signed[](2);
        s[0] = Committee.Signed({signer: m1, sig: _sig(k1, d)});
        s[1] = Committee.Signed({signer: m2, sig: _sig(k2, d)});
        committee.execute(t, v, dd, s);
        assertEq(committee.nonce(), 1);

        // replay the same signatures: the digest now commits to nonce 1 -> fails
        vm.expectRevert();
        committee.execute(t, v, dd, s);
    }

    function testNonMemberSignatureIsIgnoredAndDuplicatesRejected() public {
        (address[] memory t, uint256[] memory v, bytes[] memory dd) = _one();
        bytes32 d = _digest(0, t, v, dd);
        // m3 is not on the roster: weight 0 -> below threshold
        Committee.Signed[] memory s1 = new Committee.Signed[](1);
        s1[0] = Committee.Signed({signer: m3, sig: _sig(k3, d)});
        vm.expectRevert();
        committee.execute(t, v, dd, s1);

        // the same member listed twice is rejected outright
        Committee.Signed[] memory s2 = new Committee.Signed[](2);
        s2[0] = Committee.Signed({signer: m1, sig: _sig(k1, d)});
        s2[1] = Committee.Signed({signer: m1, sig: _sig(k1, d)});
        vm.expectRevert(abi.encodeWithSelector(Committee.DuplicateSigner.selector, m1));
        committee.execute(t, v, dd, s2);
    }

    function testSmartAccountMemberSignsThrough1271() public {
        // m2 is replaced by a 1271 smart account controlled by k2
        SmartMember sm = new SmartMember(m2);
        Committee.Member[] memory ms = new Committee.Member[](2);
        ms[0] = Committee.Member({who: m1, weightBps: 6000});
        ms[1] = Committee.Member({who: address(sm), weightBps: 4000});
        Committee c2 = new Committee(elector, ms, 10_000); // both needed

        (address[] memory t, uint256[] memory v, bytes[] memory dd) = _one();
        bytes32 callsHash = keccak256(abi.encode(t, v, dd));
        bytes32 sh = AuthVote.committeeTxStructHash(address(c2), block.chainid, 0, callsHash);
        bytes32 d = AuthVote.digest(AuthVote.domainSeparator("mythdao.committee", "1", block.chainid, address(c2)), sh);

        Committee.Signed[] memory s = new Committee.Signed[](2);
        s[0] = Committee.Signed({signer: m1, sig: _sig(k1, d)});
        s[1] = Committee.Signed({signer: address(sm), sig: abi.encodePacked(_sig(k2, d))});
        // 1271 path expects abi.encode(v,r,s) in this mock; the sig is the 65-byte
        // form which the mock's abi.decode does not accept — use the explicit form.
        (uint8 vv, bytes32 rr, bytes32 ss) = vm.sign(k2, d);
        s[1].sig = abi.encode(vv, rr, ss);
        c2.execute(t, v, dd, s);
        assertEq(target.n(), 42, "1271 member counted");
    }

    // ---- roster is futarchy-managed ----------------------------------------

    function testRosterOnlyByElectorAndWeightsMustSum() public {
        Committee.Member[] memory ms = new Committee.Member[](1);
        ms[0] = Committee.Member({who: m3, weightBps: 9000});
        // not the elector
        vm.expectRevert(Committee.NotElector.selector);
        committee.setRoster(ms, 6000);

        // weights must sum to 10_000
        vm.prank(elector);
        vm.expectRevert(abi.encodeWithSelector(Committee.BadRoster.selector, 9000));
        committee.setRoster(ms, 6000);

        // threshold bounds
        ms[0].weightBps = 10_000;
        vm.prank(elector);
        vm.expectRevert(abi.encodeWithSelector(Committee.BadThreshold.selector, 4999));
        committee.setRoster(ms, 4999);

        vm.prank(elector);
        committee.setRoster(ms, 10_000);
        assertEq(committee.members().length, 1);
        assertEq(committee.memberWeight(m3), 10_000);
    }

    function testElectorHandover() public {
        address exec = makeAddr("executor");
        vm.prank(elector);
        committee.setElector(exec);
        vm.prank(elector);
        vm.expectRevert(Committee.NotElector.selector);
        committee.setElector(address(0x1));
        vm.prank(exec);
        committee.setElector(elector);
    }

    // ---- committee as a beacon structure -----------------------------------

    function testCommitteeIsAGovernanceStructureOwner() public {
        address exec = makeAddr("exec2");
        Committee.Member[] memory ms = new Committee.Member[](1);
        ms[0] = Committee.Member({who: m1, weightBps: 10_000});
        Committee c = new Committee(exec, ms, 10_000);
        CommitteeStructure st = new CommitteeStructure(address(c));
        MultiBeacon beacon = new MultiBeacon(st);

        // the committee's unsigned execute is elector-only; the committee is the
        // structure owner, so its elector path (the futarchy executor) may upgrade
        bytes32 id = keccak256(bytes("test.A"));
        vm.prank(exec);
        c.execute(address(beacon), 0, abi.encodeCall(MultiBeacon.registerCore, (id, address(target), bytes(""))));
        assertEq(beacon.implementation(id), address(target));
    }

    // ---- committee can be an IGovernanceOwner ------------------------------

    function testCommitteeExecuteOwnerShapeIsElectorOnly() public {
        vm.expectRevert(Committee.NotElector.selector);
        committee.execute(address(target), 0, abi.encodeCall(Target.setN, (1)));
        vm.prank(elector);
        committee.execute(address(target), 0, abi.encodeCall(Target.setN, (7)));
        assertEq(target.n(), 7);
    }

    // ---- a reverting call reverts the batch --------------------------------

    function testBatchRevertsAtomically() public {
        address[] memory t = new address[](2);
        uint256[] memory v = new uint256[](2);
        bytes[] memory dd = new bytes[](2);
        t[0] = address(target);
        dd[0] = abi.encodeCall(Target.setN, (9));
        t[1] = address(target);
        dd[1] = abi.encodeCall(Target.fail, ());
        bytes32 d = _digest(0, t, v, dd);
        Committee.Signed[] memory s = new Committee.Signed[](1);
        s[0] = Committee.Signed({signer: m1, sig: _sig(k1, d)});
        vm.expectRevert();
        committee.execute(t, v, dd, s);
        assertEq(target.n(), 0, "the whole batch reverted");
        assertEq(committee.nonce(), 0);
    }
}
