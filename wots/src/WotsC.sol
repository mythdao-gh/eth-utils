// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title WotsC — WOTS+C one-time signatures over Keccak-256 (leanXMSS parameters)
/// @notice The mythdao standard (spec/SPEC-wots-c.md): `v` hash chains of
///         `2^w - 1` steps and a target-sum code in place of a Winternitz
///         checksum. The tweakable hash is
///         `Th(P, A, M) = truncate_16(Keccak256(P | A | M))`, with the 16-byte
///         address `A = [lo:4 LE | hi:3 LE | t | step<<5 | 0:8]`.
///
/// @dev The verifier is written for the EVM's memory model: every 16-byte digest
///      is a `bytes16` held two to a word, all hashing is one `keccak256` per
///      `Th` call over a contiguous scratch buffer, and nothing allocates inside
///      the chain loop. `verify` returns false (never reverts) on any malformed
///      signature, so a caller can treat it as a boolean oracle.
library WotsC {
    /// @notice digest length (bytes)
    uint256 internal constant N = 16;
    /// @notice public parameter length (bytes)
    uint256 internal constant PUBLIC_PARAM_LEN = 16;
    uint256 internal constant ADDRESS_LEN = 16;
    /// @notice digit size in bits
    uint256 internal constant W = 2;
    /// @notice one more than the steps of a chain
    uint256 internal constant CHAIN_LEN = 4;
    /// @notice the digest's digits
    uint256 internal constant DIGITS = 64;
    /// @notice the last digits, which the signer grinds to zero
    uint256 internal constant ZERO_DIGITS = 6;
    /// @notice the chains of a one-time key
    uint256 internal constant V = 58;
    /// @notice the sum of every codeword's `V` digits
    uint256 internal constant TARGET_SUM = 106;

    /// @notice `v` as 16 little-endian bytes.
    function le16(uint256 v) internal pure returns (bytes16 out) {
        uint128 r;
        for (uint256 k = 0; k < 16; k++) {
            r |= uint128(uint8(v >> (8 * k))) << uint128(8 * (15 - k));
        }
        out = bytes16(r);
    }

    uint8 internal constant TWEAK_PRF = 0;
    uint8 internal constant TWEAK_CHAIN = 1;
    uint8 internal constant TWEAK_LEAF = 2;
    uint8 internal constant TWEAK_MSG = 12;

    /// @notice A signature: the 16-byte randomizer and 58 chain values.
    struct Signature {
        bytes16 randomizer;
        bytes16[58] values;
    }

    /// @notice The 16-byte address for (type, hi, lo), optional chain step.
    /// @dev Little-endian fields: `[lo:4 LE | hi:3 LE | t | step<<5 | 0:8]`.
    function addressOf(uint8 t, uint32 hi, uint32 lo, uint8 step) internal pure returns (bytes16) {
        uint128 v;
        for (uint256 i = 0; i < 4; i++) {
            v |= uint128(uint8(lo >> (8 * i))) << (8 * (15 - i));
        }
        for (uint256 i = 0; i < 3; i++) {
            v |= uint128(uint8(hi >> (8 * i))) << (8 * (15 - 4 - i));
        }
        v |= uint128(uint8(t | (step << 5))) << (8 * (15 - 7));
        return bytes16(v);
    }

    /// @dev `Th(P, A, payload) = truncate_16(Keccak256(P | A | payload))` over a
    ///      contiguous scratch buffer at `scratch`, avoiding per-call allocation.
    function th(bytes16 pp, bytes16 a, bytes memory payload, uint256 ptr) private pure returns (bytes16 out) {
        assembly ("memory-safe") {
            mstore(add(ptr, 0x00), pp)
            mstore(add(ptr, 0x10), a)
            let n := mload(payload)
            let src := add(payload, 0x20)
            // copy payload bytes after the 32-byte prefix
            for { let i := 0 } lt(i, n) { i := add(i, 0x20) } {
                mstore(add(ptr, add(0x20, i)), mload(add(src, i)))
            }
            out := and(keccak256(ptr, add(0x20, n)), 0xffffffffffffffffffffffffffffffff00000000000000000000000000000000)
        }
    }

    /// @notice `Th(P, A, M)` for a two-part payload (used by the message digest).
    function th2(bytes16 pp, bytes16 a, bytes32 head, bytes16 tail, uint256 ptr) private pure returns (bytes16 out) {
        assembly ("memory-safe") {
            mstore(ptr, pp)
            mstore(add(ptr, 0x10), a)
            mstore(add(ptr, 0x20), head)
            mstore(add(ptr, 0x40), tail)
            out := and(keccak256(ptr, 0x50), 0xffffffffffffffffffffffffffffffff00000000000000000000000000000000)
        }
    }

    /// @notice The 16-byte message digest key `e` on `layer` signs:
    ///         `Th(P, msgAddress, message | randomizer)`.
    function messageDigest(bytes16 pp, uint256 layer, uint32 e, bytes32 message, bytes16 randomizer, uint256 ptr)
        internal
        pure
        returns (bytes16)
    {
        bytes16 a = addressOf(TWEAK_MSG, uint32(layer * (1 << 23)), e, 0);
        return th2(pp, a, message, randomizer, ptr);
    }

    /// @notice Whether a 16-byte digest (read little-endian as u128) is a codeword:
    ///         its digits past the V-th are zero and the first V sum to TARGET_SUM.
    function isCodeword(bytes16 d) internal pure returns (bool) {
        uint256 v = uint256(uint128(d));
        // flip endianness of the 16 bytes into a u128 value
        uint128 le;
        for (uint256 i = 0; i < 16; i++) {
            le |= uint128(uint8(d[i])) << uint128(8 * i);
        }
        v = uint256(le);
        if (v >> (W * V) != 0) return false;
        uint256 sum = 0;
        for (uint256 i = 0; i < V; i++) {
            sum += (v >> (W * i)) & 3;
        }
        return sum == TARGET_SUM;
    }

    /// @notice The first V 2-bit digits of a codeword digest, little-endian.
    function codeword(bytes16 d) internal pure returns (uint8[58] memory x) {
        uint128 le;
        for (uint256 i = 0; i < 16; i++) {
            le |= uint128(uint8(d[i])) << uint128(8 * i);
        }
        uint256 v = uint256(le);
        for (uint256 i = 0; i < 58; i++) {
            x[i] = uint8((v >> (W * i)) & 3);
        }
    }

    /// @dev One chain step: `Th(P, chainAddress(from), value | index)`.
    function step(bytes16 pp, uint256 layer, uint32 e, uint256 index, uint256 from, bytes16 value, uint256 ptr)
        private
        pure
        returns (bytes16 out)
    {
        bytes16 a = addressOf(TWEAK_CHAIN, uint32(layer * (1 << 23)), e, uint8(from));
        // payload = value (16 B) | index as 16-byte LE (the index, then zeros).
        bytes16 idx = le16(index);
        assembly ("memory-safe") {
            mstore(ptr, pp)
            mstore(add(ptr, 0x10), a)
            mstore(add(ptr, 0x20), value)
            mstore(add(ptr, 0x30), idx)
            out := and(keccak256(ptr, 0x40), 0xffffffffffffffffffffffffffffffff00000000000000000000000000000000)
        }
    }

    /// @notice The Merkle leaf of a one-time key: `Th(P, leafAddress(e), ends)`.
    function leafHash(bytes16 pp, uint256 layer, uint32 e, bytes16[58] memory ends, uint256 ptr)
        internal
        pure
        returns (bytes16 out)
    {
        bytes16 a = addressOf(TWEAK_LEAF, uint32(layer * (1 << 23)), e, 0);
        // Ends are packed 16 bytes each, two to a word: word k holds ends[2k]
        // (high half) and ends[2k+1] (low half).
        assembly ("memory-safe") {
            mstore(ptr, pp)
            mstore(add(ptr, 0x10), a)
            for { let i := 0 } lt(i, 58) { i := add(i, 1) } {
                // load ends[i] as a left-aligned word and shift into place
                let word := mload(add(ends, mul(i, 0x20)))
                mstore(add(add(ptr, 0x20), mul(i, 0x10)), word)
            }
            out := and(keccak256(ptr, add(0x20, mul(58, 0x10))), 0xffffffffffffffffffffffffffffffff00000000000000000000000000000000)
        }
    }

    /// @notice The leaf a claimed signature recovers, or zero if its digest is
    ///         not a codeword.
    /// @dev The returned `ok` distinguishes zero-leaf from a valid leaf that
    ///      happens to hash to zero.
    ///
    ///      The hot path is one assembly routine: the three chain-step
    ///      addresses are shared by every chain (they depend only on layer, e,
    ///      and the step count), the little-endian index word is computed once
    ///      per chain, and the ends are packed 16 bytes each into the leaf input
    ///      buffer directly (no per-step allocation).
    function recoverLeaf(bytes16 pp, uint256 layer, uint32 e, bytes32 message, Signature memory sig, uint256 ptr)
        internal
        pure
        returns (bytes16 leaf, bool ok)
    {
        assembly ("memory-safe") {
            // putAddr writes a 32-byte zeroed slot then the 8 address bytes;
            // buffers are laid out so that the zeroing never hits live data.
            function putAddr(dst, lo, hi, t, step) {
                // [lo:4 LE | hi:3 LE | t | step<<5 | 0:8]; Yul byte(0,x) is the MSB.
                mstore(dst, 0)
                mstore8(add(dst, 0), byte(31, lo))
                mstore8(add(dst, 1), byte(30, lo))
                mstore8(add(dst, 2), byte(29, lo))
                mstore8(add(dst, 3), byte(28, lo))
                mstore8(add(dst, 4), byte(31, hi))
                mstore8(add(dst, 5), byte(30, hi))
                mstore8(add(dst, 6), byte(29, hi))
                mstore8(add(dst, 7), or(t, shl(5, step)))
            }

            let hiField := shl(23, layer)
            let loE := e

            // ---- digest (its own buffer at ptr+0x00) ----
            mstore(ptr, pp)
            putAddr(add(ptr, 0x10), loE, hiField, 12, 0)
            mstore(add(ptr, 0x20), message)
            mstore(add(ptr, 0x40), mload(sig))
            let d := and(keccak256(ptr, 0x50), shl(128, 0xffffffffffffffffffffffffffffffff))

            // digest bytes little-endian -> u128
            let v := 0
            for { let i := 0 } lt(i, 16) { i := add(i, 1) } {
                v := or(shl(8, v), byte(sub(15, i), d))
            }
            let good := iszero(shr(116, v))
            let sum := 0
            for { let i := 0 } lt(i, 58) { i := add(i, 1) } {
                sum := add(sum, and(shr(mul(2, i), v), 3))
            }
            good := and(good, eq(sum, 106))
            ok := good
            leaf := 0

            if good {
                // ---- leaf buffer at ptr+0x00: pp | leafAddr(0x10) | ends(0x20..) ----
                // (the leaf address is written once, before the ends are filled)
                putAddr(add(ptr, 0x10), loE, hiField, 2, 0)
                // ---- chain buffer at ptr+0x500: pp | addr(0x10) | cur(0x20) | idx(0x30) ----
                let cp := add(ptr, 0x500)
                mstore(cp, pp)
                let endsBase := add(ptr, 0x20)
                for { let i := 0 } lt(i, 58) { i := add(i, 1) } {
                    // values[i] is at sig + 0x40 + 0x20*i (each bytes16 is a word, left-aligned).
                    let cur := mload(add(sig, add(0x40, mul(i, 0x20))))
                    // chain index i as a 16-byte little-endian word (left-aligned)
                    // 16-byte little-endian index, left-aligned (bytes16 in a word):
                    // byte b (0..7) of the word is byte b of i, least significant first.
                    let idx := 0
                    for { let b := 0 } lt(b, 8) { b := add(b, 1) } {
                        idx := or(idx, shl(sub(248, mul(8, b)), and(shr(mul(8, b), i), 0xff)))
                    }
                    let start := and(shr(mul(2, i), v), 3)
                    for { let from := start } lt(from, 3) { from := add(from, 1) } {
                        putAddr(add(cp, 0x10), loE, hiField, 1, from)
                        mstore(add(cp, 0x20), cur)
                        mstore(add(cp, 0x30), idx)
                        cur := and(keccak256(cp, 0x40), shl(128, 0xffffffffffffffffffffffffffffffff))
                    }
                    mstore(add(endsBase, shl(4, i)), cur)
                }
                leaf := and(keccak256(ptr, add(0x20, mul(58, 0x10))), shl(128, 0xffffffffffffffffffffffffffffffff))
            }
        }
    }






    /// @notice Verify a WOTS+C signature against an expected leaf.
    /// @param pp the 16-byte public parameter
    /// @param layer 0 for a plain one-time key (layer 1 is the leanXMSS top layer)
    /// @param e the key index on the layer
    /// @param message the 32-byte message
    /// @param expectedLeaf the leaf the key's chain ends hash to
    function verify(bytes16 pp, uint256 layer, uint32 e, bytes32 message, Signature memory sig, bytes16 expectedLeaf)
        internal
        pure
        returns (bool)
    {
        // scratch: 0x20 + 58*0x10 bytes for the widest hash input (leaf)
        uint256 ptr;
        assembly ("memory-safe") {
            ptr := mload(0x40)
        }
        (bytes16 leaf, bool ok) = recoverLeaf(pp, layer, e, message, sig, ptr);
        return ok && leaf == expectedLeaf;
    }



    /// @notice The public key is `(publicParam, leaf)`; the 32-byte packed form
    ///         is used in storage and in the standard's vectors.
    function packPublicKey(bytes16 pp, bytes16 leaf) internal pure returns (bytes32) {
        return bytes32(abi.encodePacked(pp, leaf));
    }

    function unpackPublicKey(bytes32 pk) internal pure returns (bytes16 pp, bytes16 leaf) {
        pp = bytes16(pk);
        leaf = bytes16(pk << 128);
    }
}
