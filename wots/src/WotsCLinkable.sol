// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {WotsC} from "./WotsC.sol";

/// @title WotsCLinkable — a contract configured ONCE, trustlessly, by a WOTS+C signature
/// @notice The dependency-cycle problem: A needs B's address and B needs A's, and
///         neither address exists before the other is deployed. The fix is a
///         pre-signed WOTS+C signature presented at construction: the one-time
///         key signs the exact counterpart address, so the link cannot be forged
///         or replayed, and it is consumed before the contract has any state.
///
/// @dev A concrete contract (deployable as-is for the plain form; an
///      implementation target for the proxy form).
///      A link is a directed edge `(role, this, counterpart)`. The signature
///      covers `keccak256("mythdao.link.v1", role, address(this), counterpart)`,
///      so a signature made for one (contract, counterpart, role) is useless for
///      any other. Because WOTS+C keys sign once, one key = one link. A cycle of
///      N edges is N keys, independently auditable.
///
///      This base is used by both the plain and the upgradeable (proxy) form:
///      the constructor carries no link; `initializeLink` is the one-time entry
///      point and reverts if already linked. A factory can deploy and initialize
///      in one transaction; the address is then predictable (CREATE from the
///      factory, or CREATE2 with fixed init code) *before* the signature exists,
///      which is what makes `address(this)` inside the signed context work.
contract WotsCLinkable {
    struct Link {
        bytes32 publicKey;   // 32-byte WotsC public key (pp ‖ leaf) that signed
        address counterpart;
        bytes32 role;
        bool linked;
    }

    Link internal _link;

    event LinkRegistered(address indexed counterpart, bytes32 role, bytes32 publicKey);

    error AlreadyLinked();
    error LinkSignatureInvalid();
    error LinkCounterpartZero();

    /// @dev The context a link signature commits to.
    function linkContext(bytes32 role, address self, address counterpart) public pure returns (bytes32) {
        return keccak256(abi.encode("mythdao.link.v1", role, self, counterpart));
    }

    /// @notice The proxy/initializer entry point (same arguments as the
    ///         constructor form); reverts if the contract is already linked.
    function initializeLink(address counterpart, bytes32 publicKey, WotsC.Signature memory sig, bytes32 role) external {
        _initializeLink(counterpart, publicKey, sig, role);
    }

    /// @notice Verify a one-time WOTS+C link signature and register the link.
    /// @param counterpart the other contract's address (must be non-zero)
    /// @param publicKey the 32-byte WOTS+C public key (pp ‖ leaf)
    /// @param sig the signature over the context
    /// @param role a caller-chosen domain tag (e.g. "A->B")
    function _initializeLink(address counterpart, bytes32 publicKey, WotsC.Signature memory sig, bytes32 role) internal {
        if (_link.linked) revert AlreadyLinked();
        if (counterpart == address(0)) revert LinkCounterpartZero();
        bytes32 context = linkContext(role, address(this), counterpart);
        (bytes16 pp, bytes16 leaf) = WotsC.unpackPublicKey(publicKey);
        if (!WotsC.verify(pp, 0, 0, context, sig, leaf)) revert LinkSignatureInvalid();
        _link = Link({publicKey: publicKey, counterpart: counterpart, role: role, linked: true});
        emit LinkRegistered(counterpart, role, publicKey);
    }

    /// @notice The registered link (reverts if unlinked? no — zeroed).
    function link() external view returns (Link memory) {
        return _link;
    }

    /// @notice Whether this contract has been linked.
    function isLinked() external view returns (bool) {
        return _link.linked;
    }
}
