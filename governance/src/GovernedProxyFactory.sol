// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {GovernedProxy} from "./GovernedProxy.sol";

/// @title GovernedProxyFactory — deterministic deploys of GovernedProxy
/// @notice CREATE2 over the deployer + salt so a proxy's address is predictable
///         (and a per-id salt scheme is the deployer's choice). No governance:
///         the factory is a deployer.
contract GovernedProxyFactory {
    event Deployed(address indexed proxy, address indexed beacon, bytes32 indexed id, bytes32 salt);

    function deploy(address beacon, bytes32 id, bytes calldata initData, bytes32 salt)
        external
        returns (address proxy)
    {
        proxy = address(new GovernedProxy{salt: salt}(beacon, id, initData));
        emit Deployed(proxy, beacon, id, salt);
    }

    function predict(address beacon, bytes32 id, bytes calldata initData, bytes32 salt)
        external
        view
        returns (address)
    {
        return address(
            uint160(
                uint256(
                    keccak256(
                        abi.encodePacked(
                            bytes1(0xff), address(this), salt, keccak256(abi.encodePacked(type(GovernedProxy).creationCode, abi.encode(beacon, id, initData)))
                        )
                    )
                )
            )
        );
    }
}
