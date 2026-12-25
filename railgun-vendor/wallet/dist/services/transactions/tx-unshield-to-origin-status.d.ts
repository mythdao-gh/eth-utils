import { NetworkName, TXIDVersion } from '@railgun-community/shared-models';
/**
 * Where a shield stands for unshield-to-origin, from the wallet's notes it created.
 * - `Pending`: still waiting for its Private POI. Unshield-to-origin is available.
 * - `Blocked`: Private POI blocked it. Unshield-to-origin is available.
 * - `Valid`: its notes are spendable as usual, so unshield-to-origin is not available. This
 *   includes every shield on a network that does not require Private POI.
 * - `Spent`: the wallet has spent every note the shield created.
 * - `None`: the shield created no notes for this wallet.
 */
export declare enum UnshieldToOriginStatus {
    Pending = "Pending",
    Blocked = "Blocked",
    Valid = "Valid",
    Spent = "Spent",
    None = "None"
}
/**
 * Unshield-to-origin refused because the shield is not waiting for its Private POI or blocked by
 * it. It exists only to reverse a shield during that wait, or to leave one Private POI blocked.
 */
export declare class UnshieldToOriginUnavailableError extends Error {
    readonly status: UnshieldToOriginStatus;
    constructor(message: string, status: UnshieldToOriginStatus);
}
/**
 * Where `originalShieldTxid` stands for unshield-to-origin in this wallet: see
 * `UnshieldToOriginStatus`. Apps show unshield-to-origin only for `Pending` or `Blocked`.
 *
 * Where Private POI is required, the wallet's POI statuses are refreshed first. A refresh that
 * fails is an error: the statuses the wallet holds may be stale, and a shield whose notes have
 * since become spendable must not pass as pending.
 */
export declare const getUnshieldToOriginStatus: (txidVersion: TXIDVersion, networkName: NetworkName, railgunWalletID: string, txid: string) => Promise<UnshieldToOriginStatus>;
/**
 * Refuses unshield-to-origin unless the shield is waiting for its Private POI or blocked by it.
 */
export declare const assertUnshieldToOriginAvailable: (txidVersion: TXIDVersion, networkName: NetworkName, railgunWalletID: string, originalShieldTxid: string) => Promise<void>;
