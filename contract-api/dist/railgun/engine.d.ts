import { type RailgunERC20AmountRecipient } from "@railgun-community/shared-models";
import type { RailgunReadProvider, RailgunSdk } from "./types.js";
/**
 * Binds the real @railgun-community/wallet SDK behind the RailgunSdk
 * interface. Requires a running engine (started by the consumer via
 * startRailgunEngine) with the wallet's merkletrees synced.
 */
export interface RailgunSdkDeps {
    chainId: number;
    railgunWalletId: string;
    encryptionKey: string;
    publicClient: RailgunReadProvider;
    /** Public wallet used for base-token unshield proofs. */
    publicWalletAddress: string;
    /** Shield private key + RAILGUN address, for base-token shield sweeps. */
    shieldPrivateKey: string;
    railgunAddress: string;
}
export declare function createRailgunSdk(deps: RailgunSdkDeps): RailgunSdk;
/** The unshield fee for a chain, in basis points (RAILGUN charges 25 = 0.25%). */
export declare function unshieldFeeBpsForChain(chainId: number): bigint;
/** Re-export for consumers building broadcaster fees. */
export type { RailgunERC20AmountRecipient };
