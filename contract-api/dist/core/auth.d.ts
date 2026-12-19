import type { Signer } from "ethers";
import type { Address, Hex, ReadProvider } from "./types.js";
import { type ArbitrarySigner } from "./signers.js";
/** EIP-712 domain for an AuthToken (name = the token's name). */
export declare function authDomain(chainId: bigint | number, token: Address, tokenName: string): {
    name: string;
    version: string;
    chainId: number | bigint;
    verifyingContract: `0x${string}`;
};
export declare const TRANSFER_AUTH_TYPES: {
    TransferWithAuthorization: {
        name: string;
        type: string;
    }[];
};
export declare const RECEIVE_AUTH_TYPES: {
    ReceiveWithAuthorization: {
        name: string;
        type: string;
    }[];
};
export declare const APPROVE_AUTH_TYPES: {
    ApproveWithAuthorization: {
        name: string;
        type: string;
    }[];
};
export interface TransferAuth {
    from: Address;
    to: Address;
    value: bigint;
    validAfter: bigint;
    validBefore: bigint;
    nonce: Hex;
}
/** Random 32-byte authorization nonce (never sequential). */
export declare function randomAuthNonce(): Hex;
/** The EIP-712 envelope digest the contract will verify. */
export declare function transferAuthDigest(domain: ReturnType<typeof authDomain>, auth: TransferAuth): Hex;
export declare function approveAuthDigest(domain: ReturnType<typeof authDomain>, auth: {
    from: Address;
    spender: Address;
    value: bigint;
    validAfter: bigint;
    validBefore: bigint;
    nonce: Hex;
}): Hex;
/**
 * Sign a transfer authorization. EOAs sign typed data; contract wallets
 * (ArbitrarySigner) sign the digest and are preflighted against 1271.
 */
export declare function signTransferAuth(signer: ArbitrarySigner | Signer, domain: ReturnType<typeof authDomain>, auth: TransferAuth, provider?: ReadProvider): Promise<Hex>;
