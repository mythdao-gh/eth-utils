// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {SignatureChecker} from "openzeppelin-contracts/contracts/utils/cryptography/SignatureChecker.sol";

/// AuthCore — the general authorized-action framework (utils PLAN §2.1).
///
/// Any contract action reduces to: an authorizer signed a typed structure,
/// valid in a time window, exactly once. This base provides:
///
/// - EIP-712 domain (name/version/chainId/verifyingContract) in ERC-7201
///   storage — proxy-safe (OZ's EIP712 uses immutables, which do NOT
///   propagate through beacons; ours lives in storage).
/// - Random 32-byte authorization nonces (never sequential).
/// - `_authorize`: consume-once + window check + SignatureChecker
///   (ecrecover for EOAs, ERC-1271 for contracts — our SLH-DSA accounts
///   answer raw-digest 1271, so 7,856-byte signatures need no special case).
/// - `cancelAuthorization` (permanent).
abstract contract AuthCore {
    /// keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)")
    bytes32 private constant DOMAIN_TYPEHASH = 0x8b73c3c69bb8fe3d512ecc4cf759cc79239f7b179b0ffacaa9a75d522b39400f;

    /// ERC-7201 slot: keccak256(abi.encode(uint256(keccak256("gkgo.auth.core.v1")) - 1)) & ~0xff
    bytes32 private constant CORE_SLOT = 0xb1e4a5e9b15268a01b5f04cf150fff9f0ff8f6b47fb66ce55a7af91247fff400;
    /// ERC-7201 slot for the EIP-712 domain name/version hashes.
    bytes32 private constant EIP712_SLOT = 0xcb5783081c9146f438ef72a42900568e3645228bebd133f22993ae405e032a00;

    struct CoreStorage {
        /// authorizer => nonce => 0 unused / 1 used / 2 canceled
        mapping(address => mapping(bytes32 => uint8)) state;
    }

    struct DomainStorage {
        bytes32 nameHash;
        bytes32 versionHash;
    }

    function _core() private pure returns (CoreStorage storage s) {
        assembly {
            s.slot := CORE_SLOT
        }
    }

    function _domain() private pure returns (DomainStorage storage s) {
        assembly {
            s.slot := EIP712_SLOT
        }
    }

    event AuthorizationUsed(address indexed authorizer, bytes32 indexed nonce);
    event AuthorizationCanceled(address indexed authorizer, bytes32 indexed nonce);

    /// Initialize the EIP-712 domain (call from the constructor/initializer
    /// with the token's name). Idempotent.
    function _initAuthDomain(string memory name) internal {
        DomainStorage storage d = _domain();
        d.nameHash = keccak256(bytes(name));
        d.versionHash = keccak256(bytes("1"));
    }

    function authorizationState(address authorizer, bytes32 nonce) external view returns (uint8) {
        return _core().state[authorizer][nonce];
    }

    function domainSeparator() public view returns (bytes32) {
        DomainStorage storage d = _domain();
        return keccak256(abi.encode(DOMAIN_TYPEHASH, d.nameHash, d.versionHash, block.chainid, address(this)));
    }

    /// The EIP-712 envelope digest for a struct hash.
    function _authDigest(bytes32 structHash) internal view returns (bytes32) {
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator(), structHash));
    }

    /// Verify-and-consume an authorization. Reverts on: not-yet-valid,
    /// expired, used/canceled nonce, bad signature. EIP-3009 window
    /// semantics (strictly after validAfter, strictly before validBefore).
    function _authorize(
        address authorizer,
        bytes32 structHash,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        bytes calldata sig
    ) internal {
        require(block.timestamp > validAfter, "auth: not yet valid");
        require(block.timestamp < validBefore, "auth: expired");
        CoreStorage storage c = _core();
        require(c.state[authorizer][nonce] == 0, "auth: used or canceled");
        c.state[authorizer][nonce] = 1;
        require(
            SignatureChecker.isValidSignatureNow(authorizer, _authDigest(structHash), sig), "auth: bad signature"
        );
        emit AuthorizationUsed(authorizer, nonce);
    }

    /// Permanently cancel an authorization (authorizer-callable only).
    function cancelAuthorization(bytes32 nonce) external {
        CoreStorage storage c = _core();
        require(c.state[msg.sender][nonce] == 0, "auth: used or canceled");
        c.state[msg.sender][nonce] = 2;
        emit AuthorizationCanceled(msg.sender, nonce);
    }
}
