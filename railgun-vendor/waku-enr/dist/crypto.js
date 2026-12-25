// VENDORED: @noble/secp256k1 1.x -> @noble/curves 2.x (attested). See railgun-vendor/README.md
import { secp256k1 as secp } from "@noble/curves/secp256k1.js";
// 1.x Point.fromHex/verify accepted Uint8Array; 2.x fromHex is hex-strict
const secpPointFromAny = (pk) => typeof pk === 'string' ? secp.Point.fromHex(pk) : secp.Point.fromBytes(pk);
import { concat } from "@waku/utils/bytes";
import sha3 from "js-sha3";
/**
 * ECDSA Sign a message with the given private key.
 *
 *  @param message The message to sign, usually a hash.
 *  @param privateKey The ECDSA private key to use to sign the message.
 *
 *  @returns The signature and the recovery id concatenated.
 */
// VENDORED: 2.x sign() is sync; {recovered:true, der:false} -> format:'recovered'
export function sign(message, privateKey) {
    const recovered = secp.sign(message, privateKey, {
        format: 'recovered',
        prehash: false
    });
    // 2.x format:'recovered' = [recovery, r, s]; 1.x returned [r||s, recovery]
    return concat([recovered.subarray(1), recovered.subarray(0, 1)], 65);
}
export function keccak256(input) {
    return new Uint8Array(sha3.keccak256.arrayBuffer(input));
}
export function compressPublicKey(publicKey) {
    if (publicKey.length === 64) {
        publicKey = concat([new Uint8Array([4]), publicKey], 65);
    }
    const point = secpPointFromAny(publicKey);
    return point.toBytes(true);
}
/**
 * Verify an ECDSA signature.
 */
// VENDORED: 2.x: Signature.fromCompact -> fromBytes; callers pass raw msg, so hash first (matches 1.x behavior)
export function verifySignature(signature, message, publicKey) {
    try {
        const pubBytes = typeof publicKey === "string" ? secp.Point.fromHex(publicKey).toBytes(true) : secpPointFromAny(publicKey).toBytes(true);
        return secp.verify(signature.slice(0, 64), message, pubBytes, { prehash: false });
    }
    catch {
        return false;
    }
}
//# sourceMappingURL=crypto.js.map