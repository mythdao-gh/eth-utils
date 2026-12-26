// VENDORED: @noble/secp256k1 1.x -> @noble/curves 2.x (attested). See railgun-vendor/README.md
import { secp256k1 as secp } from "@noble/curves/secp256k1.js";
const secpPointFromAny = (pk) => typeof pk === 'string' ? secp.Point.fromHex(pk) : secp.Point.fromBytes(pk);
import { bytesToHex } from "@waku/utils/bytes";
import { keccak256 } from "./crypto.js";
// VENDORED: 2.x sign() is sync; der:false -> format:'compact'; prehash:false (input is already a hash)
export function sign(privKey, msg) {
    return secp.sign(keccak256(msg), privKey, {
        format: 'compact',
        prehash: false
    });
}
export function nodeId(pubKey) {
    const publicKey = secpPointFromAny(pubKey);
    const uncompressedPubkey = publicKey.toBytes(false);
    return bytesToHex(keccak256(uncompressedPubkey.slice(1)));
}
//# sourceMappingURL=v4.js.map