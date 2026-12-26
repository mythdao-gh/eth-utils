// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {WotsC} from "./WotsC.sol";
import {WotsCLinkable} from "./WotsCLinkable.sol";
import {WotsCAccount} from "./WotsCAccount.sol";
import {WotsCProxy} from "./WotsCProxy.sol";

/// @title WotsCLinkFactory — permissionless deployment of linked contracts
/// @notice Deploys the plain and the upgradeable (proxy) form of a
///         `WotsCLinkable` with the SAME constructor/initialize shape, so a
///         dependency cycle can be wired with one signature per edge.
contract WotsCLinkFactory {
    event Deployed(address indexed instance, address indexed implementation, bool upgradeable);

    /// @notice Deploy the plain form, linked at construction.
    function deployPlain(address counterpart, bytes32 publicKey, WotsC.Signature memory sig, bytes32 role)
        external
        returns (address instance)
    {
        WotsCLinkable deployed = new WotsCLinkable();
        deployed.initializeLink(counterpart, publicKey, sig, role);
        instance = address(deployed);
        emit Deployed(instance, address(0), false);
    }

    /// @notice Deploy the upgradeable form (proxy), linked at construction.
    function deployProxy(address implementation, address counterpart, bytes32 publicKey, WotsC.Signature memory sig, bytes32 role)
        external
        returns (address instance)
    {
        bytes memory init = abi.encodeWithSelector(WotsCLinkable.initializeLink.selector, counterpart, publicKey, sig, role);
        WotsCProxy proxy = new WotsCProxy(implementation, init);
        instance = address(proxy);
        emit Deployed(instance, implementation, true);
    }

    /// @notice Deploy the plain and proxy forms of an account (permissionless).
    function deployAccountPlain(bytes32 initialPublicKey, uint32 initialLeafIndex) external returns (address) {
        return address(new WotsCAccount(initialPublicKey, initialLeafIndex));
    }

    function deployAccountProxy(address implementation, bytes32 initialPublicKey, uint32 initialLeafIndex)
        external
        returns (address)
    {
        bytes memory init = abi.encodeWithSelector(WotsCAccount.initialize.selector, initialPublicKey, initialLeafIndex);
        return address(new WotsCProxy(implementation, init));
    }
}


