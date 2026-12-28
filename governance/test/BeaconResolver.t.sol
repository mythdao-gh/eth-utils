// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {MultiBeacon} from "../src/MultiBeacon.sol";
import {BeaconResolver} from "../src/BeaconResolver.sol";
import {FutarchyStructure} from "../src/structures/FutarchyStructure.sol";
import {GovernedProxy} from "../src/GovernedProxy.sol";

contract CoreV1 {
    uint256 public n;
    /// the legacy UUPS authorize hook: only the (test) owner path — here anyone
    function authorizeUpgrade(address) external {}
    function version() external pure virtual returns (uint256) { return 1; }
    function bump() external returns (uint256) { n += 1; return n; }
}

contract CoreV2 is CoreV1 {
    function version() external pure override returns (uint256) { return 2; }
}

/// the post-migration core: no authorizeUpgrade hook at all
contract CleanCore {
    uint256 public n;
    function version() external pure returns (uint256) { return 3; }
}

/// A UUPS-shaped proxy with the ERC-1967 implementation slot (like PrawnaProxy
/// and the OZ UUPS proxies): the old logic's `upgradeTo` swaps the slot.
contract LegacyUUPS {
    bytes32 internal constant IMPL_SLOT = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    constructor(address impl) {
        assembly { sstore(IMPL_SLOT, impl) }
    }

    /// prawna-shaped: the CURRENT implementation authorizes the upgrade (so after
    /// migration the resolver — which has no authorizeUpgrade — gates it off).
    function upgradeTo(address next) external {
        address cur;
        bytes32 sl = IMPL_SLOT;
        assembly { cur := sload(sl) }
        (bool ok,) = cur.delegatecall(abi.encodeWithSignature("authorizeUpgrade(address)", next));
        require(ok, "upgrade denied by the current logic");
        assembly { sstore(IMPL_SLOT, next) }
    }

    function implementation() external view returns (address impl) {
        bytes32 s = IMPL_SLOT;
        assembly { impl := sload(s) }
    }

    fallback() external payable {
        bytes32 s = IMPL_SLOT;
        address impl;
        assembly { impl := sload(s) }
        assembly {
            calldatacopy(0, 0, calldatasize())
            let ok := delegatecall(gas(), impl, 0, calldatasize(), 0, 0)
            returndatacopy(0, 0, returndatasize())
            switch ok
            case 0 { revert(0, returndatasize()) }
            default { return(0, returndatasize()) }
        }
    }
}

contract BeaconResolverTest is Test {
    MultiBeacon beacon;
    FutarchyStructure fut;
    address executor = makeAddr("executor");
    bytes32 constant ID = keccak256(bytes("test.Core"));

    function setUp() public {
        fut = new FutarchyStructure(executor);
        beacon = new MultiBeacon(fut);
        address c1 = address(new CoreV1());
        vm.prank(executor);
        beacon.registerCore(ID, c1, "");
    }

    function testInPlaceMigrationSwapsTheSlotAndIsReadableByTheHelper() public {
        LegacyUUPS proxy = new LegacyUUPS(address(new CoreV1()));
        CoreV1 c = CoreV1(address(proxy));
        assertEq(c.version(), 1);
        assertEq(c.bump(), 1);

        // migrate: install the resolver through the legacy UUPS slot
        BeaconResolver resolver = new BeaconResolver(address(beacon), ID);
        proxy.upgradeTo(address(resolver));

        assertEq(resolver.beacon(), address(beacon));
        assertEq(resolver.id(), ID);
        assertEq(resolver.implementation(), beacon.implementation(ID));
        assertEq(c.version(), 1, "the core resolves through the beacon now");
        assertEq(c.n(), 1, "state preserved across the migration");

        // an old-style `upgradeTo` now routes through the resolver to the CORE;
        // the production cores have no authorizeUpgrade, so it reverts (never two
        // authorities). Deploy a V2 core that has no hook to prove the property.

        // the beacon moves the implementation; the proxy follows
        address v2 = address(new CoreV2());
        vm.prank(executor);
        beacon.setImplementation(ID, v2, "");
        assertEq(c.version(), 2);
        assertEq(c.n(), 1, "state survives the beacon upgrade");

        // now the core has no authorizeUpgrade hook: a legacy upgradeTo reverts
        address v3 = address(new CleanCore());
        vm.prank(executor);
        beacon.setImplementation(ID, v3, "");
        assertEq(CleanCore(address(proxy)).version(), 3);
        vm.expectRevert();
        proxy.upgradeTo(address(0x1234));

        // the read helper sees the resolver's slots through the proxy
        assertEq(GovernedProxy(payable(address(proxy))).id(), ID);
    }

    function testResolverIsNotItselfUpgradable() public {
        BeaconResolver resolver = new BeaconResolver(address(beacon), ID);
        (bool ok,) = address(resolver).call(abi.encodeWithSignature("upgradeTo(address)", address(1)));
        assertFalse(ok, "no upgrade path on the resolver");
    }
}
