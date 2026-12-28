// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title IGovernedProxy — the read shape a dApp/reader verifies against
/// @notice Read the beacon, the proxy's id, and the id's implementation to pin
///         the code a proxy runs: `beacon` + `id` + `implementation(id)`. A
///         non-proxy address answers with zero/empty (the reader treats that as
///         "not a governed proxy").
interface IGovernedProxy {
    function beacon() external view returns (address);
    function id() external view returns (bytes32);
    function implementation() external view returns (address);
}
