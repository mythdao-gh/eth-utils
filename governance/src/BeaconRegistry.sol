// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title BeaconRegistry — optional per-project log: name => (beacon, id)
/// @notice A read-only registry a deploy writes so dApps can look up a
///         contract's beacon + id by name. Entries are written once by the
///         deployer (`admin`) and never change (a re-deploy writes a new name).
///         NOT a trust source: anyone can deploy their own registry; a dApp
///         verifies a proxy by reading its OWN ERC-1967 beacon slot + id
///         (`readGovernedProxy`), and the registry is only a convenience index.
contract BeaconRegistry {
    address public immutable admin;
    constructor() { admin = msg.sender; }

    struct Entry {
        address beacon;
        bytes32 id;
        address proxy;
    }

    mapping(bytes32 name => Entry) internal _entries;
    bytes32[] internal _names;

    event Registered(bytes32 indexed name, address beacon, bytes32 id, address proxy);

    error AlreadyRegistered(bytes32 name);
    error NotAdmin();

    function register(bytes32 name, address beacon, bytes32 id, address proxy) external {
        if (msg.sender != admin) revert NotAdmin();
        if (_entries[name].beacon != address(0)) revert AlreadyRegistered(name);
        _entries[name] = Entry({beacon: beacon, id: id, proxy: proxy});
        _names.push(name);
        emit Registered(name, beacon, id, proxy);
    }

    function get(bytes32 name) external view returns (Entry memory) {
        return _entries[name];
    }

    function count() external view returns (uint256) {
        return _names.length;
    }

    function nameAt(uint256 i) external view returns (bytes32) {
        return _names[i];
    }

    /// @notice the pinned id string convention: keccak256(utf8("<repo>.<Contract>"))
    function idFor(string memory name) external pure returns (bytes32) {
        return keccak256(bytes(name));
    }
}
