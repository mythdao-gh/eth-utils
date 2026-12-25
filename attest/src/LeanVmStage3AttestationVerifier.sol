// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IAttestationVerifier} from "./IAttestationVerifier.sol";

/// @notice leanVM stage-3 recursive verifier call surface (leanVMSolidity's
///         `Stage3Verifier`, vendored/verified in relaned). Hash-based: P128
///         field, Keccak-GKR, LogUp-GKR, WHIR — no pairings or setup.
///
/// Interface only, deliberately: leanVMSolidity's repository has no LICENSE
/// file (SPDX MIT headers inside the .sol files), so the deployed verifier
/// address is supplied at construction rather than vendoring the code.
interface ILeanVmStage3Verifier {
    function verifyStage3(
        bytes32 expectedS3RootFixed,
        bytes32 expectedS2RootFixed,
        bytes32 expectedS1VkDigest,
        uint256 pubIn0,
        uint256 pubIn1,
        bytes calldata proof
    ) external view returns (bool);
}

/// @title LeanVmStage3AttestationVerifier — the leanVM hash-based backend for the hub.
///
/// The outer aggregator proof is a stock leanVM stage-3 proof (produced by
/// leanVMSolidity's pipeline). Its free public input is two field elements,
/// `(pubIn0, pubIn1)`, derived from the inner program's 32-byte public input
/// `pi` (the batch digest) and the inner bytecode's Fiat-Shamir IV:
///
/// ```
/// h      = keccak256(iv || pi)          // 64 bytes in, 32 out
/// pubIn0 = le_u128(h[0..16])            // two 128-bit halves, little-endian
/// pubIn1 = le_u128(h[16..32])
/// ```
///
/// (relaned confirmed this numerically on the dev16k fixture: the wrapped
/// aggregation guest takes the hash as its public input and asserts in-circuit
/// that `keccak_cells([iv0,iv1,pi0,pi1])` equals it.)
///
/// Caveats from the relayed design discussion, all enforced here:
/// - `verifyStage3` **reverts** on failure rather than returning false, so the
///   call is wrapped in try/catch and a revert means "not attested".
/// - the three roots and the inner bytecode IV are per-program constants pinned
///   in this contract's config — never taken from calldata (that would be
///   forgeable).
/// - the wrapped inner program is leanVMSolidity's fixed kbc=6/64-slot shape:
///   the batch digest maps into its `pi` slot, which is all a generic
///   attestation needs.
contract LeanVmStage3AttestationVerifier is IAttestationVerifier {
    ILeanVmStage3Verifier public immutable stage3;
    bytes32 public immutable expectedS3RootFixed;
    bytes32 public immutable expectedS2RootFixed;
    bytes32 public immutable expectedS1VkDigest;
    /// @notice The inner aggregator bytecode's Fiat-Shamir IV (32 bytes).
    bytes32 public immutable innerIv;

    constructor(
        ILeanVmStage3Verifier stage3_,
        bytes32 s3RootFixed_,
        bytes32 s2RootFixed_,
        bytes32 s1VkDigest_,
        bytes32 innerIv_
    ) {
        stage3 = stage3_;
        expectedS3RootFixed = s3RootFixed_;
        expectedS2RootFixed = s2RootFixed_;
        expectedS1VkDigest = s1VkDigest_;
        innerIv = innerIv_;
    }

    /// @inheritdoc IAttestationVerifier
    function verify(bytes32 batchDigest, bytes calldata attestation) external view returns (bool) {
        (uint256 pubIn0, uint256 pubIn1) = derivePubIn(innerIv, batchDigest);
        try stage3.verifyStage3(
            expectedS3RootFixed,
            expectedS2RootFixed,
            expectedS1VkDigest,
            pubIn0,
            pubIn1,
            attestation
        ) returns (bool ok) {
            return ok;
        } catch {
            return false;
        }
    }

    /// @notice `pubIn_i` from the inner bytecode IV and the 32-byte pi.
    function derivePubIn(bytes32 iv, bytes32 pi)
        public
        pure
        returns (uint256 pubIn0, uint256 pubIn1)
    {
        bytes32 h = keccak256(abi.encodePacked(iv, pi));
        uint128 lo;
        uint128 hi;
        for (uint256 i = 0; i < 16; i++) {
            lo |= uint128(uint8(h[i])) << uint128(8 * i);
            hi |= uint128(uint8(h[16 + i])) << uint128(8 * i);
        }
        return (uint256(lo), uint256(hi));
    }
}
