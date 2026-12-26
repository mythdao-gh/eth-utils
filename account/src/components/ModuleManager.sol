// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC7579Module, IERC7579AccountConfig, IERC7579ModuleConfig} from "../interfaces/IERC7579.sol";

/// @title ModuleManager — the ERC-7579 module system for the thin shell
/// @notice One shared component every account kind composes. Modules are stored
///         in ERC-7201-namespaced slots so installing/removing one never collides
///         with another component's storage. No owner: install/uninstall are
///         account-authorized (the shell only reaches them through a validated
///         account action).
///
/// @dev Module types (ERC-7579): 1 validator, 2 executor, 4 hook, 6 fallback,
///      and 11 = frame validator (ERC-8286).
library ModuleManager {
    /// @dev ERC-7201: keccak256(abi.encode(uint256(keccak256("mythdao.account.modules.v1")) - 1)) & ~0xff
    bytes32 internal constant MODULES_SLOT =
        0x4a5577e176c1b69d07d61e50ec87f3d9bf9d5edbfab65d72cecba9b9579e7c00;

    struct Layout {
        /// @dev moduleTypeId -> module -> installed
        mapping(uint256 => mapping(address => bool)) installed;
        /// @dev moduleTypeId -> ordered list of installed modules (for iteration)
        mapping(uint256 => address[]) list;
        /// @dev the account's ERC-7579 identity
        string accountId;
        /// @dev the account's execution route (0 protocol, 1 contract)
        uint8 executionRoute;
    }

    error NotInstalled(uint256 moduleTypeId, address module);
    error AlreadyInstalled(uint256 moduleTypeId, address module);
    error UnsupportedModuleType(uint256 moduleTypeId);
    error ModuleCallFailed();

    function store() internal pure returns (Layout storage l) {
        assembly ("memory-safe") {
            l.slot := MODULES_SLOT
        }
    }

    function isInstalled(uint256 moduleTypeId, address module) internal view returns (bool) {
        return store().installed[moduleTypeId][module];
    }

    function installedModules(uint256 moduleTypeId) internal view returns (address[] memory) {
        return store().list[moduleTypeId];
    }

    /// @notice Install a module of `moduleTypeId`; calls `onInstall(initData)`.
    function install(uint256 moduleTypeId, address module, bytes calldata initData) internal {
        if (module == address(0)) revert UnsupportedModuleType(moduleTypeId);
        Layout storage l = store();
        if (l.installed[moduleTypeId][module]) revert AlreadyInstalled(moduleTypeId, module);
        // The module must declare its own type (ERC-7579 lifecycle check).
        (bool ok, bytes memory ret) = module.staticcall(abi.encodeWithSelector(IERC7579Module.isModuleType.selector, moduleTypeId));
        if (!ok || ret.length < 32 || abi.decode(ret, (bool)) == false) revert UnsupportedModuleType(moduleTypeId);
        l.installed[moduleTypeId][module] = true;
        l.list[moduleTypeId].push(module);
        (ok, ret) = module.call(abi.encodeWithSelector(IERC7579Module.onInstall.selector, initData));
        if (!ok) revert ModuleCallFailed();
    }

    /// @notice Uninstall a module; calls `onUninstall(deInitData)`.
    function uninstall(uint256 moduleTypeId, address module, bytes calldata deInitData) internal {
        Layout storage l = store();
        if (!l.installed[moduleTypeId][module]) revert NotInstalled(moduleTypeId, module);
        l.installed[moduleTypeId][module] = false;
        address[] storage list = l.list[moduleTypeId];
        for (uint256 i = 0; i < list.length; i++) {
            if (list[i] == module) {
                list[i] = list[list.length - 1];
                list.pop();
                break;
            }
        }
        (bool ok,) = module.call(abi.encodeWithSelector(IERC7579Module.onUninstall.selector, deInitData));
        if (!ok) revert ModuleCallFailed();
    }

    function accountId() internal view returns (string memory) {
        return store().accountId;
    }

    function setAccountId(string memory id) internal {
        store().accountId = id;
    }

    function executionRoute() internal view returns (uint8) {
        return store().executionRoute;
    }

    function setExecutionRoute(uint8 route) internal {
        store().executionRoute = route;
    }
}
