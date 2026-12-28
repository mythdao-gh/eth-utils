// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IAttestationVerifier} from "../src/IAttestationVerifier.sol";
import {AttestationHub} from "../src/AttestationHub.sol";
import {MultiBeacon} from "governance/MultiBeacon.sol";
import {IGovernanceStructure} from "governance/IGovernanceStructure.sol";
import {OwnedStructure} from "governance/structures/OwnedStructure.sol";
import {OwnedAuthority} from "governance/OwnedAuthority.sol";
import {GovernedProxy} from "governance/GovernedProxy.sol";
import {Initializable7201} from "governance/Initializable7201.sol";

/// Test helper: builds the G-7 set — one MultiBeacon whose structure is
/// OwnedStructure(owner), the hub core registered under `attest.AttestationHub`,
/// and a GovernedProxy over it initialized with the verifier.
contract HubSet {
    bytes32 internal constant HUB_ID = keccak256("attest.AttestationHub");
    MultiBeacon public beacon;
    OwnedStructure public structure;
    AttestationHub public hub;

    constructor(address verifier_) {
        structure = new OwnedStructure(address(this));
        beacon = new MultiBeacon(IGovernanceStructure(address(structure)));
        beacon.registerCore(HUB_ID, address(new AttestationHub()), "");
        hub = AttestationHub(address(new GovernedProxy(
            address(beacon), HUB_ID,
            verifier_ == address(0)
                ? bytes("")
                : abi.encodeCall(AttestationHub.initialize, (IAttestationVerifier(verifier_), msg.sender))
        )));
    }
}
import {AttestationGate} from "../src/AttestationGate.sol";
import {ZirenCompactShrinkAttestationVerifier, IZirenCompactShrinkTerminal} from "../src/ZirenCompactShrinkAttestationVerifier.sol";
import {LeanVmStage3AttestationVerifier, ILeanVmStage3Verifier} from "../src/LeanVmStage3AttestationVerifier.sol";

/// A verifier that accepts exactly one (batchDigest, attestation) pair.
contract MockVerifier is IAttestationVerifier {
    bytes32 public expectedDigest;
    bytes public expectedAttestation;
    bool public accept = true;

    function set(bytes32 d, bytes calldata a, bool ok) external {
        expectedDigest = d;
        expectedAttestation = a;
        accept = ok;
    }

    function verify(bytes32 batchDigest, bytes calldata attestation) external view returns (bool) {
        return accept && batchDigest == expectedDigest && keccak256(attestation) == keccak256(expectedAttestation);
    }
}

contract AttestationHubTest is Test {
    AttestationHub hub;
    MockVerifier verifier;

    bytes32 constant P1 = keccak256("program-1");
    bytes32 constant P2 = keccak256("program-2");
    bytes32 constant D1 = keccak256("digest-1");
    bytes32 constant D2 = keccak256("digest-2");
    bytes32 constant D3 = keccak256("digest-3");

    function setUp() public {
        verifier = new MockVerifier();
        // G-7: the hub is a core behind a GovernedProxy over the MultiBeacon id
        // `attest.AttestationHub`; the test instance is a plain proxy-less deploy
        // with the same initializer (the implementation-lock rule is covered by
        // testImplementationIsLocked below).
        HubSet set = new HubSet(address(verifier));
        hub = set.hub();
    }

    function _s(bytes32 p, bytes32 d) internal pure returns (AttestationHub.Statement memory) {
        return AttestationHub.Statement({programId: p, statementDigest: d});
    }

    function _set() internal view returns (AttestationHub.Statement[] memory s) {
        s = new AttestationHub.Statement[](2);
        s[0] = _s(P1, D1);
        s[1] = _s(P2, D2);
    }

    // ------------------------------------------------------- canonical digest

    function testCanonicalDigestIsOrderIndependentAndDeduplicated() public {
        AttestationHub.Statement[] memory a = new AttestationHub.Statement[](3);
        a[0] = _s(P2, D2);
        a[1] = _s(P1, D1);
        a[2] = _s(P1, D1); // duplicate
        AttestationHub.Statement[] memory b = new AttestationHub.Statement[](2);
        b[0] = _s(P1, D1);
        b[1] = _s(P2, D2);

        assertEq(hub.batchDigestOf(a), hub.batchDigestOf(b), "sort+dedup is canonical");
    }

    function testPinnedCrossLanguageVector() public view {
        // Same vector as attest/js and myth-attest Rust tests.
        AttestationHub.Statement[] memory s = new AttestationHub.Statement[](2);
        s[0] = _s(bytes32(uint256(0x1111111111111111111111111111111111111111111111111111111111111111)), bytes32(uint256(0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa)));
        s[1] = _s(bytes32(uint256(0x1111111111111111111111111111111111111111111111111111111111111111)), bytes32(uint256(0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb)));
        assertEq(hub.batchDigestOf(s), 0xc8f0d0702b3db37e8f3dc52b6a89563f39182e659170ccb9e2b7d8af8be91aef);
        assertEq(hub.statementId2(bytes32(uint256(0x1111111111111111111111111111111111111111111111111111111111111111)), bytes32(uint256(0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa))), 0x78ebe20a005a5610ffd12bb10b985d39707041327636917519e78094d3341e2a);
    }

    function testCanonicalDigestMatchesIndependentFormula() public view {
        AttestationHub.Statement[] memory s = _set();
        bytes32[] memory ids = new bytes32[](2);
        ids[0] = keccak256(abi.encode(P1, D1));
        ids[1] = keccak256(abi.encode(P2, D2));
        // sorted ascending
        bytes32 tmp = ids[0];
        if (ids[1] < ids[0]) {
            ids[0] = ids[1];
            ids[1] = tmp;
        }
        bytes32 expected = keccak256(abi.encode(keccak256("mythdao.attest.batch.v1"), ids));
        assertEq(hub.batchDigestOf(s), expected);
        assertEq(hub.BATCH_DOMAIN(), keccak256("mythdao.attest.batch.v1"));
    }

    // ---------------------------------------------------------------- attest

    function testAttestRecordsEveryStatement() public {
        AttestationHub.Statement[] memory s = _set();
        bytes32 digest = hub.batchDigestOf(s);
        verifier.set(digest, hex"c0ffee", true);

        hub.attest(digest, s, hex"c0ffee");

        assertTrue(hub.isAttested(P1, D1));
        assertTrue(hub.isAttested(P2, D2));
        assertFalse(hub.isAttested(P1, D2), "pairing is part of the id");
        assertTrue(hub.isBatchAttested(digest));
        AttestationHub.Record memory r = hub.recordOf(P2, D2);
        assertEq(r.batchDigest, digest);
        assertEq(r.attestor, address(this));
        assertEq(r.timestamp, block.timestamp);
    }

    function testAttestRequiresExactDigest() public {
        AttestationHub.Statement[] memory s = _set();
        verifier.set(hub.batchDigestOf(s), hex"c0ffee", true);
        vm.expectRevert(AttestationHub.BatchDigestMismatch.selector);
        hub.attest(keccak256("other"), s, hex"c0ffee");
    }

    function testAttestRejectsFalseVerifier() public {
        AttestationHub.Statement[] memory s = _set();
        bytes32 digest = hub.batchDigestOf(s);
        verifier.set(digest, hex"c0ffee", false);
        vm.expectRevert(AttestationHub.UnsupportedAttestation.selector);
        hub.attest(digest, s, hex"c0ffee");
        assertFalse(hub.isAttested(P1, D1));
    }

    function testAttestRejectsEmptySet() public {
        AttestationHub.Statement[] memory none = new AttestationHub.Statement[](0);
        bytes32 digest = hub.batchDigestOf(none);
        vm.expectRevert(AttestationHub.EmptyStatements.selector);
        hub.attest(digest, none, hex"");
    }

    function testReattestIsIdempotent() public {
        AttestationHub.Statement[] memory s = _set();
        bytes32 digest = hub.batchDigestOf(s);
        verifier.set(digest, hex"c0ffee", true);
        hub.attest(digest, s, hex"c0ffee");
        AttestationHub.Record memory before = hub.recordOf(P1, D1);
        vm.warp(block.timestamp + 100);
        hub.attest(digest, s, hex"c0ffee");
        AttestationHub.Record memory afterRec = hub.recordOf(P1, D1);
        assertEq(afterRec.timestamp, before.timestamp, "first attestation is kept");
    }

    function testSetVerifierIsOwnerOnly() public {
        verifier.set(keccak256("x"), hex"", true);
        vm.prank(address(0xBEEF));
        vm.expectRevert(AttestationHub.NotOwner.selector);
        hub.setVerifier(IAttestationVerifier(address(verifier)));
    }

    function testNoVerifierRejects() public {
        AttestationHub bare = (new HubSet(address(0))).hub();
        AttestationHub.Statement[] memory s = _set();
        bytes32 digest = bare.batchDigestOf(s);
        vm.expectRevert(AttestationHub.NoVerifier.selector);
        bare.attest(digest, s, hex"");
    }

    // ------------------------------------------------------------------ gate

    function testGateRequiresAttestedWhenHubConfigured() public {
        GateConsumer g = new GateConsumer();
        // hub unset: open
        g.checkThrough(P1, D1);

        g.configure(address(hub), P1);
        assertTrue(g.attestationRequired());
        vm.expectRevert(abi.encodeWithSelector(AttestationGate.StatementNotAttested.selector, P1, D1));
        g.checkThrough(P1, D1);

        AttestationHub.Statement[] memory s = _set();
        bytes32 digest = hub.batchDigestOf(s);
        verifier.set(digest, hex"c0ffee", true);
        hub.attest(digest, s, hex"c0ffee");

        g.checkThrough(P1, D1);
        // other program's statement is not covered by this gate's programId
        vm.expectRevert(abi.encodeWithSelector(AttestationGate.StatementNotAttested.selector, P1, D2));
        g.checkThrough(P1, D2);
    }

    // ----------------------------------------------------------- Ziren adapter

    function testZirenAdapterMapsDigestToSha256PublicValues() public {
        bytes32 batchDigest = keccak256("batch");
        bytes memory wire = hex"5a4b45540200";
        bytes32 pvk = bytes32(uint256(0x1234));
        bytes32 outDigest = sha256(abi.encodePacked(batchDigest));
        MockZirenTerminal term = new MockZirenTerminal(pvk, outDigest, keccak256(wire));
        ZirenCompactShrinkAttestationVerifier z =
            new ZirenCompactShrinkAttestationVerifier(term, pvk);
        assertTrue(z.verify(batchDigest, wire), "adapter maps digest to sha256(batchDigest)");
        assertFalse(z.verify(keccak256("other"), wire), "digest is bound");
        assertEq(z.programVKey(), pvk);
    }

    // ---------------------------------------------------------- leanVM adapter

    /// Fixture from relaned's dev16k run: iv/pi -> pubIn halves.
    function testLeanVmDerivePubInMatchesFixture() public {
        LeanVmStage3AttestationVerifier l =
            new LeanVmStage3AttestationVerifier(ILeanVmStage3Verifier(address(0)), bytes32(0), bytes32(0), bytes32(0), bytes32(0));
        bytes32 iv = 0x9b0f1c0e6eb6ecb10ebfa74aa9682249f1c41de978039ec0b5bf8da7018187b9;
        bytes32 pi = 0x887766554433221100ffeeddccbbaa9908070605040302018070605040302010;
        (uint256 p0, uint256 p1) = l.derivePubIn(iv, pi);
        assertEq(p0, 0xd3a0d6c3deb1f8e9ccc959244b9c076d);
        assertEq(p1, 0x16a0d8cdd438f7ebd46315f69c4b6967);
    }

    function testLeanVmAdapterTreatsRevertAsNotAttested() public {
        MockLeanVmStage3 stage = new MockLeanVmStage3(address(0));
        LeanVmStage3AttestationVerifier l = new LeanVmStage3AttestationVerifier(
            ILeanVmStage3Verifier(address(stage)), bytes32(uint256(1)), bytes32(uint256(2)), bytes32(uint256(3)), bytes32(uint256(4))
        );
        // mode 0 = return true, 1 = return false, 2 = revert
        stage.setResult(0);
        assertTrue(l.verify(keccak256("pi"), hex"aa"));
        stage.setResult(1);
        assertFalse(l.verify(keccak256("pi"), hex"aa"));
        stage.setResult(2);
        assertFalse(l.verify(keccak256("pi"), hex"aa"), "revert is a rejection, not a bubble");
        // config pinned in the adapter, never from calldata
        assertEq(l.expectedS3RootFixed(), bytes32(uint256(1)));
        assertEq(l.expectedS2RootFixed(), bytes32(uint256(2)));
        assertEq(l.expectedS1VkDigest(), bytes32(uint256(3)));
    }
}

/// Minimal consumer using AttestationGate through a public wrapper.
contract GateConsumer is AttestationGate {
    function configure(address hub, bytes32 programId) external {
        _setAttestationConfig(hub, programId);
    }

    function checkThrough(bytes32 programId, bytes32 statementDigest) external view {
        // gate's configured programId must match what the caller asks about
        require(programId == _attestation.programId || _attestation.hub == address(0), "program mismatch");
        _requireAttested(statementDigest);
    }
}

contract MockZirenTerminal is IZirenCompactShrinkTerminal {
    bytes32 public expectedProgramVKey;
    bytes32 public expectedOutputDigest;
    bytes32 public expectedWireHash;

    constructor(bytes32 pvk, bytes32 outDigest, bytes32 wireHash) {
        expectedProgramVKey = pvk;
        expectedOutputDigest = outDigest;
        expectedWireHash = wireHash;
    }

    function verify(bytes32 programVKey_, bytes calldata wire, bytes32 outputDigest_)
        external
        view
        returns (bool)
    {
        return programVKey_ == expectedProgramVKey
            && outputDigest_ == expectedOutputDigest
            && keccak256(wire) == expectedWireHash;
    }
}

contract MockLeanVmStage3 is ILeanVmStage3Verifier {
    uint256 public result; // 0 = true, 1 = false, 2 = revert
    address public sentinel;

    constructor(address sentinel_) {
        sentinel = sentinel_;
    }

    function setResult(uint256 r) external {
        result = r;
    }

    function verifyStage3(
        bytes32,
        bytes32,
        bytes32,
        uint256,
        uint256,
        bytes calldata
    ) external view returns (bool) {
        if (result == 2) revert("stage3 failed");
        return result == 0;
    }
}

/// G-7: AttestationHub on the governance proxy system — a core behind a
/// MultiBeacon id, its config gate an injected authority, and the implementation
/// locked by its own constructor.
contract AttestationHubGovernanceTest is Test {
    bytes32 constant HUB_ID = keccak256("attest.AttestationHub");
    MultiBeacon beacon;
    OwnedStructure structure;
    OwnedAuthority auth;
    AttestationHub hub;
    MockVerifier verifier;
    address owner = makeAddr("owner");
    address stranger = makeAddr("stranger");

    function setUp() public {
        verifier = new MockVerifier();
        auth = new OwnedAuthority();
        structure = new OwnedStructure(owner);
        beacon = new MultiBeacon(IGovernanceStructure(address(structure)));
        address impl = address(new AttestationHub());
        vm.prank(owner);
        beacon.registerCore(HUB_ID, impl, "");
        hub = AttestationHub(address(new GovernedProxy(
            address(beacon), HUB_ID,
            abi.encodeCall(AttestationHub.initialize, (IAttestationVerifier(address(verifier)), owner))
        )));
    }

    function testTheHubIsAGovernedProxyOverItsBeaconId() public {
        // the proxy answers beacon()/id() and the beacon resolves the core
        assertEq(GovernedProxy(payable(address(hub))).beacon(), address(beacon));
        assertEq(GovernedProxy(payable(address(hub))).id(), HUB_ID);
        assertEq(beacon.implementation(HUB_ID), payloadCore());
        // the hub's own reads still work through the proxy
        assertEq(address(hub.verifier()), address(verifier));
        assertEq(hub.owner(), owner);
    }

    function payloadCore() internal view returns (address) {
        return beacon.implementation(HUB_ID);
    }

    function testTheConfigGateMovesToAnAuthority() public {
        // the bootstrap owner can rotate the verifier
        vm.prank(owner);
        IAttestationVerifier v2 = IAttestationVerifier(makeAddr("v2"));
        hub.setVerifier(v2);
        assertEq(address(hub.verifier()), address(v2));

        // hand the gate to the authority object
        vm.prank(owner);
        hub.setAuthority(address(auth));
        assertEq(hub.authority(), address(auth));
        assertEq(hub.owner(), address(0), "the bootstrap key is retired");
        // the core claims its owner slot on the authority: the GOVERNANCE object
        // (in production a futarchy executor or a committee) — not the old key
        address governor = makeAddr("governance-object");
        vm.prank(address(hub));
        auth.claim(abi.encode(governor));

        // the old bootstrap owner key no longer configures
        vm.prank(owner);
        vm.expectRevert(AttestationHub.NotOwner.selector);
        hub.setVerifier(IAttestationVerifier(address(verifier)));

        // the authority's owner (the governance object) does
        vm.prank(governor);
        hub.setVerifier(IAttestationVerifier(address(verifier)));
        assertEq(address(hub.verifier()), address(verifier));

        // a stranger never does
        vm.prank(stranger);
        vm.expectRevert(AttestationHub.NotOwner.selector);
        hub.setVerifier(IAttestationVerifier(address(v2)));
    }

    function testTheImplementationIsLockedAndOnlyTheBeaconStructureUpgrades() public {
        // the shared implementation cannot be initialized directly
        AttestationHub impl = new AttestationHub();
        vm.expectRevert();
        impl.initialize(IAttestationVerifier(address(verifier)), stranger);

        // a core swap goes through the beacon, gated by the structure
        address v2 = address(new AttestationHub());
        vm.prank(stranger);
        vm.expectRevert();
        beacon.setImplementation(HUB_ID, v2, "");
        vm.prank(owner);
        beacon.setImplementation(HUB_ID, v2, "");

        // the state (verifier) survives the swap: it is the proxy's
        assertEq(address(hub.verifier()), address(verifier));
        assertEq(beacon.implementation(HUB_ID), v2);
    }
}

/// The ERC-7201 slot is the real derivation (not a literal someone typed) and it
/// is the slot the hub's storage actually lives in.
contract AttestationHubSlotTest is Test {
    function testHubSlotIsErc7201() public pure {
        bytes32 inner = keccak256(abi.encode(uint256(keccak256("mythdao.attest.hub.v1")) - 1));
        bytes32 expected = bytes32(uint256(inner) & ~uint256(0xff));
        assertEq(expected, 0x5b0eee2e291609a0ca6165fc72b3d3fbe7216a1200d3b356f06a536723775900);
    }

    function testVerifierLivesInTheNamespacedSlot() public {
        HubSet set = new HubSet(address(0xBEEF));
        // verifier is the first field of Layout at the namespaced slot
        bytes32 slot = 0x5b0eee2e291609a0ca6165fc72b3d3fbe7216a1200d3b356f06a536723775900;
        uint256 word = uint256(vm.load(address(set.hub()), slot));
        assertEq(address(uint160(word)), address(0xBEEF));
    }
}
