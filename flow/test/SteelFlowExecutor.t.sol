// SPDX-License-Identifier: CC0-1.0
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {SteelFlowExecutor, IFlowVerifier} from "../src/SteelFlowExecutor.sol";

contract MockVerifier is IFlowVerifier {
    bool public accept = true;
    function setAccept(bool a) external { accept = a; }
    function verify(bytes calldata, bytes32, bytes32) external view {
        require(accept, "mock: bad proof");
    }
}

contract MockToken {
    mapping(address => uint256) public balanceOf;
    function mint(address to, uint256 v) external { balanceOf[to] += v; }
    function transfer(address to, uint256 v) external returns (bool) {
        require(balanceOf[msg.sender] >= v, "bal");
        balanceOf[msg.sender] -= v;
        balanceOf[to] += v;
        return true;
    }
}

contract SteelFlowExecutorTest is Test {
    bytes32 constant IMAGE_ID = bytes32(uint256(0xbeef));
    MockVerifier verifier;
    SteelFlowExecutor executor;
    MockToken token;
    address bob = address(0xb0b);

    function setUp() public {
        verifier = new MockVerifier();
        executor = new SteelFlowExecutor(verifier, IMAGE_ID);
        token = new MockToken();
    }

    function _journal() internal view returns (bytes memory) {
        address[] memory tos = new address[](2);
        bytes[] memory datas = new bytes[](2);
        uint256[] memory values = new uint256[](2);
        tos[0] = address(token);
        datas[0] = abi.encodeCall(MockToken.transfer, (bob, 7));
        tos[1] = bob;
        values[1] = 5;
        return executor.encodeJournal(keccak256("reviewed flow"), tos, datas, values);
    }

    function test_proven_execution() public {
        token.mint(address(executor), 100);
        vm.deal(address(executor), 1 ether);
        executor.executeProven(_journal(), "seal");
        assertEq(token.balanceOf(bob), 7);
        assertEq(bob.balance, 5);
    }

    function test_rejected_proof_executes_nothing() public {
        verifier.setAccept(false);
        token.mint(address(executor), 100);
        vm.deal(address(executor), 1 ether);
        bytes memory j = _journal();
        vm.expectRevert("mock: bad proof");
        executor.executeProven(j, "seal");
        assertEq(token.balanceOf(bob), 0);
        assertEq(bob.balance, 0);
    }

    function test_atomic_revert_on_failing_leg() public {
        // deflator holds no tokens: the transfer leg fails, the send must not land
        vm.deal(address(executor), 1 ether);
        bytes memory j = _journal();
        vm.expectRevert();
        executor.executeProven(j, "seal");
        assertEq(bob.balance, 0);
    }
}

contract SteelJournalTest is Test {
    string constant STEEL_VECTORS = "test/.vectors/steel-journal.json";

    function test_guest_journal_executes_and_reencodes() public {
        string memory json = vm.readFile(STEEL_VECTORS);
        bytes memory journal = vm.parseJsonBytes(json, ".journal");
        bytes32 imageId = vm.parseJsonBytes32(json, ".imageId");

        MockVerifier v = new MockVerifier();
        SteelFlowExecutor executor = new SteelFlowExecutor(v, imageId);
        MockToken token = new MockToken();
        address bob = address(0x3333333333333333333333333333333333333333);

        // the journal's transfer leg targets the vector's token address —
        // etch our live mock there so execution is real
        address tokenAddr = address(0x2222222222222222222222222222222222222222);
        vm.etch(tokenAddr, address(token).code);
        MockToken(tokenAddr).mint(address(executor), 100);
        vm.deal(address(executor), 1 ether);

        executor.executeProven(journal, "dev-mode-seal");
        assertEq(MockToken(tokenAddr).balanceOf(bob), 7, "guest-deflated transfer executed");
        assertEq(bob.balance, 5, "guest-deflated send executed");

        // Solidity re-encoding of the journaled calls == the guest journal
        // (the cross-language pin for the Steel path)
        (, address[] memory tos, bytes[] memory datas, uint256[] memory values) =
            abi.decode(journal, (bytes32, address[], bytes[], uint256[]));
        bytes32 sourceHash;
        assembly { sourceHash := mload(add(journal, 32)) }
        assertEq(executor.encodeJournal(sourceHash, tos, datas, values), journal, "journal round-trip");
    }
}
