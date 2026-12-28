// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title IGovernanceStructure — what may upgrade a contract in a MultiBeacon set
/// @notice A structure is a small contract (or a governance object) attached to
///         a `MultiBeacon` (as the default, or to one `id`). The beacon itself
///         holds no owner: every `setImplementation` / `setStructure` /
///         `registerCore` consults the structure for that id.
///
///         `proof` is opaque to the structure — the committee's signature set,
///         a futarchy decision reference, an authority's evidence. The structure
///         interprets it; the beacon only checks the boolean.
interface IGovernanceStructure {
    /// @notice May `caller` replace the core of `id` with `next` (with `proof`)?
    /// @param id the contract id in the set
    /// @param caller the msg.sender asking for the upgrade
    /// @param next the implementation being installed
    /// @param proof structure-specific authorization evidence
    function isAuthorized(bytes32 id, address caller, address next, bytes calldata proof)
        external
        view
        returns (bool);

    /// @notice May `caller` change the structure of `id` (or add an id)?
    /// @param id the contract id the structure change applies to
    /// @dev The beacon gates `setStructure(id, …)` with the **current**
    ///      structure of that id (not the default), so a `NullStructure` is
    ///      permanently frozen. `registerCore(id, …)` is gated with the
    ///      **default** structure's `canSetStructure(id, …)`. `id` is passed
    ///      through so a structure can bind an authorization to one id.
    function canSetStructure(bytes32 id, address caller, bytes calldata proof) external view returns (bool);
}
