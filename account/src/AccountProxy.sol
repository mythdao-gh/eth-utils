// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title AccountProxy — the ERC-1967 proxy form of the account shell
/// @notice Same implementation target as the plain form. The proxy only holds
///         the implementation address; the backend slot and all component
///         storage live in the account's own (proxy) storage, set by
///         `initialize`. No admin: "upgrading" the shell is the user's choice
///         of implementation at deploy time, and the backend is switched through
///         the account's own authorized path.
contract AccountProxy {
    bytes32 private constant IMPLEMENTATION_SLOT =
        0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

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
