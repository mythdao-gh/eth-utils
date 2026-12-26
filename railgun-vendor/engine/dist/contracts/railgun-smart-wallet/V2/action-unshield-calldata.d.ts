/**
 * Supplies the one field the Action log stream does not carry directly: the trailing
 * element of a transaction's `commitments`, the unshield note's commitment.
 *
 * Everything else in a railgun transaction falls out of log ordering. This one does not,
 * for two reasons that are usually conflated:
 *
 *  1. `validateTransaction` hashes `msg.sender` under `UnshieldType.REDIRECT` but the
 *     preimage npk under `NORMAL` (RailgunLogic.sol:453-461), and `TXConfig` carries only
 *     a boolean. `Action.caller` is that same `msg.sender`, so this alone is a two-way
 *     choice with no tell - `to != caller` is the ordinary shape of a broadcaster-relayed
 *     NORMAL unshield.
 *  2. `transferTokenOut` emits `address(uint160(uint256(_note.npk)))` as `Unshield.to` in
 *     BOTH branches (RailgunLogic.sol:335,341,351,356), while `validateCommitmentPreimage`
 *     bounds npk only by `< SNARK_SCALAR_FIELD`. In type terms `to` is a truncation and up
 *     to 94 committed bits are gone.
 *
 * In practice neither has happened. Across every unshield on all four chains since the
 * Action deployment - 4,014 of them - `poseidon(Unshield.to, tokenHash, amount + fee)`
 * reproduces the committed value exactly: 4,014 of 4,014, none needing `Action.caller`,
 * none with an npk that was not an address. So the log stream IS sufficient today; it is
 * just not provably sufficient, and the two shapes that would break it are silent.
 *
 * The resolution is therefore layered rather than either/or. Where calldata can be read -
 * `Transaction.commitments` is argument 0 of every entrypoint, reachable with plain
 * `eth_getTransactionByHash` and no `debug_trace*` - the committed value is taken verbatim
 * and the log derivation is computed beside it only so a divergence becomes visible.
 * Where calldata cannot be read at all, the log derivation stands in.
 */
import { DerivedActionTransaction } from './action-frames';
/** One `Transaction` struct as it appears in calldata. */
export type CalldataRailgunTransaction = {
    nullifiers: string[];
    /** Verbatim, INCLUDING the trailing unshield commitment when there is one. */
    commitments: string[];
    /** `boundParams.unshield`: 0 NONE, 1 NORMAL, 2 REDIRECT. */
    unshieldType: number;
    /** `boundParams.treeNumber`, i.e. utxoTreeIn. */
    treeNumber: number;
};
/** Selectors that carry a `Transaction[]` directly. Exported for coverage reporting. */
export declare const TRANSACTION_CARRYING_SELECTORS: readonly string[];
/**
 * Decode every `Transaction` reachable from one transaction's calldata.
 *
 * Returns an empty array when nothing decodable is found, in which case the caller must
 * fall back to the subgraph rather than assume.
 */
export declare const decodeRailgunTransactionsFromCalldata: (data: string, maxDepth?: number) => CalldataRailgunTransaction[];
export type UnshieldCommitmentResolution = {
    resolved: true;
    commitments: string[];
    /**
     * Records where the calldata value and the log-derived value disagreed. Always 0 on
     * every transaction observed so far; a non-zero count means a REDIRECT unshield or a
     * non-address npk has appeared and the log derivation can no longer stand alone.
     */
    logDerivationDivergences: number;
} | {
    resolved: false;
    reason: string;
};
/**
 * Pair each derived transaction with its calldata twin and return that transaction's full
 * `commitments`, unshield element included.
 *
 * Matching is by exact nullifier-array equality, requiring a bijection. It is deliberately
 * NOT by `boundParamsHash`: `Relay.sol:318-325` forces every transaction in a relay batch to
 * carry identical `adaptParams`, so siblings that also share treeNumber, minGasPrice and
 * unshield type collide structurally rather than by accident. A frame or a decoded entry
 * with zero nullifiers cannot be keyed safely either - the empty key would collide silently -
 * so that triggers a fallback instead of a guess.
 *
 * Every mismatch returns unresolved. A wrong commitment here becomes a wrong railgun txid,
 * which is a POI divergence and unrecoverable once a consumer has read it.
 */
export declare const resolveUnshieldCommitments: (derived: readonly DerivedActionTransaction[], calldata: readonly CalldataRailgunTransaction[]) => UnshieldCommitmentResolution;
