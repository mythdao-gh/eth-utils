export declare const SNARK_PRIME: bigint;
export declare const ADDRESS_VERSION = 1;
export declare const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
export declare const ZERO_32_BYTE_VALUE = "0x0000000000000000000000000000000000000000000000000000000000000000";
/**
 * Block number per EVM chain designating when events changed for RAILGUN V2 upgrade.
 * This is when Unshield events became available.
 */
export declare const ENGINE_V2_START_BLOCK_NUMBERS_EVM: {
    [chainID: number]: number;
};
/**
 * Block number per EVM chain designating when the shield event changed on Mar 9, 2023.
 */
export declare const ENGINE_V2_SHIELD_EVENT_UPDATE_03_09_23_BLOCK_NUMBERS_EVM: {
    [chainID: number]: number;
};
/**
 * First block per EVM chain whose RailgunSmartWallet implementation emits the
 * `Action(address caller, TXConfig[] txconfigs)` event.
 *
 * `Action` carries each transaction's nullifier/commitment counts and its bound params
 * hash, which is what lets a RailgunTransaction be rebuilt from logs alone. Below this
 * block the proxy runs an implementation that does not emit it, so the log-derived TXID
 * path must not be used and the subgraph remains the only source.
 *
 * Each value is the ProxyUpgrade block + 1: routing is block-granular, and transactions
 * ordered before the upgrade call within that same block still ran the old implementation.
 *
 * A chain absent from this table has no `Action` event deployed. Sepolia is deliberately
 * absent - its implementation carries no `Action` topic in its runtime bytecode.
 */
export declare const ENGINE_V2_ACTION_EVENT_BLOCK_NUMBERS_EVM: {
    [chainID: number]: number;
};
/**
 * Increment to issue fresh utxo merkletree rescan on next launch.
 * Also will rescan TXIDs for V3 (which use the same data source as V3 UTXOs).
 * WARNING: When updating for V2 data, make sure to update TXID V2 version as well.
 */
export declare const CURRENT_UTXO_MERKLETREE_HISTORY_VERSION = 13;
/**
 * Increment to issue fresh V2 txid merkletree rescan on next launch.
 */
export declare const CURRENT_TXID_V2_MERKLETREE_HISTORY_VERSION = 16;
