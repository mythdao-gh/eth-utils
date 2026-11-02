// SPDX-License-Identifier: CC0-1.0
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {FlowDeflator} from "../src/FlowDeflator.sol";

contract MockERC20 {
    mapping(address => uint256) public balanceOf;
    function mint(address to, uint256 v) external { balanceOf[to] += v; }
    function transfer(address to, uint256 v) external returns (bool) {
        require(balanceOf[msg.sender] >= v, "bal");
        balanceOf[msg.sender] -= v;
        balanceOf[to] += v;
        return true;
    }
}

contract FlowDeflatorTest is Test {
    string constant VECTORS = "test/.vectors/deflate.json";
    address constant DEPLOYER = 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266;
    uint256 constant DEPLOYER_KEY = 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80;

    FlowDeflator deflator;
    MockERC20 token;

    function setUp() public {
        vm.startPrank(DEPLOYER);
        deflator = new FlowDeflator();
        vm.stopPrank();
        token = new MockERC20();
    }

    function _vectorSteps() internal view returns (FlowDeflator.InflatedStep[] memory steps, bytes32 sourceHash, bytes32 digest) {
        string memory json = vm.readFile(VECTORS);
        sourceHash = abi.decode(vm.parseJson(json, ".sourceHash"), (bytes32));
        digest_check(json); // pins below
        steps = new FlowDeflator.InflatedStep[](4);
        steps[0] = FlowDeflator.InflatedStep({
            kind: "call",
            to: vm.toString(vm.parseJsonAddress(json, ".token")),
            method: "transfer(address,uint256)",
            value: "0",
            chainId: 0,
            args: _args2(vm.parseJsonAddress(json, ".bob"), "7")
        });
        steps[1] = FlowDeflator.InflatedStep({
            kind: "call",
            to: vm.toString(vm.parseJsonAddress(json, ".vault")),
            method: "runBatch(bytes)",
            value: "0",
            chainId: 0,
            args: _args1("bytes", "0xdeadbeef")
        });
        steps[2] = FlowDeflator.InflatedStep({kind: "send", to: vm.toString(vm.parseJsonAddress(json, ".bob")), method: "", value: "5", chainId: 0, args: new FlowDeflator.InflatedArg[](0)});
        steps[3] = FlowDeflator.InflatedStep({kind: "sign", to: "", method: "", value: vm.toString(abi.decode(vm.parseJson(json, ".steps[3].value"), (bytes32))), chainId: 0, args: new FlowDeflator.InflatedArg[](0)});
        digest = abi.decode(vm.parseJson(json, ".digest"), (bytes32));
    }

    function digest_check(string memory) internal pure {}

    function _args1(string memory ty, string memory v) internal pure returns (FlowDeflator.InflatedArg[] memory a) {
        a = new FlowDeflator.InflatedArg[](1);
        a[0] = FlowDeflator.InflatedArg({abiType: ty, value: v});
    }

    function _args2(address to, string memory v) internal pure returns (FlowDeflator.InflatedArg[] memory a) {
        a = new FlowDeflator.InflatedArg[](2);
        a[0] = FlowDeflator.InflatedArg({abiType: "address", value: vm.toString(to)});
        a[1] = FlowDeflator.InflatedArg({abiType: "uint256", value: v});
    }

    function test_deploys_at_vector_address() public view {
        string memory json = vm.readFile(VECTORS);
        assertEq(address(deflator), vm.parseJsonAddress(json, ".verifyingContract"), "vector/deploy address drift");
    }

    function test_deflate_matches_ts_calldata() public {
        string memory json = vm.readFile(VECTORS);
        (FlowDeflator.InflatedStep[] memory steps,,) = _vectorSteps();
        (address[] memory tos, bytes[] memory datas, uint256[] memory values) = deflator.deflate(steps, DEPLOYER);
        bytes[] memory expected = abi.decode(vm.parseJson(json, ".expectedCalldata"), (bytes[]));
        assertEq(datas[0], expected[0], "transfer calldata");
        assertEq(datas[1], expected[1], "runBatch calldata");
        assertEq(bytes4(datas[0]), bytes4(keccak256("transfer(address,uint256)")), "selector derived");
        assertEq(tos[2], vm.parseJsonAddress(json, ".bob"));
        assertEq(values[2], 5);
        assertEq(tos[3], address(0), "sign step skipped");
    }

    function test_digest_matches_ts_eip712() public {
        (FlowDeflator.InflatedStep[] memory steps, bytes32 sourceHash, bytes32 digest) = _vectorSteps();
        assertEq(deflator.flowDigest(sourceHash, steps), digest, "EIP-712 digest must match ethers TypedDataEncoder");
    }

    function test_execute_inflated_e2e() public {
        string memory json = vm.readFile(VECTORS);
        (FlowDeflator.InflatedStep[] memory steps, bytes32 sourceHash, bytes32 digest) = _vectorSteps();
        // swap the token step target for our live mock
        steps[0].to = vm.toString(address(token));
        // digest was pinned over the vector token — recompute for the live target
        bytes32 liveDigest = deflator.flowDigest(sourceHash, steps);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(DEPLOYER_KEY, liveDigest);
        bytes memory sig = abi.encodePacked(r, s, v);
        token.mint(address(deflator), 100);
        vm.deal(address(deflator), 1 ether);
        address bob = vm.parseJsonAddress(json, ".bob");
        deflator.executeInflated(sourceHash, steps, DEPLOYER, sig);
        assertEq(token.balanceOf(bob), 7);
        assertEq(bob.balance, 5);
    }

    function test_bad_signature_reverts() public {
        (FlowDeflator.InflatedStep[] memory steps, bytes32 sourceHash,) = _vectorSteps();
        bytes32 wrongDigest = keccak256("nope");
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(DEPLOYER_KEY, wrongDigest);
        vm.expectRevert("bad flow signature");
        deflator.executeInflated(sourceHash, steps, DEPLOYER, abi.encodePacked(r, s, v));
    }

    function test_atomic_revert_on_failing_step() public {
        (FlowDeflator.InflatedStep[] memory steps, bytes32 sourceHash,) = _vectorSteps();
        steps[0].to = vm.toString(address(token));
        steps[0].args[1].value = "999"; // deflator holds nothing
        bytes32 liveDigest = deflator.flowDigest(sourceHash, steps);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(DEPLOYER_KEY, liveDigest);
        vm.deal(address(deflator), 1 ether);
        string memory json = vm.readFile(VECTORS);
        address bob = vm.parseJsonAddress(json, ".bob");
        vm.expectRevert();
        deflator.executeInflated(sourceHash, steps, DEPLOYER, abi.encodePacked(r, s, v));
        assertEq(bob.balance, 0, "atomic: send must not land");
    }

    function test_me_placeholder_resolves_to_signer() public view {
        FlowDeflator.InflatedStep[] memory steps = new FlowDeflator.InflatedStep[](1);
        steps[0] = FlowDeflator.InflatedStep({kind: "send", to: "<me>", method: "", value: "1", chainId: 0, args: new FlowDeflator.InflatedArg[](0)});
        (address[] memory tos,,) = deflator.deflate(steps, DEPLOYER);
        assertEq(tos[0], DEPLOYER);
    }

    function test_other_placeholders_revert() public {
        FlowDeflator.InflatedStep[] memory steps = new FlowDeflator.InflatedStep[](1);
        steps[0] = FlowDeflator.InflatedStep({
            kind: "call",
            to: vm.toString(address(token)),
            method: "transfer(address,uint256)",
            value: "0",
            chainId: 0,
            args: _args2(address(0x1), "<amount:tip>")
        });
        vm.expectRevert(abi.encodeWithSelector(FlowDeflator.PlaceholderNotBindable.selector, "<amount:tip>"));
        deflator.deflate(steps, DEPLOYER);
    }
}

contract SegmentFilterTest is Test {
    function test_foreign_chain_steps_are_skipped() public {
        FlowDeflator deflator = new FlowDeflator();
        FlowDeflator.InflatedStep[] memory steps = new FlowDeflator.InflatedStep[](2);
        steps[0] = FlowDeflator.InflatedStep({
            kind: "send", to: "0x3333333333333333333333333333333333333333", method: "", value: "5", chainId: 8453, args: new FlowDeflator.InflatedArg[](0)
        });
        steps[1] = FlowDeflator.InflatedStep({
            kind: "send", to: "0x3333333333333333333333333333333333333333", method: "", value: "7", chainId: 31337, args: new FlowDeflator.InflatedArg[](0)
        });
        (address[] memory tos,, uint256[] memory values) = deflator.deflate(steps, address(this));
        assertEq(values[0], 0, "foreign-chain step skipped");
        assertEq(tos[0], address(0));
        assertEq(values[1], 7, "this chain's step deflated");
    }
}
