// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title WotsCProxy — a minimal ERC-1967 upgradeable proxy for the WOTS+C contracts
/// @notice The upgradeable form of `WotsCAccount`, `WotsCLinkable`, and
///         `WotsCRegistry`: one implementation target per contract, shared by
///         every deployment. The proxy is upgradeable only through the
///         implementation's own `upgrade` hook (none by default — upgradeability
///         is a deployment choice, and no admin exists here).
///
/// @dev The proxy target is the implementation address. Deployments are
///      permissionless: anyone can deploy a proxy bound to an implementation,
///      then call `initialize` with a valid WOTS+C signature. The package has
///      no owner and no upgradeable admin.
contract WotsCProxy {
    /// @dev ERC-1967 implementation slot.
    bytes32 private constant IMPLEMENTATION_SLOT =
        0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    /// @param implementation the implementation target (the package's own)
    /// @param initCall the initialize calldata, or empty
    constructor(address implementation, bytes memory initCall) {
        bytes32 slot = IMPLEMENTATION_SLOT;
        assembly ("memory-safe") {
            sstore(slot, implementation)
        }
        if (initCall.length > 0) {
            (bool ok, bytes memory reason) = implementation.delegatecall(initCall);
            if (!ok) revert InitFailed(reason);
        }
    }

    error InitFailed(bytes reason);

    /// @notice The implementation this proxy targets.
    function implementation() external view returns (address impl) {
        bytes32 slot = IMPLEMENTATION_SLOT;
        assembly ("memory-safe") {
            impl := sload(slot)
        }
    }

    fallback() external payable {
        bytes32 slot = IMPLEMENTATION_SLOT;
        assembly ("memory-safe") {
            let impl := sload(slot)
            calldatacopy(0, 0, calldatasize())
            let ok := delegatecall(gas(), impl, 0, calldatasize(), 0, 0)
            returndatacopy(0, 0, returndatasize())
            if iszero(ok) { revert(0, returndatasize()) }
            return(0, returndatasize())
        }
    }

    receive() external payable {}
}
