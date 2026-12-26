"use strict";
/**
 * Assembles `RailgunTransactionV2` records - the engine's own shape - out of the Action
 * log stream, the calldata layer, and per-block metadata.
 *
 * The output has to be indistinguishable from what `quickSyncRailgunTransactionsV2` would
 * have returned for the same records, because the two are used interchangeably: the engine
 * pages the txid sync on `graphID`, and `queueRailgunTransactions` is a pure append with no
 * positional key. Anything that makes an RPC-derived record differ from its subgraph twin
 * shows up later as a shifted merkletree, not as an error.
 *
 * That is also why this stops rather than skips. `previousVerificationHash` is a single
 * running chain over every record in order, so omitting one record does not lose one leaf -
 * it invalidates every leaf after it. When a record cannot be completed (its calldata is
 * not decodable, most often), assembly returns everything before it and reports where it
 * stopped; the caller leaves the cursor there and lets the subgraph own the remainder.
 *
 * The unshield commitment is the one field no event carries. It is read from calldata where
 * that decodes and derived from the Unshield event where it does not - see
 * `resolveUnshieldCommitments`.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.assembleRailgunTransactionsV2 = exports.selectRailgunTransactionSourceV2 = exports.ACTION_RPC_MAX_GAP_BLOCKS = void 0;
const formatted_types_1 = require("../../../models/formatted-types");
const bytes_1 = require("../../../utils/bytes");
const global_tree_position_1 = require("../../../poi/global-tree-position");
const railgun_txid_1 = require("../../../transaction/railgun-txid");
const action_frames_1 = require("./action-frames");
const action_log_decode_1 = require("./action-log-decode");
const action_unshield_calldata_1 = require("./action-unshield-calldata");
const action_graph_id_1 = require("./action-graph-id");
/**
 * A gap wider than this is handed to the subgraph rather than walked.
 *
 * The RPC scan is bounded per call, so closing a large gap costs one iteration per window -
 * a post-reset arbitrum tree is ~40 of them, each a couple of hundred sequential getLogs.
 * The subgraph closes the same gap in a handful of paged queries. This is the one place
 * where it is genuinely the faster transport rather than the only one.
 */
exports.ACTION_RPC_MAX_GAP_BLOCKS = 100_000;
/**
 * Where the next batch of railgun transactions must come from.
 *
 * This is the gap gate in its natural form. The subgraph does not become a mere
 * accelerator, because it cannot: `fullResetTXIDMerkletreesV2` and a
 * `CURRENT_TXID_V2_MERKLETREE_HISTORY_VERSION` bump both rebuild from txid index 0, which
 * is below every chain's Action activation block - the event did not exist yet, so no
 * amount of RPC can serve that prefix. It stays a hard requirement for
 * `[deploymentBlock, activationBlock)` and an optional accelerator only past it.
 *
 * Not every reset goes that far: `clearLeavesAfterTxidIndex` retains the record AT the
 * index (`txid-merkletree.ts`, `startIndex = index + 1`), so
 * `resetRailgunTxidsAfterTxidIndex` and the 10-leaf reorg rewind normally leave the tip
 * above activation and never touch the subgraph at all.
 */
const selectRailgunTransactionSourceV2 = ({ activationBlock, cursorGraphID, gapBlocks, subgraphReturnedEmpty = false, }) => {
    // No Action event on this chain: sepolia, hardhat, anything not yet upgraded.
    if (activationBlock == null)
        return 'subgraph';
    // Empty tree. The prefix below activation has to be filled before RPC is ever usable.
    if (cursorGraphID == null)
        return 'subgraph';
    let cursorBlock;
    try {
        cursorBlock = (0, action_graph_id_1.parseRailgunActionGraphID)(cursorGraphID).blockNumber;
    }
    catch {
        // An id this engine did not mint and cannot read - stay on whatever source did.
        return 'subgraph';
    }
    // Still inside the historical prefix.
    if (cursorBlock < activationBlock)
        return 'subgraph';
    // Far behind: the subgraph is the better transport, unless it has already come back
    // empty this sync - in which case walking the logs is the only way to make progress.
    if (!subgraphReturnedEmpty && gapBlocks != null && gapBlocks > exports.ACTION_RPC_MAX_GAP_BLOCKS) {
        return 'subgraph';
    }
    return 'rpc';
};
exports.selectRailgunTransactionSourceV2 = selectRailgunTransactionSourceV2;
const toUnshieldData = (unshield) => ({
    tokenData: unshield.token,
    toAddress: unshield.to,
    // The preimage value is the pre-fee amount: getFee splits base + fee == value exactly.
    value: (unshield.amount + unshield.fee).toString(),
});
/**
 * The output contract the engine depends on, asserted rather than assumed.
 *
 * `queueRailgunTransactions` is a pure append and `verificationHash` is one running chain,
 * so a record emitted out of order, or one at or below the resume cursor, does not produce
 * a wrong record - it shifts every record after it and invalidates the chain from that
 * point on. Neither has a downstream detector: the leaf hash is
 * poseidon(railgunTxid, utxoTreeIn, globalTreePosition) and contains no ordering, so the
 * leaves stay individually valid while the tree is wrong.
 *
 * This replaced a shadow-comparison mode that ran the reconstruction beside the subgraph
 * and diffed the results. That verified the part already proven byte-identical across
 * every post-activation record on four mainnets, while never exercising the resume cursor,
 * the bounded window or the source selection - which is where both real defects were. This
 * check is local, costs nothing, is always on, and covers what that missed.
 */
const assertOutputInvariants = (transactions, afterGraphID) => {
    const floor = afterGraphID?.toLowerCase();
    let previous;
    for (const transaction of transactions) {
        const graphID = transaction.graphID.toLowerCase();
        if (floor != null && graphID <= floor) {
            throw new Error(`Action assembly: emitted ${transaction.graphID} at or below the resume cursor ${afterGraphID}`);
        }
        if (previous != null && graphID <= previous) {
            throw new Error(`Action assembly: emitted ${transaction.graphID} after ${previous} - not strictly increasing`);
        }
        previous = graphID;
    }
};
/**
 * @param sources - one entry per EVM transaction, already in canonical
 *   (blockNumber, transactionIndex) order
 * @param previousVerificationHash - the chain tip, re-read from the DB rather than carried
 *   in memory; undefined only for a genuinely empty tree
 * @param afterGraphID - the tip record's graphID. Records at or below it are skipped
 *   ENTIRELY: not emitted, and - the part that matters - not chained over.
 *
 *   A resuming scan has to start at the tip record's own block, because a block can hold
 *   further records after it, so the window legitimately re-delivers the tip. Dropping the
 *   duplicate afterwards is not enough: `previousVerificationHash` already accounts for
 *   the tip's nullifier, so chaining over it again makes every later record carry
 *   H(H(tip, n_tip), n) where the engine recomputes H(tip, n). That mismatch trips
 *   clearLeavesForInvalidVerificationHash and deletes correct leaves - the leaf hash
 *   itself contains no verificationHash, so the data was never actually wrong.
 *
 *   Resuming at `block + 1` instead would skip any record sharing the tip's block, which
 *   is the same gap moved somewhere harder to see.
 */
const assembleRailgunTransactionsV2 = (sources, previousVerificationHash, afterGraphID) => {
    const transactions = [];
    let verificationHashChain = previousVerificationHash;
    let logDerivationDivergences = 0;
    for (const source of sources) {
        const stop = (reason) => ({
            transactions,
            logDerivationDivergences,
            stoppedAt: { transactionHash: source.transactionHash, blockNumber: source.blockNumber, reason },
        });
        let derived;
        try {
            derived = (0, action_frames_1.deriveTransactionsFromActionLogs)((0, action_log_decode_1.decodeRailgunActionLogs)(source.logs));
        }
        catch (err) {
            return stop(err.message);
        }
        if (derived.length === 0) {
            // A shield-only transaction. Produces no txid records at all.
            continue;
        }
        const resolution = (0, action_unshield_calldata_1.resolveUnshieldCommitments)(derived, source.calldata != null ? (0, action_unshield_calldata_1.decodeRailgunTransactionsFromCalldata)(source.calldata) : []);
        if (!resolution.resolved) {
            return stop(resolution.reason);
        }
        logDerivationDivergences += resolution.logDerivationDivergences;
        for (const [index, d] of derived.entries()) {
            const graphID = (0, action_graph_id_1.railgunActionGraphID)(source.blockNumber, source.transactionIndex, d.recordIndex);
            // Already written. Skip before the chain advances, not after.
            if (afterGraphID != null && graphID.toLowerCase() <= afterGraphID.toLowerCase()) {
                continue;
            }
            const commitments = d.hasUnshield
                ? [...d.commitments, resolution.commitments[index]]
                : [...d.commitments];
            verificationHashChain = (0, railgun_txid_1.calculateRailgunTransactionVerificationHash)(verificationHashChain, d.nullifiers[0]);
            transactions.push({
                version: formatted_types_1.RailgunTransactionVersion.V2,
                graphID,
                commitments,
                nullifiers: [...d.nullifiers],
                boundParamsHash: d.boundParamsHash,
                blockNumber: source.blockNumber,
                // Unprefixed, matching formatRailgunTransactions.
                txid: bytes_1.ByteUtils.formatToByteLength(source.transactionHash, bytes_1.ByteLength.UINT_256, false),
                unshield: d.unshield != null ? toUnshieldData(d.unshield) : undefined,
                utxoTreeIn: d.utxoTreeIn,
                // A frame that emitted no Transact has no output position. 99999/99999 is the
                // engine's existing sentinel for exactly that, and getGlobalTreePosition maps it
                // to the same value the subgraph records.
                utxoTreeOut: d.utxoTreeOut ?? global_tree_position_1.GLOBAL_UTXO_TREE_UNSHIELD_EVENT_HARDCODED_VALUE,
                utxoBatchStartPositionOut: d.utxoBatchStartPositionOut ?? global_tree_position_1.GLOBAL_UTXO_POSITION_UNSHIELD_EVENT_HARDCODED_VALUE,
                timestamp: source.timestamp,
                verificationHash: verificationHashChain,
            });
        }
    }
    assertOutputInvariants(transactions, afterGraphID);
    return { transactions, logDerivationDivergences, stoppedAt: undefined };
};
exports.assembleRailgunTransactionsV2 = assembleRailgunTransactionsV2;
//# sourceMappingURL=V2-action-events.js.map