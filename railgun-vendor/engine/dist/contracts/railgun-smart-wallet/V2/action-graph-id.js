"use strict";
/**
 * Reproduces the deployed subgraph's `Transaction.id`.
 *
 * This is the cursor-compatibility contract, and it is what makes an RPC-derived record
 * and a subgraph-derived record interchangeable at any record boundary. The engine's V2
 * txid sync uses the id as its pagination cursor - `quickSyncRailgunTransactionsV2(chain,
 * latestGraphID)` pages on `id_gt` - so if a record the RPC path wrote carries an id the
 * subgraph would not have assigned, a later fall back to the subgraph either re-fetches
 * records already in the tree or skips records that are not.
 *
 * The subgraph builds it as three 32-byte-padded big-endian integers concatenated under a
 * single `0x`: block number, then the transaction's index within that block, then the
 * record's index within that transaction. 192 hex characters total. Because every segment
 * is fixed width, lexicographic ordering on the id is the same as numeric ordering on
 * (blockNumber, transactionIndex, recordIndex) - which is why `orderBy: id_ASC` yields
 * canonical order and why the cursor works at all.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseRailgunActionGraphID = exports.railgunActionGraphID = void 0;
const bytes_1 = require("../../../utils/bytes");
const SEGMENT_HEX_LENGTH = 64;
const paddedSegment = (value) => {
    if (!Number.isInteger(value) || value < 0) {
        throw new Error(`Railgun graphID: segment must be a non-negative integer, got ${value}`);
    }
    return bytes_1.ByteUtils.nToHex(BigInt(value), bytes_1.ByteLength.UINT_256, false).padStart(SEGMENT_HEX_LENGTH, '0');
};
/**
 * @param blockNumber - EVM block number
 * @param transactionIndex - index of the EVM transaction within its block
 * @param recordIndex - index of the railgun transaction within the EVM transaction,
 *   continuing across call-frames (see action-frames.ts recordIndex)
 */
const railgunActionGraphID = (blockNumber, transactionIndex, recordIndex) => `0x${paddedSegment(blockNumber)}${paddedSegment(transactionIndex)}${paddedSegment(recordIndex)}`;
exports.railgunActionGraphID = railgunActionGraphID;
/** Inverse, for verifying against live subgraph ids. */
const parseRailgunActionGraphID = (graphID) => {
    const hex = graphID.startsWith('0x') ? graphID.slice(2) : graphID;
    if (hex.length !== SEGMENT_HEX_LENGTH * 3) {
        throw new Error(`Railgun graphID: expected ${SEGMENT_HEX_LENGTH * 3} hex chars, got ${hex.length}`);
    }
    return {
        blockNumber: Number(BigInt(`0x${hex.slice(0, 64)}`)),
        transactionIndex: Number(BigInt(`0x${hex.slice(64, 128)}`)),
        recordIndex: Number(BigInt(`0x${hex.slice(128, 192)}`)),
    };
};
exports.parseRailgunActionGraphID = parseRailgunActionGraphID;
//# sourceMappingURL=action-graph-id.js.map