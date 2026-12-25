"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.orderClearSignOutputs = exports.canonicallyOrderOutputs = exports.clearSignOutputForUnshield = exports.hexToBytesSafe = exports.clearSignOutputForNote = void 0;
const bech32_1 = require("../key-derivation/bech32");
const formatted_types_1 = require("../models/formatted-types");
const transact_note_1 = require("../note/transact-note");
const bytes_1 = require("../utils/bytes");
const note_util_1 = require("../note/note-util");
const is_defined_1 = require("../utils/is-defined");
/**
 * Building the plaintext transact the device reviews, in the order it expects.
 *
 * The device's canonical order is `[OUT_BROADCASTER] -> [OUT_CHANGE] ->
 * (OUT_TRANSFER | OUT_UNSHIELD)`, but the engine emits outputs in caller-add order. So the
 * request must be sorted — and because the device's responses come back index-aligned with
 * the *sorted* request, the mapping back to the original notes has to be carried
 * explicitly. Zipping the responses onto the engine's own output array is the subtle bug
 * this module exists to prevent: it would pair one note's ciphertext with another note's
 * token and value, producing an on-chain commitment nobody can decrypt.
 */
const CANONICAL_RANK = {
    [formatted_types_1.OutputType.BroadcasterFee]: 0,
    [formatted_types_1.OutputType.Change]: 1,
    [formatted_types_1.OutputType.Transfer]: 2,
};
/**
 * `ByteUtils.fastHexToBytes` assumes lowercase — it maps any char >= '9' by subtracting
 * 87, so 'A'-'F' decode to negative nibbles and produce garbage with no error. EVM
 * addresses arrive EIP-55 checksummed, so anything user- or address-derived must be
 * normalised before conversion or the device is handed the wrong bytes silently.
 */
const hexToBytesSafe = (hex) => bytes_1.ByteUtils.fastHexToBytes(bytes_1.ByteUtils.strip0x(hex).toLowerCase());
exports.hexToBytesSafe = hexToBytesSafe;
const tokenHashBytes = (tokenHash) => bytes_1.ByteUtils.fastHexToBytes(bytes_1.ByteUtils.formatToByteLength(tokenHash, bytes_1.ByteLength.UINT_256));
/** Map one internal note to its device output, tagged by the note's own output type. */
const clearSignOutputForNote = (note) => {
    const tokenHash = tokenHashBytes(note.tokenHash);
    if ((0, is_defined_1.isDefined)(note.memoText) && note.memoText.length > 0) {
        // The device returns exactly three GCM blocks and `encryptV2` keeps `data[3]` as the
        // memo, so a clear-signed note has nowhere to carry one. Dropping it silently would
        // lose user data with no signal.
        throw new Error('CLEAR_SIGN does not support memo text on transact outputs.');
    }
    switch (note.outputType) {
        case formatted_types_1.OutputType.BroadcasterFee:
            return {
                kind: 'broadcaster',
                recipientMasterPublicKey: bytes_1.ByteUtils.nToBytes(note.receiverAddressData.masterPublicKey, bytes_1.ByteLength.UINT_256),
                recipientViewingPublicKey: note.receiverAddressData.viewingPublicKey,
                tokenHash,
                value: note.value,
            };
        case formatted_types_1.OutputType.Change:
            return { kind: 'change', tokenHash, value: note.value };
        case formatted_types_1.OutputType.Transfer:
            return {
                kind: 'transfer',
                recipient0zk: (0, bech32_1.encodeAddress)(note.receiverAddressData),
                tokenHash,
                value: note.value,
                outputType: formatted_types_1.OutputType.Transfer,
            };
        default:
            throw new Error(`CLEAR_SIGN unsupported output type: ${String(note.outputType)}.`);
    }
};
exports.clearSignOutputForNote = clearSignOutputForNote;
const clearSignOutputForUnshield = (note) => ({
    kind: 'unshield',
    recipientAddress: hexToBytesSafe(note.toAddress),
    // The TOKEN hash, not the note's commitment hash. Sending the latter would show the
    // user a meaningless token on the device and yield a commitment the host can never
    // reproduce, since the device derives it from whatever token it was handed.
    tokenHash: tokenHashBytes((0, note_util_1.getTokenDataHash)(note.tokenData)),
    value: note.value,
});
exports.clearSignOutputForUnshield = clearSignOutputForUnshield;
/**
 * Order the transact's outputs the way the device will.
 *
 * This is NOT cosmetic. The device computes its msgHash over `commitmentsOut` in the
 * order it received the outputs, while the engine builds `commitmentsOut` from
 * `allOutputs` in caller-add order. If those differ the two hashes can never agree — a
 * plain transfer-plus-change transact already differs, since the engine emits
 * [transfer, change] and the device expects [change, transfer].
 *
 * So the engine adopts the device's order for the whole transaction rather than trying to
 * permute responses back afterwards. Output order within a transact is arbitrary as long
 * as ciphertext[i] corresponds to commitmentsOut[i], so this is free.
 */
const canonicallyOrderOutputs = (outputs) => {
    const rankOf = (output) => {
        if (!(output instanceof transact_note_1.TransactNote)) {
            return 3; // unshield always last
        }
        if (!(0, is_defined_1.isDefined)(output.outputType)) {
            throw new Error('CLEAR_SIGN requires an output type on every transact output.');
        }
        return CANONICAL_RANK[output.outputType];
    };
    // Stable: same-rank outputs keep their engine order.
    return outputs
        .map((output, index) => ({ output, index }))
        .sort((a, b) => rankOf(a.output) - rankOf(b.output) || a.index - b.index)
        .map(({ output }) => output);
};
exports.canonicallyOrderOutputs = canonicallyOrderOutputs;
/**
 * Sort into the device's canonical order and record where each entry came from.
 *
 * Sorting is stable within a rank, so two outputs of the same type keep their relative
 * engine order and the mapping stays unambiguous.
 */
const orderClearSignOutputs = (internalOutputs, unshieldNote) => {
    const ranked = internalOutputs.map((note, index) => ({ note, index }));
    for (const { note } of ranked) {
        if (!(0, is_defined_1.isDefined)(note.outputType)) {
            throw new Error('CLEAR_SIGN requires an output type on every transact output.');
        }
    }
    ranked.sort((a, b) => {
        const rankDelta = CANONICAL_RANK[a.note.outputType] -
            CANONICAL_RANK[b.note.outputType];
        // Stable within a rank: preserve engine order so the mapping stays unambiguous.
        return rankDelta !== 0 ? rankDelta : a.index - b.index;
    });
    const outputs = ranked.map(({ note }) => (0, exports.clearSignOutputForNote)(note));
    const sourceIndices = ranked.map(({ index }) => index);
    // The unshield always goes last — it shares the final canonical slot with transfers and
    // carries no ciphertext, so keeping it at the tail leaves the note indices contiguous.
    if ((0, is_defined_1.isDefined)(unshieldNote)) {
        outputs.push((0, exports.clearSignOutputForUnshield)(unshieldNote));
        sourceIndices.push(null);
    }
    return { outputs, sourceIndices };
};
exports.orderClearSignOutputs = orderClearSignOutputs;
//# sourceMappingURL=clear-sign-request.js.map