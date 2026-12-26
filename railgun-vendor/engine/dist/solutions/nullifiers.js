"use strict";
/**
 * CIRCUITS (V2)
 *
 * Valid, currently used:
 * All circuits with 1 - 10 inputs and 1 - 5 outputs, less the 10x5 circuit
 *
 * Valid, but currently unused:
 * 11x1, 12x1, 13x1
 * 1x10, 1x13
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.maxInputsForOutputCount = exports.isValidNullifierCount = exports.CLEAR_SIGNING_ATTEMPT = exports.BLIND_SIGNING_ATTEMPT = exports.CLEAR_SIGN_SIGNING_ENVELOPE = exports.DEFAULT_SIGNING_ENVELOPE = exports.MAX_INPUTS = exports.VALID_OUTPUT_COUNTS = exports.VALID_INPUT_COUNTS = void 0;
exports.VALID_INPUT_COUNTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
exports.VALID_OUTPUT_COUNTS = [1, 2, 3, 4, 5];
exports.MAX_INPUTS = Math.max(...exports.VALID_INPUT_COUNTS);
/** Circuit limits — what every software wallet and blind-signing hardware wallet gets. */
exports.DEFAULT_SIGNING_ENVELOPE = {
    validInputCounts: exports.VALID_INPUT_COUNTS,
    maxOutputs: Math.max(...exports.VALID_OUTPUT_COUNTS),
};
/** Ledger CLEAR_SIGN limits. Mirrors `validateClearSignShape` in the device library. */
exports.CLEAR_SIGN_SIGNING_ENVELOPE = {
    validInputCounts: [1, 2, 3],
    maxOutputs: 3,
    maxInputsPlusOutputs: 5,
};
/** Blind signing: full circuit envelope. Every software wallet, and any device, always. */
exports.BLIND_SIGNING_ATTEMPT = {
    useClearSign: false,
    envelope: exports.DEFAULT_SIGNING_ENVELOPE,
};
/** Clear signing: the device's tighter envelope. Only offered when the batch qualifies. */
exports.CLEAR_SIGNING_ATTEMPT = {
    useClearSign: true,
    envelope: exports.CLEAR_SIGN_SIGNING_ENVELOPE,
};
const isValidNullifierCount = (utxoCount, envelope = exports.DEFAULT_SIGNING_ENVELOPE) => envelope.validInputCounts.includes(utxoCount);
exports.isValidNullifierCount = isValidNullifierCount;
/**
 * Largest input count still usable once the output count is known. Returns 0 when the
 * outputs alone already exceed what the signer can handle.
 */
const maxInputsForOutputCount = (outputCount, envelope = exports.DEFAULT_SIGNING_ENVELOPE) => {
    const maxInputs = Math.max(...envelope.validInputCounts);
    if (envelope.maxInputsPlusOutputs === undefined) {
        return maxInputs;
    }
    return Math.max(0, Math.min(maxInputs, envelope.maxInputsPlusOutputs - outputCount));
};
exports.maxInputsForOutputCount = maxInputsForOutputCount;
//# sourceMappingURL=nullifiers.js.map