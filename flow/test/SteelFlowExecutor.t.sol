// SPDX-License-Identifier: CC0-1.0
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {SteelFlowExecutor, IFlowVerifier} from "../src/SteelFlowExecutor.sol";
import {MultiBeacon} from "governance/MultiBeacon.sol";
import {IGovernanceStructure} from "governance/IGovernanceStructure.sol";
import {OwnedStructure} from "governance/structures/OwnedStructure.sol";
import {OwnedAuthority} from "governance/OwnedAuthority.sol";
import {GovernedProxy} from "governance/GovernedProxy.sol";

/// G-7 test fixture: the executor as a GovernedProxy over a MultiBeacon id.
contract FlowSet {
    bytes32 internal constant EXECUTOR_ID = keccak256("flow.SteelFlowExecutor");
    MultiBeacon public beacon;
    OwnedStructure public structure;
    SteelFlowExecutor public executor;

    constructor(address verifier_, bytes32 imageId_) {
        structure = new OwnedStructure(address(this));
        beacon = new MultiBeacon(IGovernanceStructure(address(structure)));
        beacon.registerCore(EXECUTOR_ID, address(new SteelFlowExecutor()), "");
        structure.transferOwnership(msg.sender);
        executor = SteelFlowExecutor(address(new GovernedProxy(
            address(beacon), EXECUTOR_ID,
            abi.encodeCall(SteelFlowExecutor.initialize, (IFlowVerifier(verifier_), imageId_, msg.sender))
        )));
    }
}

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
        executor = (new FlowSet(address(verifier), IMAGE_ID)).executor();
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
        SteelFlowExecutor executor = (new FlowSet(address(v), imageId)).executor();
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

/// G-7: SteelFlowExecutor on the governance proxy system.
contract SteelFlowExecutorGovernanceTest is Test {
    bytes32 constant EXECUTOR_ID = keccak256("flow.SteelFlowExecutor");
    bytes32 constant IMAGE_ID = bytes32(uint256(0xbeef));
    MockVerifier verifier;
    FlowSet set;
    OwnedAuthority auth;
    address owner = makeAddr("owner");
    address stranger = makeAddr("stranger");

    function setUp() public {
        verifier = new MockVerifier();
        auth = new OwnedAuthority();
        set = new FlowSet(address(verifier), IMAGE_ID);
    }

    function testTheSlotIsErc7201() public pure {
        bytes32 inner = keccak256(abi.encode(uint256(keccak256("mythdao.flow.executor.v1")) - 1));
        assertEq(bytes32(uint256(inner) & ~uint256(0xff)), 0xc8a933b0f90b5227025a180f3a60216ffc3e581b9cb9683bdd45a80882c76c00);
    }

    function testTheExecutorIsAGovernedProxyAndItsStateIsNamespaced() public {
        SteelFlowExecutor ex = set.executor();
        assertEq(GovernedProxy(payable(address(ex))).beacon(), address(set.beacon()));
        assertEq(GovernedProxy(payable(address(ex))).id(), EXECUTOR_ID);
        assertEq(address(ex.verifier()), address(verifier));
        assertEq(ex.imageId(), IMAGE_ID);
        // the verifier lives in the namespaced slot, not slot 0
        bytes32 slot = 0xc8a933b0f90b5227025a180f3a60216ffc3e581b9cb9683bdd45a80882c76c00;
        assertEq(address(uint160(uint256(vm.load(address(ex), slot)))), address(verifier));
    }

    function testTheConfigGateMovesToAnAuthorityAndTheBootstrapKeyIsRetired() public {
        SteelFlowExecutor ex = set.executor();
        // the bootstrap owner (the test, from init) may rotate the verifier
        MockVerifier v2 = new MockVerifier();
        ex.setVerifier(v2);
        assertEq(address(ex.verifier()), address(v2));

        ex.setAuthority(address(auth));
        assertEq(ex.owner(), address(0));
        address governor = makeAddr("governance-object");
        vm.prank(address(ex));
        auth.claim(abi.encode(governor));

        // the bootstrap key is no longer a config authority
        vm.expectRevert(SteelFlowExecutor.NotOwner.selector);
        ex.setVerifier(v2);
        // a stranger never was
        vm.prank(stranger);
        vm.expectRevert(SteelFlowExecutor.NotOwner.selector);
        ex.setVerifier(v2);
        // the governance object is
        vm.prank(governor);
        ex.setVerifier(verifier);
        assertEq(address(ex.verifier()), address(verifier));
    }

    function testTheImplementationCanOnlyBeInitializedOnceAndUpgradesThroughTheBeacon() public {
        // the shared implementation's initialize is one-shot
        SteelFlowExecutor impl = new SteelFlowExecutor();
        impl.initialize(IFlowVerifier(address(verifier)), IMAGE_ID, address(this));
        vm.expectRevert(SteelFlowExecutor.AlreadyInitialized.selector);
        impl.initialize(IFlowVerifier(address(verifier)), IMAGE_ID, address(this));

        // a core swap goes through the beacon and is structure-gated
        address v2Core = address(new SteelFlowExecutor());
        MultiBeacon b = set.beacon();
        vm.prank(stranger);
        vm.expectRevert();
        b.setImplementation(EXECUTOR_ID, v2Core, "");
        // the structure owner is the test contract (FlowSet handed it over)
        b.setImplementation(EXECUTOR_ID, v2Core, "");
        assertEq(b.implementation(EXECUTOR_ID), v2Core);
        // the proxy's state survives the swap
        assertEq(address(set.executor().verifier()), address(verifier));
    }
}
