// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title IGovernanceAuthority — the config seam a core consults
/// @notice The shape from `sc`'s `IAuthorityModule`: the authority decides
///         whether `caller` may invoke `selector` on `core` with `data`. A core
///         stores one authority (set at initialize, changeable only by the
///         authority itself); `address(0)` means "no config — immutable".
interface IGovernanceAuthority {
    function isAuthorized(address core, address caller, bytes4 selector, bytes calldata data)
        external
        view
        returns (bool);

    /// @notice Where a core's fees go; address(0) burns.
    function feeRecipient(address core) external view returns (address);
}
