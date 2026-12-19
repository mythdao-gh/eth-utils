/**
 * Authorization envelopes (utils PLAN §2.3/U-2): build and sign EIP-712
 * typed data for AuthToken's authorized methods. Works for every signer
 * scheme in the stack:
 *
 * - EOA hosts: sign typed data directly (ethers signTypedData) — the
 *   contract ecrecovers the same digest.
 * - Contract wallets (ArbitrarySigner): sign the 712 DIGEST with the
 *   contract's own scheme (SLH-DSA raw, Safe message, bare ECDSA) — the
 *   on-chain ERC-1271 receives exactly that digest.
 */
import { TypedDataEncoder, hexlify, randomBytes } from "ethers";
import { signAndVerify } from "./signers.js";
/** EIP-712 domain for an AuthToken (name = the token's name). */
export function authDomain(chainId, token, tokenName) {
    return { name: tokenName, version: "1", chainId, verifyingContract: token };
}
export const TRANSFER_AUTH_TYPES = {
    TransferWithAuthorization: [
        { name: "from", type: "address" },
        { name: "to", type: "address" },
        { name: "value", type: "uint256" },
        { name: "validAfter", type: "uint256" },
        { name: "validBefore", type: "uint256" },
        { name: "nonce", type: "bytes32" },
    ],
};
export const RECEIVE_AUTH_TYPES = {
    ReceiveWithAuthorization: [
        { name: "from", type: "address" },
        { name: "to", type: "address" },
        { name: "value", type: "uint256" },
        { name: "validAfter", type: "uint256" },
        { name: "validBefore", type: "uint256" },
        { name: "nonce", type: "bytes32" },
    ],
};
export const APPROVE_AUTH_TYPES = {
    ApproveWithAuthorization: [
        { name: "from", type: "address" },
        { name: "spender", type: "address" },
        { name: "value", type: "uint256" },
        { name: "validAfter", type: "uint256" },
        { name: "validBefore", type: "uint256" },
        { name: "nonce", type: "bytes32" },
    ],
};
/** Random 32-byte authorization nonce (never sequential). */
export function randomAuthNonce() {
    return hexlify(randomBytes(32));
}
/** The EIP-712 envelope digest the contract will verify. */
export function transferAuthDigest(domain, auth) {
    return TypedDataEncoder.hash(domain, TRANSFER_AUTH_TYPES, auth);
}
export function approveAuthDigest(domain, auth) {
    return TypedDataEncoder.hash(domain, APPROVE_AUTH_TYPES, auth);
}
/**
 * Sign a transfer authorization. EOAs sign typed data; contract wallets
 * (ArbitrarySigner) sign the digest and are preflighted against 1271.
 */
export async function signTransferAuth(signer, domain, auth, provider) {
    // ethers Signers expose signTypedData (EOA path); ArbitrarySigners expose
    // sign(digest) (contract-wallet path, preflighted against 1271).
    if (typeof signer.signTypedData === "function") {
        return (await signer.signTypedData(domain, TRANSFER_AUTH_TYPES, auth));
    }
    const digest = transferAuthDigest(domain, auth);
    if (provider)
        return signAndVerify(signer, digest, provider);
    return signer.sign(digest);
}
