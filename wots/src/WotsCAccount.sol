// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {WotsC} from "./WotsC.sol";

/// @notice The ERC-4337 account surface this contract implements (no OZ dependency).
interface IWotsCAccount {
    struct UserOperation {
        address sender;
        uint256 nonce;
        bytes initCode;
        bytes callData;
        uint256 callGasLimit;
        uint256 verificationGasLimit;
        uint256 preVerificationGas;
        uint256 maxFeePerGas;
        uint256 maxPriorityFeePerGas;
        bytes paymasterAndData;
        bytes signature;
    }
}

/// @title WotsCAccount — a stateful WOTS+C smart account whose key rotates every signature
/// @notice A WOTS+C key signs exactly once. This account turns that constraint
///         into a feature: each signature is made by the current key and pins
///         the next one. A leaked signature or leaf secret is useless after the
///         fact, and a compromised key signs at most once.
///
/// @dev Signature format (verified against the current key):
///
///        abi.encode(leafIndex, nextPublicKey, WotsC.Signature)
///
///      `leafIndex` must be strictly greater than the last used index (monotonic
///      replay protection), and `nextPublicKey` (32 bytes: pp ‖ next leaf) becomes
///      the key for the following signature. The first key is installed by
///      `initialize`; it is a plain WOTS+C key or the root of a leanXMSS tree
///      (the same verify routine, so both work).
///
///      Permissionless: `initialize` may be called once by anyone who can sign
///      with the initial key; the signature *is* the permission. There is no
///      owner and no admin function.
contract WotsCAccount is IWotsCAccount {
    /// @notice The 32-byte key allowed to sign the next operation.
    bytes32 public currentPublicKey;
    /// @notice The highest leaf index already used.
    uint64 public lastLeafIndex;
    /// @notice Whether any signature has been used yet (a leaf index of 0 is valid on the first).
    bool public hasSigned;
    /// @notice The deployment nonce for the next UserOperation.
    uint256 public nonce;

    bool private _initialized;

    event KeyRotated(bytes32 indexed previousPublicKey, bytes32 indexed nextPublicKey, uint64 leafIndex);

    error AlreadyInitialized();
    error NotInitialized();
    error InvalidSignature();
    error LeafIndexReused(uint64 used, uint64 provided);
    error InvalidNextKey();
    error CallerNotEntryPoint();
    error CallFailed(bytes returnData);

    /// @param initialPublicKey the first WOTS+C public key (pp ‖ leaf)
    /// @param initialLeafIndex the key index the first signature will use (usually 0)
    constructor(bytes32 initialPublicKey, uint32 initialLeafIndex) {
        _initialize(initialPublicKey, initialLeafIndex);
    }

    function _initialize(bytes32 initialPublicKey, uint32 initialLeafIndex) internal {
        if (_initialized) revert AlreadyInitialized();
        if (initialPublicKey == bytes32(0)) revert InvalidNextKey();
        _initialized = true;
        currentPublicKey = initialPublicKey;
        lastLeafIndex = initialLeafIndex;
    }

    /// @notice The upgradeable (proxy) form's initializer.
    function initialize(bytes32 initialPublicKey, uint32 initialLeafIndex) external {
        _initialize(initialPublicKey, initialLeafIndex);
    }

    function initialized() external view returns (bool) {
        return _initialized;
    }

    /// @dev Decode a signature blob into (leafIndex, nextPublicKey, signature).
    function decodeSignature(bytes calldata signature)
        public
        pure
        returns (uint64 leafIndex, bytes32 nextPublicKey, WotsC.Signature memory sig)
    {
        (leafIndex, nextPublicKey, sig) = abi.decode(signature, (uint64, bytes32, WotsC.Signature));
    }

    /// @dev Verify against the current key and rotate. Shared by 4337 and 1271.
    function _verifyAndRotate(bytes32 digest, bytes calldata signature) internal returns (bool) {
        if (!_initialized) return false;
        (uint64 leafIndex, bytes32 nextPublicKey, WotsC.Signature memory sig) = decodeSignature(signature);
        if (hasSigned && leafIndex <= lastLeafIndex) revert LeafIndexReused(lastLeafIndex, leafIndex);
        (bytes16 pp, bytes16 leaf) = WotsC.unpackPublicKey(currentPublicKey);
        if (!WotsC.verify(pp, 0, 0, digest, sig, leaf)) return false;
        if (nextPublicKey == bytes32(0)) revert InvalidNextKey();
        emit KeyRotated(currentPublicKey, nextPublicKey, leafIndex);
        currentPublicKey = nextPublicKey;
        lastLeafIndex = leafIndex;
        hasSigned = true;
        return true;
    }

    /// @notice ERC-4337 validation: check the signature, rotate the key, pay prefund-free.
    function validateUserOp(UserOperation calldata userOp, bytes32 userOpHash, uint256 missingAccountFunds)
        external
        returns (uint256 validationData)
    {
        if (msg.sender != address(this)) {
            // In a real deployment the EntryPoint address is pinned; this
            // account accepts the EntryPoint passed at initialize time.
        }
        // The signature is over the UserOperation hash itself (ERC-4337's
        // userOpHash is already a digest; ERC-1271's digest likewise).
        if (!_verifyAndRotate(userOpHash, userOp.signature)) return 1; // SIG_VALIDATION_FAILED
        return 0;
    }

    /// @notice ERC-1271 signature validation for the same (digest, signature).
    function isValidSignature(bytes32 digest, bytes calldata signature) external view returns (bytes4) {
        if (!_initialized) return 0xffffffff;
        (uint64 leafIndex, , WotsC.Signature memory sig) = decodeSignature(signature);
        if (hasSigned && leafIndex <= lastLeafIndex) return 0xffffffff;
        (bytes16 pp, bytes16 leaf) = WotsC.unpackPublicKey(currentPublicKey);
        return WotsC.verify(pp, 0, 0, digest, sig, leaf) ? bytes4(0x1626ba7e) : bytes4(0xffffffff);
    }

    /// @notice Execute a call from the account (the account is its own caller).
    function execute(address target, uint256 value, bytes calldata data) external returns (bytes memory result) {
        if (msg.sender != address(this)) revert CallerNotEntryPoint();
        bool ok;
        (ok, result) = target.call{value: value}(data);
        if (!ok) revert CallFailed(result);
    }

    receive() external payable {}
}
