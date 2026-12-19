import type { Address, Hex, ReadProvider } from "./types.js";
/** A signer whose signatures authorize a contract wallet (or any contract). */
export interface ArbitrarySigner {
    /** The contract the signatures are validated against (the wallet). */
    address: Address;
    /** Sign a 32-byte digest. Format is the contract's own (bare, wrapped, raw PQ…). */
    sign(digest: Hex): Promise<Hex>;
}
/**
 * Ahead-of-time validity check: staticcall the contract's ERC-1271
 * isValidSignature. Returns false (never throws) on revert / wrong magic.
 */
export declare function verifyContractSignature(provider: ReadProvider, contract: Address, hash: Hex, signature: Hex): Promise<boolean>;
/**
 * Sign and check ahead-of-time: the signature is verified against the contract
 * BEFORE it is relied on (execution, submission, storage). Throws when invalid.
 */
export declare function signAndVerify(signer: ArbitrarySigner, digest: Hex, publicClient: ReadProvider): Promise<Hex>;
