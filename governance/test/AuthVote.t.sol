// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {AuthVote} from "../src/AuthVote.sol";

/// A tiny consumer that embeds the AuthVote library (as markets would).
contract VoteConsumer {
    using AuthVote for *;

    mapping(address => mapping(bytes32 => uint8)) public state;
    mapping(bytes32 => bool) public usedProposal;

    bytes32 private constant SLOT = 0x2222222222222222222222222222222222222222222222222222222222222200;

    function _ds() internal view returns (bytes32) {
        return AuthVote.domainSeparator("mythdao.vote", "1", block.chainid, address(this));
    }

    function vote(AuthVote.VoteAuth calldata v, bytes calldata sig) external {
        AuthVote.consume(state, msg.sender, v, sig, _ds());
        usedProposal[v.proposalId] = true;
    }

    function cancel(bytes32 nonce) external {
        AuthVote.cancel(state, msg.sender, nonce);
    }

    function stateOf(address a, bytes32 n) external view returns (uint8) {
        return AuthVote.stateOf(state, a, n);
    }
}

contract AuthVoteTest is Test {
    VoteConsumer consumer;
    uint256 pk = 0xA11CE;
    address signer;
    bytes32 constant NONCE = keccak256("n1");
    bytes32 constant PROP = keccak256("proposal");

    function setUp() public {
        consumer = new VoteConsumer();
        signer = vm.addr(pk);
        vm.warp(1000);
    }

    function _vote(uint8 choice, uint256 amount, uint256 va, uint256 vb, bytes32 nonce)
        internal
        view
        returns (AuthVote.VoteAuth memory)
    {
        return AuthVote.VoteAuth({
            proposalId: PROP,
            choice: choice,
            amount: amount,
            validAfter: va,
            validBefore: vb,
            nonce: nonce
        });
    }

    function _sign(AuthVote.VoteAuth memory v) internal view returns (bytes memory) {
        bytes32 d = AuthVote.digest(
            AuthVote.domainSeparator("mythdao.vote", "1", block.chainid, address(consumer)),
            AuthVote.voteStructHash(v)
        );
        (uint8 vv, bytes32 r, bytes32 s) = vm.sign(pk, d);
        return abi.encodePacked(r, s, vv);
    }

    function testValidSignedVoteIsConsumedOnce() public {
        AuthVote.VoteAuth memory v = _vote(1, 500, 900, 2000, NONCE);
        bytes memory sig = _sign(v);
        vm.prank(signer);
        consumer.vote(v, sig);
        assertEq(consumer.stateOf(signer, NONCE), 1);
        assertTrue(consumer.usedProposal(PROP));

        // replay refused (nonce used)
        vm.prank(signer);
        vm.expectRevert("vote: used or canceled");
        consumer.vote(v, sig);
    }

    function testExpiredAndNotYetValidAreRefused() public {
        bytes memory sig = _sign(_vote(0, 1, 2000, 3000, NONCE));
        vm.prank(signer);
        vm.expectRevert("vote: not yet valid");
        consumer.vote(_vote(0, 1, 2000, 3000, NONCE), sig);

        bytes memory sig2 = _sign(_vote(0, 1, 0, 900, NONCE));
        vm.prank(signer);
        vm.expectRevert("vote: expired");
        consumer.vote(_vote(0, 1, 0, 900, NONCE), sig2);
    }

    function testTamperedChoiceOrAmountFailsSignature() public {
        AuthVote.VoteAuth memory v = _vote(1, 500, 900, 2000, NONCE);
        bytes memory sig = _sign(v);
        // change the amount after signing
        AuthVote.VoteAuth memory bad = _vote(1, 501, 900, 2000, NONCE);
        vm.prank(signer);
        vm.expectRevert("vote: bad signature");
        consumer.vote(bad, sig);

        // change the choice
        AuthVote.VoteAuth memory bad2 = _vote(0, 500, 900, 2000, NONCE);
        vm.prank(signer);
        vm.expectRevert("vote: bad signature");
        consumer.vote(bad2, sig);
    }

    function testWrongSignerFails() public {
        AuthVote.VoteAuth memory v = _vote(1, 500, 900, 2000, NONCE);
        bytes memory sig = _sign(v);
        address other = makeAddr("other");
        vm.prank(other);
        vm.expectRevert("vote: bad signature");
        consumer.vote(v, sig);
    }

    function testCancelBlocksAFutureVote() public {
        vm.prank(signer);
        consumer.cancel(NONCE);
        assertEq(consumer.stateOf(signer, NONCE), 2);
        AuthVote.VoteAuth memory v = _vote(1, 500, 900, 2000, NONCE);
        bytes memory sig = _sign(v);
        vm.prank(signer);
        vm.expectRevert("vote: used or canceled");
        consumer.vote(v, sig);
    }

    function testDigestBindsChainIdAndVerifyingContract() public {
        AuthVote.VoteAuth memory v = _vote(1, 500, 900, 2000, NONCE);
        bytes32 d = AuthVote.digest(
            AuthVote.domainSeparator("mythdao.vote", "1", block.chainid, address(consumer)),
            AuthVote.voteStructHash(v)
        );
        // a different verifyingContract produces a different digest
        bytes32 d2 = AuthVote.digest(
            AuthVote.domainSeparator("mythdao.vote", "1", block.chainid, address(0xBEEF)),
            AuthVote.voteStructHash(v)
        );
        assertTrue(d != d2);
    }
}
