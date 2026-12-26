"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.verifyClearSignUnshieldOutput = exports.verifyAndRebuildClearSignOutputs = exports.assertDeviceSignature = exports.verifyClearSignNoteOutput = void 0;
const circomlibjs_1 = require("@railgun-community/circomlibjs");
const memo_1 = require("../note/memo");
const note_util_1 = require("../note/note-util");
const transact_note_1 = require("../note/transact-note");
const aes_1 = require("../utils/encryption/aes");
const bytes_1 = require("../utils/bytes");
const is_defined_1 = require("../utils/is-defined");
const keys_utils_1 = require("../utils/keys-utils");
const poseidon_1 = require("../utils/poseidon");
const clear_sign_1 = require("../wallet/clear-sign");
const assertBytesEqual = (actual, expected, label) => {
    const equal = actual.length === expected.length && actual.every((byte, index) => byte === expected[index]);
    if (!equal) {
        throw new Error(`CLEAR_SIGN ${label} mismatch: device returned ${bytes_1.ByteUtils.fastBytesToHex(actual)}, host derived ${bytes_1.ByteUtils.fastBytesToHex(expected)}.`);
    }
};
const assertHexEqual = (actual, expected, label) => {
    if (actual.toLowerCase() !== expected.toLowerCase()) {
        throw new Error(`CLEAR_SIGN ${label} mismatch: got ${actual}, expected ${expected}.`);
    }
};
/**
 * Reconstruct the annotationData the device folded into its boundParamsHash.
 *
 * Only `transfer` responses carry an `annotationIv`, and reproducing those exact bytes is
 * the only purpose such an IV can serve — `createEncryptedNoteAnnotationDataV2` is AES-CTR
 * over [outputType||senderRandom, zeros, walletSource] under the viewing key, fully
 * determined once the IV is fixed. Change and broadcaster outputs return no IV, so their
 * annotationData is empty.
 *
 * HYPOTHESIS until the device round-trip confirms it: if the rebuilt boundParamsHash does
 * not reproduce the device's msgHash, this is the first thing to vary.
 */
const rebuildAnnotationData = (note, decoded, senderRandomHex, viewingPrivateKey) => {
    if (!(0, is_defined_1.isDefined)(decoded.annotationIv)) {
        return '0x';
    }
    if (!(0, is_defined_1.isDefined)(note.outputType)) {
        throw new Error('CLEAR_SIGN output type must be set to rebuild annotation data.');
    }
    if (!(0, is_defined_1.isDefined)(note.walletSource)) {
        throw new Error('CLEAR_SIGN wallet source must be set to rebuild annotation data.');
    }
    const annotationData = memo_1.Memo.createEncryptedNoteAnnotationDataV2(note.outputType, senderRandomHex, note.walletSource, viewingPrivateKey, bytes_1.ByteUtils.fastBytesToHex(decoded.annotationIv));
    return bytes_1.ByteUtils.hexlify(annotationData, true);
};
/**
 * Verify one device-generated note output against the approved note, and rebuild the
 * commitment and ciphertext from the device's randomness.
 *
 * Throws on any mismatch. Never returns partially-verified data.
 */
const verifyClearSignNoteOutput = async (note, decoded, senderViewingKeys, senderMasterPublicKey) => {
    if (decoded.kind === 'unshield') {
        throw new Error('CLEAR_SIGN expected a note output, got an unshield commitment.');
    }
    // ── 1. Field widths ────────────────────────────────────────────────────────
    const randomHex = bytes_1.ByteUtils.fastBytesToHex(decoded.random);
    (0, note_util_1.assertValidNoteRandom)(randomHex);
    if (decoded.senderRandom.length !== clear_sign_1.CLEAR_SIGN_BYTES_SENDER_RANDOM) {
        throw new Error(`CLEAR_SIGN senderRandom must be ${clear_sign_1.CLEAR_SIGN_BYTES_SENDER_RANDOM} bytes, got ${decoded.senderRandom.length}.`);
    }
    const senderRandomHex = bytes_1.ByteUtils.fastBytesToHex(decoded.senderRandom);
    // ── 2. Blinded keys must recompute from the returned randomness ────────────
    // Deterministic given (sender pubkey, receiver pubkey, random, senderRandom), so this
    // proves the device blinded with exactly the randomness it handed back.
    const { blindedSenderViewingKey, blindedReceiverViewingKey } = (0, keys_utils_1.getNoteBlindingKeys)(senderViewingKeys.pubkey, note.receiverAddressData.viewingPublicKey, randomHex, senderRandomHex);
    assertBytesEqual(decoded.senderBlindingKey, blindedSenderViewingKey, 'blindedSenderViewingKey');
    assertBytesEqual(decoded.recipientBlindingKey, blindedReceiverViewingKey, 'blindedReceiverViewingKey');
    // ── 3. GCM authentication ─────────────────────────────────────────────────
    // Derived from the RECOMPUTED blinded key, not the device's copy. The auth tag only
    // validates if the device encrypted under the key the recipient will independently
    // derive — which is precisely the property that makes the note spendable.
    const sharedKey = await (0, keys_utils_1.getSharedSymmetricKey)(senderViewingKeys.privateKey, blindedReceiverViewingKey);
    if (!(0, is_defined_1.isDefined)(sharedKey)) {
        throw new Error('CLEAR_SIGN could not derive the shared symmetric key.');
    }
    const ciphertextHex = bytes_1.ByteUtils.fastBytesToHex(decoded.ciphertext);
    const dataBlocks = [
        ciphertextHex.substring(0, 64),
        ciphertextHex.substring(64, 128),
        ciphertextHex.substring(128, 192),
    ];
    let decrypted;
    try {
        // The empty 4th block is the memo slot. The device returns exactly three blocks, and
        // an empty update contributes nothing to the GHASH, so this matches both the device's
        // tag and what the recipient's scan will do (transact-note.ts:389).
        decrypted = aes_1.AES.decryptGCM({
            iv: bytes_1.ByteUtils.fastBytesToHex(decoded.iv),
            tag: bytes_1.ByteUtils.fastBytesToHex(decoded.tag),
            data: [...dataBlocks, ''],
        }, sharedKey).map((value) => bytes_1.ByteUtils.hexlify(value));
    }
    catch (cause) {
        throw new Error('CLEAR_SIGN ciphertext failed authentication — the recipient would be unable to decrypt this note, making the funds unspendable.');
    }
    // ── 4. Plaintext must equal the approved note ─────────────────────────────
    const expectedEncodedMPK = transact_note_1.TransactNote.getEncodedMasterPublicKey(senderRandomHex, note.receiverAddressData.masterPublicKey, senderMasterPublicKey);
    const expectedTokenHash = bytes_1.ByteUtils.formatToByteLength(note.tokenHash, bytes_1.ByteLength.UINT_256);
    const expectedValue = bytes_1.ByteUtils.nToHex(BigInt(note.value), bytes_1.ByteLength.UINT_128);
    assertHexEqual(bytes_1.ByteUtils.hexToBigInt(decrypted[0]).toString(), expectedEncodedMPK.toString(), 'encoded master public key');
    assertHexEqual(bytes_1.ByteUtils.strip0x(decrypted[1]), expectedTokenHash, 'token hash');
    assertHexEqual(bytes_1.ByteUtils.strip0x(decrypted[2]).substring(0, 32), randomHex, 'encrypted random');
    assertHexEqual(bytes_1.ByteUtils.strip0x(decrypted[2]).substring(32, 64), expectedValue, 'value');
    // ── 5. Rebuild the commitment from the DEVICE's randomness ────────────────
    const notePublicKey = (0, poseidon_1.poseidon)([
        note.receiverAddressData.masterPublicKey,
        bytes_1.ByteUtils.hexToBigInt(randomHex),
    ]);
    const hash = (0, poseidon_1.poseidon)([notePublicKey, bytes_1.ByteUtils.hexToBigInt(note.tokenHash), note.value]);
    const commitmentCiphertext = {
        ciphertext: [
            bytes_1.ByteUtils.hexlify(`${bytes_1.ByteUtils.fastBytesToHex(decoded.iv)}${bytes_1.ByteUtils.fastBytesToHex(decoded.tag)}`, true),
            bytes_1.ByteUtils.hexlify(dataBlocks[0], true),
            bytes_1.ByteUtils.hexlify(dataBlocks[1], true),
            bytes_1.ByteUtils.hexlify(dataBlocks[2], true),
        ],
        blindedSenderViewingKey: bytes_1.ByteUtils.hexlify(blindedSenderViewingKey, true),
        blindedReceiverViewingKey: bytes_1.ByteUtils.hexlify(blindedReceiverViewingKey, true),
        annotationData: rebuildAnnotationData(note, decoded, senderRandomHex, senderViewingKeys.privateKey),
        // The device returns exactly 96 bytes (three GCM blocks) and `encryptV2` keeps
        // `data[3]` as the memo, so a clear-signed note carries no memo block.
        memo: '0x',
    };
    return { notePublicKey, hash, commitmentCiphertext };
};
exports.verifyClearSignNoteOutput = verifyClearSignNoteOutput;
/**
 * The device returns the message it signed. Recompute it from the rebuilt inputs and
 * require agreement, then check the signature itself against the wallet's spending public
 * key.
 *
 * Both run before proof generation deliberately. The circuit does verify the signature —
 * but only after a full proving run, and it surfaces as an opaque witness-generation
 * failure pointing nowhere near the device. Here the error names the cause.
 */
const assertDeviceSignature = (publicInputs, spendingPublicKey, result) => {
    const recomputed = (0, poseidon_1.poseidon)([
        publicInputs.merkleRoot,
        publicInputs.boundParamsHash,
        ...publicInputs.nullifiers,
        ...publicInputs.commitmentsOut,
    ]);
    const returned = bytes_1.ByteUtils.hexToBigInt(bytes_1.ByteUtils.fastBytesToHex(result.msgHash));
    if (recomputed !== returned) {
        throw new Error(`CLEAR_SIGN msgHash mismatch: device signed ${returned}, host rebuilt ${recomputed}. ` +
            'The boundParams the host reconstructed are not the ones the device signed.');
    }
    if (!circomlibjs_1.eddsa.verifyPoseidon(recomputed, result.signature, spendingPublicKey)) {
        throw new Error('CLEAR_SIGN signature does not verify against this wallet spending public key.');
    }
};
exports.assertDeviceSignature = assertDeviceSignature;
/**
 * Verify every device output and rebuild the engine-ordered notes and ciphertext.
 *
 * `sourceIndices` un-permutes: device responses arrive aligned to the *canonically sorted*
 * request, while `finalizeTransactionRequest` expects engine order. Walking the
 * permutation is what keeps each note paired with its own ciphertext.
 */
const verifyAndRebuildClearSignOutputs = async (internalOutputs, unshieldNote, sourceIndices, result, senderViewingKeys, senderMasterPublicKey) => {
    if (result.outputs.length !== sourceIndices.length) {
        throw new Error(`CLEAR_SIGN device returned ${result.outputs.length} outputs, expected ${sourceIndices.length}.`);
    }
    const rebuiltNotes = new Array(internalOutputs.length);
    const rebuiltCiphertext = new Array(internalOutputs.length);
    // Sequential by necessity: keeping the loop ordered makes a failure point at a
    // specific device output rather than surfacing as an unordered rejection.
    for (let deviceIndex = 0; deviceIndex < result.outputs.length; deviceIndex += 1) {
        const sourceIndex = sourceIndices[deviceIndex];
        const decoded = result.outputs[deviceIndex];
        if (sourceIndex === null) {
            if (!(0, is_defined_1.isDefined)(unshieldNote)) {
                throw new Error('CLEAR_SIGN device returned an unshield output for a transact with none.');
            }
            (0, exports.verifyClearSignUnshieldOutput)(unshieldNote, decoded);
            continue;
        }
        const approved = internalOutputs[sourceIndex];
        if (!(0, is_defined_1.isDefined)(approved)) {
            throw new Error(`CLEAR_SIGN device output ${deviceIndex} maps to no approved note.`);
        }
        if (decoded.kind === 'unshield') {
            throw new Error(`CLEAR_SIGN device output ${deviceIndex} is an unshield in a note slot.`);
        }
        // Rebuild the note with the device's randomness FIRST, so verification compares
        // against a note whose npk/hash already reflect what the device committed to.
        const note = transact_note_1.TransactNote.withExternalRandomness(approved, bytes_1.ByteUtils.fastBytesToHex(decoded.random), bytes_1.ByteUtils.fastBytesToHex(decoded.senderRandom));
        // eslint-disable-next-line no-await-in-loop
        const verified = await (0, exports.verifyClearSignNoteOutput)(note, decoded, senderViewingKeys, senderMasterPublicKey);
        rebuiltNotes[sourceIndex] = note;
        rebuiltCiphertext[sourceIndex] = verified.commitmentCiphertext;
    }
    const missing = rebuiltNotes.findIndex((note) => !(0, is_defined_1.isDefined)(note));
    if (missing !== -1) {
        throw new Error(`CLEAR_SIGN no device output covered approved note ${missing}.`);
    }
    return {
        internalOutputs: rebuiltNotes,
        commitmentCiphertext: rebuiltCiphertext,
    };
};
exports.verifyAndRebuildClearSignOutputs = verifyAndRebuildClearSignOutputs;
/**
 * An unshield note has no randomness at all — `npk` is the recipient address and the
 * commitment is a pure function of (toAddress, tokenData, value). So the host computes it
 * and compares; adopting the device's value would trust it for nothing in return.
 */
const verifyClearSignUnshieldOutput = (note, decoded) => {
    if (decoded.kind !== 'unshield') {
        throw new Error(`CLEAR_SIGN expected an unshield commitment, got a ${decoded.kind} note.`);
    }
    const expected = note.hash;
    const returned = bytes_1.ByteUtils.hexToBigInt(bytes_1.ByteUtils.fastBytesToHex(decoded.commitment));
    if (returned !== expected) {
        throw new Error(`CLEAR_SIGN unshield commitment mismatch: device returned ${returned}, host derived ${expected}.`);
    }
    return expected;
};
exports.verifyClearSignUnshieldOutput = verifyClearSignUnshieldOutput;
//# sourceMappingURL=clear-sign-verify.js.map