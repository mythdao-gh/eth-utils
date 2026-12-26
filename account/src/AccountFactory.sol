// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Account} from "./Account.sol";
import {AccountProxy} from "./AccountProxy.sol";

/// @title AccountFactory — permissionless deploys of the account shell
/// @notice Two forms, one implementation target: the plain account (constructor)
///         and the ERC-1967 proxy (initialize). No owner, no allowlist — a
///         deployment is only as privileged as the initial signature.
contract AccountFactory {
    event Deployed(address indexed instance, bool proxy, address indexed backend, address entryPoint);

    /// @notice Deploy the plain form.
    function deployPlain(address backend, address entryPoint) external returns (address instance) {
        instance = address(new Account(backend, entryPoint));
        emit Deployed(instance, false, backend, entryPoint);
    }

    /// @notice Deploy the proxy form; the implementation target is shared.
    function deployProxy(address implementation, address backend, address entryPoint)
        external
        returns (address instance)
    {
        bytes memory init = abi.encodeCall(Account.initialize, (backend, entryPoint));
        instance = address(new AccountProxy(implementation, init));
        emit Deployed(instance, true, backend, entryPoint);
    }
}
