"use strict";
/**
 * Decodes the four RAILGUN V2 logs the Action reconstruction consumes into the plain
 * values `deriveTransactionsFromActionLogs` expects.
 *
 * This decodes each log from its raw topics/data rather than reusing the already-decoded
 * `args` that `scanAllEvents` attaches, and that choice is load-bearing:
 * `recursivelyDecodeResult` (src/utils/ethers.ts) turns an EMPTY `tuple[]` into `{}`
 * rather than `[]`, because `Result.toObject()` on an empty Result returns an object with
 * no `'_'` key and so never trips its array-detection branch. Every `shield()` emits
 * `Action(caller, [])`, so a reducer fed that would see `length === undefined`, decide the
 * txconfigs count disagreed with the Nullified count, and abort segmentation for the whole
 * EVM transaction. `Interface.decodeEventLog` returns a `Result`, which extends `Array`, so
 * the empty case stays a real array here.
 *
 * The second normalization has to be done explicitly: ethers decodes every integer as
 * `bigint` regardless of declared width, so `uint32 nullifiersCount` arrives as `2n`.
 * `ActionTxConfig` declares `number`, and the reducer compares
 * `nullifiers.length !== cfg.nullifiersCount` - a cross-type `!==` that is *always* true
 * against a bigint and would reject every transaction. Convert at this boundary so the
 * reducer only ever sees its declared types.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.decodeRailgunActionLogs = exports.decodeRailgunActionLog = exports.RAILGUN_ACTION_LOG_TOPICS = exports.UNSHIELD_EVENT_TOPIC = exports.TRANSACT_EVENT_TOPIC = exports.NULLIFIED_EVENT_TOPIC = exports.ACTION_EVENT_TOPIC = void 0;
const ethers_1 = require("ethers");
const abi_1 = require("../../../abi/abi");
const bytes_1 = require("../../../utils/bytes");
const note_util_1 = require("../../../note/note-util");
const railgunSmartWalletInterface = new ethers_1.Interface(abi_1.ABIRailgunSmartWallet);
const topicHash = (name) => {
    const event = railgunSmartWalletInterface.getEvent(name);
    if (event == null) {
        throw new Error(`Missing ${name} event fragment in RailgunSmartWallet ABI`);
    }
    return event.topicHash;
};
exports.ACTION_EVENT_TOPIC = topicHash('Action');
exports.NULLIFIED_EVENT_TOPIC = topicHash('Nullified');
exports.TRANSACT_EVENT_TOPIC = topicHash('Transact');
exports.UNSHIELD_EVENT_TOPIC = topicHash('Unshield');
/** Every topic the Action reconstruction reads. Logs with any other topic are ignored. */
exports.RAILGUN_ACTION_LOG_TOPICS = [
    exports.ACTION_EVENT_TOPIC,
    exports.NULLIFIED_EVENT_TOPIC,
    exports.TRANSACT_EVENT_TOPIC,
    exports.UNSHIELD_EVENT_TOPIC,
];
/**
 * Tree numbers, positions and counts are all small in practice - a batch position is
 * bounded by the tree depth - but they are decoded from uint256/uint32 fields, so an
 * out-of-range value means the log is not what we think it is. Refuse rather than let a
 * silently-truncated position become a railgun txid.
 */
const toSafeNumber = (value, field) => {
    if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw new Error(`Action log decode: ${field} outside safe integer range: ${value}`);
    }
    return Number(value);
};
const to32Bytes = (value) => bytes_1.ByteUtils.formatToByteLength(value, bytes_1.ByteLength.UINT_256, true);
const decodeAction = (log) => {
    const decoded = railgunSmartWalletInterface.decodeEventLog('Action', log.data, log.topics);
    const txconfigs = decoded.txconfigs.map((cfg) => ({
        nullifiersCount: toSafeNumber(cfg.nullifiersCount, 'TXConfig.nullifiersCount'),
        commitmentsCount: toSafeNumber(cfg.commitmentsCount, 'TXConfig.commitmentsCount'),
        hasUnshield: cfg.hasUnshield,
        boundParamsHash: to32Bytes(cfg.boundParamsHash),
    }));
    return {
        kind: 'action',
        logIndex: log.index,
        caller: decoded.caller,
        txconfigs,
    };
};
const decodeNullified = (log) => {
    const decoded = railgunSmartWalletInterface.decodeEventLog('Nullified', log.data, log.topics);
    return {
        kind: 'nullified',
        logIndex: log.index,
        treeNumber: toSafeNumber(decoded.treeNumber, 'Nullified.treeNumber'),
        nullifiers: decoded.nullifier.map(to32Bytes),
    };
};
const decodeTransact = (log) => {
    const decoded = railgunSmartWalletInterface.decodeEventLog('Transact', log.data, log.topics);
    return {
        kind: 'transact',
        logIndex: log.index,
        treeNumber: toSafeNumber(decoded.treeNumber, 'Transact.treeNumber'),
        startPosition: toSafeNumber(decoded.startPosition, 'Transact.startPosition'),
        hashes: decoded.hash.map(to32Bytes),
    };
};
const decodeUnshield = (log) => {
    const decoded = railgunSmartWalletInterface.decodeEventLog('Unshield', log.data, log.topics);
    const token = decoded.token;
    return {
        kind: 'unshield',
        logIndex: log.index,
        to: decoded.to,
        token: (0, note_util_1.serializeTokenData)(token.tokenAddress, token.tokenType, token.tokenSubID),
        amount: decoded.amount,
        fee: decoded.fee,
    };
};
/**
 * Decode one log. Returns undefined for any topic the reconstruction does not read, so a
 * caller can pass a whole transaction's logs without pre-filtering.
 */
const decodeRailgunActionLog = (log) => {
    switch (log.topics[0]) {
        case exports.ACTION_EVENT_TOPIC:
            return decodeAction(log);
        case exports.NULLIFIED_EVENT_TOPIC:
            return decodeNullified(log);
        case exports.TRANSACT_EVENT_TOPIC:
            return decodeTransact(log);
        case exports.UNSHIELD_EVENT_TOPIC:
            return decodeUnshield(log);
        default:
            return undefined;
    }
};
exports.decodeRailgunActionLog = decodeRailgunActionLog;
/**
 * Decode every RAILGUN log in one EVM transaction, dropping topics the reconstruction does
 * not read. Order is preserved; the reducer sorts by logIndex regardless.
 */
const decodeRailgunActionLogs = (logs) => {
    const decoded = [];
    for (const log of logs) {
        const actionLog = (0, exports.decodeRailgunActionLog)(log);
        if (actionLog != null) {
            decoded.push(actionLog);
        }
    }
    return decoded;
};
exports.decodeRailgunActionLogs = decodeRailgunActionLogs;
//# sourceMappingURL=action-log-decode.js.map