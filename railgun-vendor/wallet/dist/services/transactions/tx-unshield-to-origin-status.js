"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.assertUnshieldToOriginAvailable = exports.getUnshieldToOriginStatus = exports.UnshieldToOriginUnavailableError = exports.UnshieldToOriginStatus = void 0;
const engine_1 = require("@railgun-community/engine");
const shared_models_1 = require("@railgun-community/shared-models");
const wallets_1 = require("../railgun/wallets/wallets");
const poi_required_1 = require("../poi/poi-required");
const tx_unshield_to_origin_ownership_1 = require("./tx-unshield-to-origin-ownership");
/**
 * Where a shield stands for unshield-to-origin, from the wallet's notes it created.
 * - `Pending`: still waiting for its Private POI. Unshield-to-origin is available.
 * - `Blocked`: Private POI blocked it. Unshield-to-origin is available.
 * - `Valid`: its notes are spendable as usual, so unshield-to-origin is not available. This
 *   includes every shield on a network that does not require Private POI.
 * - `Spent`: the wallet has spent every note the shield created.
 * - `None`: the shield created no notes for this wallet.
 */
var UnshieldToOriginStatus;
(function (UnshieldToOriginStatus) {
    UnshieldToOriginStatus["Pending"] = "Pending";
    UnshieldToOriginStatus["Blocked"] = "Blocked";
    UnshieldToOriginStatus["Valid"] = "Valid";
    UnshieldToOriginStatus["Spent"] = "Spent";
    UnshieldToOriginStatus["None"] = "None";
})(UnshieldToOriginStatus = exports.UnshieldToOriginStatus || (exports.UnshieldToOriginStatus = {}));
/**
 * Unshield-to-origin refused because the shield is not waiting for its Private POI or blocked by
 * it. It exists only to reverse a shield during that wait, or to leave one Private POI blocked.
 */
class UnshieldToOriginUnavailableError extends Error {
    status;
    constructor(message, status) {
        super(message);
        this.name = 'UnshieldToOriginUnavailableError';
        this.status = status;
    }
}
exports.UnshieldToOriginUnavailableError = UnshieldToOriginUnavailableError;
const SHIELD_COMMITMENT_TYPES = [
    engine_1.CommitmentType.ShieldCommitment,
    engine_1.CommitmentType.LegacyGeneratedCommitment,
];
const formatTxid = (txid) => engine_1.ByteUtils.formatToByteLength(txid, engine_1.ByteLength.UINT_256);
/**
 * Where `originalShieldTxid` stands for unshield-to-origin in this wallet: see
 * `UnshieldToOriginStatus`. Apps show unshield-to-origin only for `Pending` or `Blocked`.
 *
 * Where Private POI is required, the wallet's POI statuses are refreshed first. A refresh that
 * fails is an error: the statuses the wallet holds may be stale, and a shield whose notes have
 * since become spendable must not pass as pending.
 */
const getUnshieldToOriginStatus = async (txidVersion, networkName, railgunWalletID, txid) => {
    const originalShieldTxid = (0, tx_unshield_to_origin_ownership_1.normalizeShieldTxid)(txid);
    const wallet = (0, wallets_1.walletForID)(railgunWalletID);
    const { chain } = shared_models_1.NETWORK_CONFIG[networkName];
    const poiRequired = await poi_required_1.POIRequired.isRequiredForNetwork(networkName);
    if (poiRequired) {
        try {
            await wallet.refreshReceivePOIsAllTXOs(txidVersion, chain);
        }
        catch (cause) {
            throw new Error(`Could not refresh the Private POI statuses of this wallet's notes, so where shield ${originalShieldTxid} stands for unshield-to-origin is unknown: ${cause instanceof Error ? cause.message : String(cause)}`);
        }
    }
    const shieldTxid = formatTxid(originalShieldTxid);
    const shieldNotes = (await wallet.TXOs(txidVersion, chain)).filter((txo) => SHIELD_COMMITMENT_TYPES.includes(txo.commitmentType) &&
        formatTxid(txo.txid) === shieldTxid);
    if (shieldNotes.length === 0) {
        return UnshieldToOriginStatus.None;
    }
    const unspent = shieldNotes.filter(txo => txo.spendtxid === false);
    if (unspent.length === 0) {
        return UnshieldToOriginStatus.Spent;
    }
    if (!poiRequired) {
        return UnshieldToOriginStatus.Valid;
    }
    // Unshield-to-origin spends every unspent note of the shield, so every one has to qualify.
    const buckets = unspent.map(txo => engine_1.POI.getBalanceBucket(txo));
    if (!buckets.every(bucket => bucket === engine_1.WalletBalanceBucket.ShieldPending ||
        bucket === engine_1.WalletBalanceBucket.ShieldBlocked)) {
        return UnshieldToOriginStatus.Valid;
    }
    return buckets.includes(engine_1.WalletBalanceBucket.ShieldBlocked)
        ? UnshieldToOriginStatus.Blocked
        : UnshieldToOriginStatus.Pending;
};
exports.getUnshieldToOriginStatus = getUnshieldToOriginStatus;
const UNAVAILABLE_REASONS = {
    [UnshieldToOriginStatus.Pending]: '',
    [UnshieldToOriginStatus.Blocked]: '',
    [UnshieldToOriginStatus.Valid]: 'its notes are spendable as usual, so unshield them instead',
    [UnshieldToOriginStatus.Spent]: 'the wallet has spent every note it created',
    [UnshieldToOriginStatus.None]: 'it created no notes for this wallet',
};
/**
 * Refuses unshield-to-origin unless the shield is waiting for its Private POI or blocked by it.
 */
const assertUnshieldToOriginAvailable = async (txidVersion, networkName, railgunWalletID, originalShieldTxid) => {
    const status = await (0, exports.getUnshieldToOriginStatus)(txidVersion, networkName, railgunWalletID, originalShieldTxid);
    if (status !== UnshieldToOriginStatus.Pending &&
        status !== UnshieldToOriginStatus.Blocked) {
        throw new UnshieldToOriginUnavailableError(`Unshield-to-origin is only for a shield waiting for its Private POI, or one Private POI blocked. Shield ${originalShieldTxid} is not: ${UNAVAILABLE_REASONS[status]}.`, status);
    }
};
exports.assertUnshieldToOriginAvailable = assertUnshieldToOriginAvailable;
//# sourceMappingURL=tx-unshield-to-origin-status.js.map