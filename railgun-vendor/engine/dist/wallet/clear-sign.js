"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.decodeClearSignConnectorResult = exports.assertClearSignOutputsAligned = exports.assertClearSignRequest = exports.assertClearSignTxidVersion = exports.assertClearSignShape = exports.decodeClearSignOutput = exports.CLEAR_SIGN_RESPONSE_BYTES_UNSHIELD = exports.CLEAR_SIGN_RESPONSE_BYTES_TRANSFER = exports.CLEAR_SIGN_RESPONSE_BYTES_NOTE = exports.connectorSignatureToSignature = exports.CLEAR_SIGN_BYTES_COMMITMENT = exports.CLEAR_SIGN_BYTES_WALLET_SOURCE = exports.CLEAR_SIGN_BYTES_ANNOTATION_IV = exports.CLEAR_SIGN_BYTES_SENDER_RANDOM = exports.CLEAR_SIGN_BYTES_CIPHERTEXT = exports.CLEAR_SIGN_BYTES_TAG = exports.CLEAR_SIGN_BYTES_IV = exports.CLEAR_SIGN_BYTES_BLINDING_KEY = exports.CLEAR_SIGN_BYTES_RANDOM = exports.CLEAR_SIGN_MAX_MEMO_BYTES = exports.CLEAR_SIGN_DEFAULT_MODE = exports.CLEAR_SIGN_MAX_INPUTS_PLUS_OUTPUTS = exports.CLEAR_SIGN_MAX_OUTPUTS = exports.CLEAR_SIGN_MIN_OUTPUTS = exports.CLEAR_SIGN_MAX_INPUTS = exports.CLEAR_SIGN_MIN_INPUTS = void 0;
const poi_types_1 = require("../models/poi-types");
const is_defined_1 = require("../utils/is-defined");
/**
 * Ledger CLEAR_SIGN transact contract — declared here, imported from nowhere.
 *
 * These types are structurally identical to the ones `@railgun-community/ledger-client`
 * exports, and TypeScript's structural typing is what makes its connector satisfy
 * `ExternalSignerConnector` without either package importing the other. That is
 * deliberate and must stay that way:
 *
 *   - the engine is CommonJS (`module: commonjs`), ledger-client is ESM-only
 *     (`"type": "module"`, and its `exports` map exposes only an `import` condition),
 *     so a real import would not resolve;
 *   - ledger-client already models engine concepts (`PublicInputsRailgun`, `Signature`)
 *     and injects itself via `setConnector`, so importing it back closes a cycle;
 *   - the engine stays device-agnostic — a second hardware vendor must not require
 *     engine changes.
 *
 * Everything the engine sees is DECODED. Raw device bytes and the 208-byte OUT_* tuple
 * layout stay inside the device library, which owns the wire format and its vectors.
 */
// ─── Device shape limits (firmware Poseidon arity cap) ────────────────────────
exports.CLEAR_SIGN_MIN_INPUTS = 1;
exports.CLEAR_SIGN_MAX_INPUTS = 3;
exports.CLEAR_SIGN_MIN_OUTPUTS = 1;
exports.CLEAR_SIGN_MAX_OUTPUTS = 3;
exports.CLEAR_SIGN_MAX_INPUTS_PLUS_OUTPUTS = 5;
exports.CLEAR_SIGN_DEFAULT_MODE = 'prefer';
/** Device caps a transfer memo at 32 bytes; engine `memoText` has no such limit. */
exports.CLEAR_SIGN_MAX_MEMO_BYTES = 32;
// ─── Field widths ────────────────────────────────────────────────────────────
const BYTES_MERKLE_ROOT = 32;
const BYTES_NULLIFIER = 32;
const BYTES_TOKEN_HASH = 32;
const BYTES_MPK = 32;
const BYTES_VIEWING_PUBKEY = 32;
const BYTES_ADAPT_CONTRACT = 20;
const BYTES_ADAPT_PARAMS = 32;
const BYTES_EVM_ADDRESS = 20;
const LENGTH_0ZK_ADDRESS = 127;
const MAX_UINT48 = 2n ** 48n;
const MAX_UINT64 = 2n ** 64n;
const MAX_UINT256 = 2n ** 256n;
/** Decoded OUT_* field widths — consumed by the checks in `transaction/clear-sign-verify`. */
exports.CLEAR_SIGN_BYTES_RANDOM = 16;
exports.CLEAR_SIGN_BYTES_BLINDING_KEY = 32;
exports.CLEAR_SIGN_BYTES_IV = 16;
exports.CLEAR_SIGN_BYTES_TAG = 16;
exports.CLEAR_SIGN_BYTES_CIPHERTEXT = 96;
exports.CLEAR_SIGN_BYTES_SENDER_RANDOM = 15;
exports.CLEAR_SIGN_BYTES_ANNOTATION_IV = 16;
exports.CLEAR_SIGN_BYTES_WALLET_SOURCE = 15;
exports.CLEAR_SIGN_BYTES_COMMITMENT = 32;
/** Copy a connector signature into an engine `Signature`, dropping any other fields. */
const connectorSignatureToSignature = (signature) => ({
    R8: [signature.R8[0], signature.R8[1]],
    S: signature.S,
});
exports.connectorSignatureToSignature = connectorSignatureToSignature;
// ─── Wire decode ─────────────────────────────────────────────────────────────
/**
 * Device response lengths. `broadcaster`/`change` carry the 208-byte tuple plus
 * `senderRandom`; `transfer` adds `annotationIv`; `unshield` is just its commitment.
 */
exports.CLEAR_SIGN_RESPONSE_BYTES_NOTE = 223;
exports.CLEAR_SIGN_RESPONSE_BYTES_TRANSFER = 239;
exports.CLEAR_SIGN_RESPONSE_BYTES_UNSHIELD = 32;
const OFFSET_RANDOM_END = 16;
const OFFSET_SENDER_BLINDING_END = 48;
const OFFSET_RECIPIENT_BLINDING_END = 80;
const OFFSET_IV_END = 96;
const OFFSET_TAG_END = 112;
const OFFSET_CIPHERTEXT_END = 208;
const OFFSET_SENDER_RANDOM_END = 223;
const OFFSET_ANNOTATION_IV_END = 239;
/**
 * Decode one raw OUT_* response.
 *
 *   tuple(208) = random(16) || Blind1(32) || Blind2(32) || IV(16) || tag(16) || ct(96)
 *   + senderRandom(15)  [+ annotationIv(16) for transfer];  unshield = commitment(32)
 *
 * This mirrors `decodeClearSignOutput` in `@railgun-community/ledger-client`, which the
 * engine cannot call: it is a value export from an ESM-only package whose `exports` map
 * has no `require` condition, and the engine is CommonJS. Types can still be shared by
 * structure (they are erased), but this function has to exist here.
 *
 * The layout is firmware-pinned (1.6.1 clear-sign-v1). If it ever drifts, the output
 * verification catches it immediately and loudly — wrong offsets mean the blinded keys
 * will not recompute and the ciphertext will not decrypt — so this never silently
 * produces a wrong commitment.
 */
const decodeClearSignOutput = (result) => {
    const { kind, response } = result;
    if (kind === 'unshield') {
        assertByteLength(response, exports.CLEAR_SIGN_RESPONSE_BYTES_UNSHIELD, 'unshield response');
        return { kind, commitment: response.slice() };
    }
    const expectedLength = kind === 'transfer'
        ? exports.CLEAR_SIGN_RESPONSE_BYTES_TRANSFER
        : exports.CLEAR_SIGN_RESPONSE_BYTES_NOTE;
    assertByteLength(response, expectedLength, `${kind} response`);
    const decoded = {
        kind,
        random: response.slice(0, OFFSET_RANDOM_END),
        senderBlindingKey: response.slice(OFFSET_RANDOM_END, OFFSET_SENDER_BLINDING_END),
        recipientBlindingKey: response.slice(OFFSET_SENDER_BLINDING_END, OFFSET_RECIPIENT_BLINDING_END),
        iv: response.slice(OFFSET_RECIPIENT_BLINDING_END, OFFSET_IV_END),
        tag: response.slice(OFFSET_IV_END, OFFSET_TAG_END),
        ciphertext: response.slice(OFFSET_TAG_END, OFFSET_CIPHERTEXT_END),
        senderRandom: response.slice(OFFSET_CIPHERTEXT_END, OFFSET_SENDER_RANDOM_END),
    };
    return kind === 'transfer'
        ? {
            ...decoded,
            annotationIv: response.slice(OFFSET_SENDER_RANDOM_END, OFFSET_ANNOTATION_IV_END),
        }
        : decoded;
};
exports.decodeClearSignOutput = decodeClearSignOutput;
// ─── Guards ──────────────────────────────────────────────────────────────────
const assertByteLength = (value, expected, label) => {
    if (value.length !== expected) {
        throw new Error(`CLEAR_SIGN ${label} must be ${expected} bytes, got ${value.length}.`);
    }
};
const assertUintRange = (value, exclusiveMax, label) => {
    if (value < 0n || value >= exclusiveMax) {
        throw new Error(`CLEAR_SIGN ${label} out of range: ${value}.`);
    }
};
/**
 * Device Poseidon arity cap. The engine permits up to 5 outputs and many more inputs, so
 * a clear-sign wallet must have its spending solutions constrained to this envelope
 * before a batch is built.
 */
const assertClearSignShape = (nIn, nOut) => {
    const bounds = [
        ['nIn', nIn, exports.CLEAR_SIGN_MIN_INPUTS, exports.CLEAR_SIGN_MAX_INPUTS],
        ['nOut', nOut, exports.CLEAR_SIGN_MIN_OUTPUTS, exports.CLEAR_SIGN_MAX_OUTPUTS],
    ];
    for (const [label, value, min, max] of bounds) {
        if (!Number.isInteger(value) || value < min || value > max) {
            throw new Error(`CLEAR_SIGN ${label} must be an integer in [${min}, ${max}], got ${value}.`);
        }
    }
    if (nIn + nOut > exports.CLEAR_SIGN_MAX_INPUTS_PLUS_OUTPUTS) {
        throw new Error(`CLEAR_SIGN shape n+m must be <= ${exports.CLEAR_SIGN_MAX_INPUTS_PLUS_OUTPUTS} (device Poseidon arity cap), got n=${nIn} m=${nOut}.`);
    }
};
exports.assertClearSignShape = assertClearSignShape;
/** Only V2 is implemented. V3 must never silently fall through to host encryption. */
const assertClearSignTxidVersion = (txidVersion) => {
    if (txidVersion !== poi_types_1.TXIDVersion.V2_PoseidonMerkle) {
        throw new Error(`CLEAR_SIGN is only implemented for ${poi_types_1.TXIDVersion.V2_PoseidonMerkle}, got ${txidVersion}.`);
    }
};
exports.assertClearSignTxidVersion = assertClearSignTxidVersion;
/**
 * Canonical device ordering is broadcaster -> change -> (transfer | unshield), with at
 * most one broadcaster and one change. Transfer-vs-unshield relative order is left
 * unconstrained: the host library sends outputs in array order and validates only counts,
 * so whether firmware accepts both together is unconfirmed.
 */
const OUTPUT_RANK = {
    broadcaster: 0,
    change: 1,
    transfer: 2,
    unshield: 2,
};
const assertCanonicalOutputOrder = (outputs) => {
    for (const kind of ['broadcaster', 'change']) {
        const count = outputs.filter((output) => output.kind === kind).length;
        if (count > 1) {
            throw new Error(`CLEAR_SIGN expects at most one ${kind} output, got ${count}.`);
        }
    }
    for (let index = 1; index < outputs.length; index += 1) {
        const previous = outputs[index - 1];
        const current = outputs[index];
        if (OUTPUT_RANK[current.kind] < OUTPUT_RANK[previous.kind]) {
            throw new Error(`CLEAR_SIGN outputs must be ordered broadcaster -> change -> (transfer | unshield), got ${previous.kind} before ${current.kind} at index ${index}.`);
        }
    }
};
const assertOutput = (output, index) => {
    const label = `outputs[${index}] (${output.kind})`;
    assertByteLength(output.tokenHash, BYTES_TOKEN_HASH, `${label} tokenHash`);
    assertUintRange(output.value, MAX_UINT256, `${label} value`);
    switch (output.kind) {
        case 'broadcaster':
            assertByteLength(output.recipientMasterPublicKey, BYTES_MPK, `${label} recipientMasterPublicKey`);
            assertByteLength(output.recipientViewingPublicKey, BYTES_VIEWING_PUBKEY, `${label} recipientViewingPublicKey`);
            break;
        case 'change':
            break;
        case 'transfer':
            if (output.recipient0zk.length !== LENGTH_0ZK_ADDRESS) {
                throw new Error(`CLEAR_SIGN ${label} recipient0zk must be ${LENGTH_0ZK_ADDRESS} characters, got ${output.recipient0zk.length}.`);
            }
            if ((0, is_defined_1.isDefined)(output.memo) && output.memo.length > exports.CLEAR_SIGN_MAX_MEMO_BYTES) {
                throw new Error(`CLEAR_SIGN ${label} memo must be <= ${exports.CLEAR_SIGN_MAX_MEMO_BYTES} bytes, got ${output.memo.length}.`);
            }
            break;
        case 'unshield':
            assertByteLength(output.recipientAddress, BYTES_EVM_ADDRESS, `${label} recipientAddress`);
            break;
    }
};
/** Full structural validation of a request, before any device round-trip. */
const assertClearSignRequest = (request) => {
    (0, exports.assertClearSignShape)(request.nullifiers.length, request.outputs.length);
    assertByteLength(request.merkleRoot, BYTES_MERKLE_ROOT, 'merkleRoot');
    request.nullifiers.forEach((nullifier, index) => assertByteLength(nullifier, BYTES_NULLIFIER, `nullifiers[${index}]`));
    const { boundParams } = request;
    assertUintRange(boundParams.minGasPrice, MAX_UINT48, 'boundParams.minGasPrice');
    assertUintRange(boundParams.chainId, MAX_UINT64, 'boundParams.chainId');
    if ((0, is_defined_1.isDefined)(boundParams.adaptContract)) {
        assertByteLength(boundParams.adaptContract, BYTES_ADAPT_CONTRACT, 'boundParams.adaptContract');
    }
    if ((0, is_defined_1.isDefined)(boundParams.adaptParams)) {
        assertByteLength(boundParams.adaptParams, BYTES_ADAPT_PARAMS, 'boundParams.adaptParams');
    }
    if ((0, is_defined_1.isDefined)(request.walletSource)) {
        assertByteLength(request.walletSource, exports.CLEAR_SIGN_BYTES_WALLET_SOURCE, 'walletSource');
    }
    request.outputs.forEach(assertOutput);
    assertCanonicalOutputOrder(request.outputs);
};
exports.assertClearSignRequest = assertClearSignRequest;
/**
 * The device response must line up 1:1 with the request. A connector that drops
 * `outputs`, returns too few, or permutes kinds would otherwise mis-pair ciphertext with
 * notes downstream — which produces an on-chain commitment the recipient can never
 * decrypt. Fail closed here rather than discover it during proof generation.
 */
const assertClearSignOutputsAligned = (request, outputs) => {
    if (outputs.length !== request.outputs.length) {
        throw new Error(`CLEAR_SIGN device returned ${outputs.length} outputs, expected ${request.outputs.length}.`);
    }
    request.outputs.forEach((requested, index) => {
        const returned = outputs[index];
        if (returned.kind !== requested.kind) {
            throw new Error(`CLEAR_SIGN outputs[${index}] kind mismatch: requested ${requested.kind}, device returned ${returned.kind}.`);
        }
    });
};
exports.assertClearSignOutputsAligned = assertClearSignOutputsAligned;
/**
 * Validate a raw connector result and decode it. A connector that ignored the clear-sign
 * argument returns a bare `Signature` with no `clearSign` — that must fail loudly rather
 * than fall through to host encryption against a device signature over different
 * boundParams.
 */
const decodeClearSignConnectorResult = (request, result) => {
    const { clearSign } = result;
    if (!(0, is_defined_1.isDefined)(clearSign)) {
        throw new Error('CLEAR_SIGN connector returned no clear-sign data — it did not clear-sign the request.');
    }
    (0, exports.assertClearSignOutputsAligned)(request, clearSign.outputs);
    return {
        signature: (0, exports.connectorSignatureToSignature)(result),
        msgHash: clearSign.msgHash,
        outputs: clearSign.outputs.map(exports.decodeClearSignOutput),
    };
};
exports.decodeClearSignConnectorResult = decodeClearSignConnectorResult;
//# sourceMappingURL=clear-sign.js.map