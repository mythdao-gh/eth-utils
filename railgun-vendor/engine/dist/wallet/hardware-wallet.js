"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HardwareWallet = exports.publicInputsHash = void 0;
const bytes_1 = require("../utils/bytes");
const hash_1 = require("../utils/hash");
const keys_utils_1 = require("../utils/keys-utils");
const abstract_wallet_1 = require("./abstract-wallet");
const railgun_wallet_1 = require("./railgun-wallet");
const is_defined_1 = require("../utils/is-defined");
const poseidon_1 = require("../utils/poseidon");
const nullifiers_1 = require("../solutions/nullifiers");
const clear_sign_1 = require("./clear-sign");
const MAX_RAILGUN_ACCOUNT_INDEX = 0x7fff_ffff;
const assertRailgunAccountIndex = (railgunAccountIndex) => {
    if (!Number.isInteger(railgunAccountIndex) ||
        railgunAccountIndex < 0 ||
        railgunAccountIndex > MAX_RAILGUN_ACCOUNT_INDEX) {
        throw new Error(`Hardware wallet railgunAccountIndex must be an integer from 0 to ${MAX_RAILGUN_ACCOUNT_INDEX}.`);
    }
};
/** The message a RAILGUN transact signs: poseidon over its public inputs. */
const publicInputsHash = (publicInputs) => (0, poseidon_1.poseidon)([
    publicInputs.merkleRoot,
    publicInputs.boundParamsHash,
    ...publicInputs.nullifiers,
    ...publicInputs.commitmentsOut,
]);
exports.publicInputsHash = publicInputsHash;
class HardwareWallet extends railgun_wallet_1.RailgunWallet {
    connector;
    storedSpendingPublicKey;
    railgunAccountIndex;
    /**
     * Route transacts through the Ledger clear-sign flow. Off by default.
     *
     * The connector exposes no capability surface — clear-sign support is advertised by the
     * device app profile (`capabilities.railgunClearSign`), which only the integrator can
     * see — so this flag is the integrator's assertion that the connected device supports
     * it. If that assertion is wrong the device simply returns no clear-sign data, and
     * `clearSignTransact` throws rather than falling back to host encryption.
     */
    clearSignEnabled = false;
    /**
     * Narrow the shape envelope while clear-signing: the device builds and hashes the
     * transact itself, so its Poseidon arity caps it at 1-3 inputs, 1-3 outputs, n+m <= 5.
     * Blind signing is unaffected — the device only ever receives a 32-byte hash and never
     * sees the counts — so the default envelope stands there.
     */
    get signingEnvelope() {
        return this.signingAttempts[0].envelope;
    }
    /**
     * How to choose between clear and blind signing per batch. Only consulted when
     * `clearSignEnabled` is true — the flag stays the integrator's assertion that the device
     * *can* clear-sign, and this decides whether it *should* for a given batch.
     */
    clearSignMode = clear_sign_1.CLEAR_SIGN_DEFAULT_MODE;
    /**
     * Most transactions a batch may split into and still be worth clear-signing. Each
     * transaction costs the user one on-device review, so this is a UX ceiling, not a
     * safety one. Undefined means no ceiling.
     *
     * Only meaningful under `prefer`: it is what makes the fallback fire on the common case
     * (a wallet of small UTXOs) rather than only on the rare shape that cannot be split at
     * all. Under `require` it turns into a hard failure, which is what `require` means.
     */
    clearSignMaxTransactions;
    /**
     * Clear-sign first when the device can, blind second unless the caller forbade the
     * downgrade. Only shapes are decided here; whether a specific batch qualifies at all
     * (V2, no memo text) is the batch's own precheck, since it depends on the outputs.
     */
    get signingAttempts() {
        if (!this.clearSignEnabled || this.clearSignMode === 'never') {
            return [nullifiers_1.BLIND_SIGNING_ATTEMPT];
        }
        const clearAttempt = this.clearSignMaxTransactions === undefined
            ? nullifiers_1.CLEAR_SIGNING_ATTEMPT
            : { ...nullifiers_1.CLEAR_SIGNING_ATTEMPT, maxTransactions: this.clearSignMaxTransactions };
        if (this.clearSignMode === 'require') {
            return [clearAttempt];
        }
        return [clearAttempt, nullifiers_1.BLIND_SIGNING_ATTEMPT];
    }
    constructor(id, db, viewingKeyPair, spendingPublicKey, creationBlockNumbers, prover, railgunAccountIndex) {
        super(id, db, viewingKeyPair, spendingPublicKey, creationBlockNumbers, prover);
        this.storedSpendingPublicKey = spendingPublicKey;
        this.railgunAccountIndex = railgunAccountIndex;
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    async getEphemeralSignerAccountIndex(_encryptionKey) {
        return this.railgunAccountIndex;
    }
    /**
     * The device provider is keyed by the engine's own stored index (getCurrentEphemeralSigner
     * passes it as `ephemeralIndex`), so a locked increment is well defined. Without a device
     * provider there is nothing to ratchet. History scanning stays refused: the engine cannot
     * rebuild device addresses from an index.
     */
    // eslint-disable-next-line class-methods-use-this
    ratchetsEphemeralIndex(provider) {
        if (provider.getSigner === undefined) {
            throw new Error('Hardware wallets ratchet ephemeral keys on the device. Set an ephemeral signer ' +
                'provider with setEphemeralSignerProvider first.');
        }
        return true;
    }
    /**
     * A hardware wallet stores no mnemonic, so its RelayAdapt7702 ephemeral keys live on the
     * device and are reached only through a custom ephemeral signer provider.
     */
    /* eslint-disable @typescript-eslint/no-unused-vars, class-methods-use-this */
    async getEphemeralWallet(_encryptionKey, _chainId, _index, _mnemonicPassword) {
        throw new Error('Hardware wallets hold no mnemonic to derive ephemeral keys from. Set an ephemeral ' +
            'signer provider with setEphemeralSignerProvider before using RelayAdapt7702.');
    }
    /* eslint-enable @typescript-eslint/no-unused-vars, class-methods-use-this */
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    async getSpendingKeyPair(_encryptionKey) {
        return {
            privateKey: new Uint8Array(32),
            pubkey: this.storedSpendingPublicKey,
        };
    }
    /** Spending public key the device signature must verify against. */
    get clearSignSpendingPublicKey() {
        return this.storedSpendingPublicKey;
    }
    setConnector(connector) {
        this.connector = connector;
    }
    async requestBatchApproval(requests) {
        const result = await this.connector?.requestBatchApproval?.(requests);
        if (!(0, is_defined_1.isDefined)(result)) {
            return undefined;
        }
        if (typeof result === 'string') {
            return result;
        }
        if (typeof result === 'boolean') {
            if (!result) {
                throw new Error('Batch approval was rejected on the device.');
            }
            return undefined;
        }
        if (!result.approved) {
            throw new Error('Batch approval was rejected on the device.');
        }
        return result.subSession;
    }
    async sign(publicInputs, subSession) {
        if (!(0, is_defined_1.isDefined)(this.connector)) {
            throw new Error('External signer connector not initialized.');
        }
        const expectedHash = (0, exports.publicInputsHash)(publicInputs);
        const result = await this.connector.sign(expectedHash, publicInputs, subSession.length ? subSession : undefined);
        return (0, clear_sign_1.connectorSignatureToSignature)(result);
    }
    /**
     * Clear-sign one transact: the device reviews plaintext recipients/tokens/amounts,
     * chooses each output's randomness, and returns the signature alongside the output
     * ciphertexts it generated.
     *
     * Stateless by design — request in, everything out in one call. There is no "arm the
     * next sign" latch to mis-order across a batch, which would pair one transaction's
     * ciphertext with another's notes.
     *
     * Every guard here runs before the device is touched. The returned outputs are NOT yet
     * trusted: re-deriving and verifying them against the approved plaintext is the
     * caller's job, and it must happen before proof generation.
     */
    async clearSignTransact(txidVersion, publicInputs, request, subSession) {
        if (!(0, is_defined_1.isDefined)(this.connector)) {
            throw new Error('External signer connector not initialized.');
        }
        if (!this.clearSignEnabled) {
            throw new Error('Clear-signing is not enabled for this wallet.');
        }
        (0, clear_sign_1.assertClearSignTxidVersion)(txidVersion);
        (0, clear_sign_1.assertClearSignRequest)(request);
        // `publicInputs` here are PROVISIONAL: they carry the real merkleRoot and nullifiers,
        // but their boundParamsHash and commitmentsOut were built from host-side randomness
        // the device is about to replace. The device signs the request, not these — they are
        // passed because the connector requires them and can still cross-check the fields
        // that are device-independent. Never treat the derived hash as what was signed.
        const expectedHash = (0, exports.publicInputsHash)(publicInputs);
        const result = await this.connector.sign(expectedHash, publicInputs, subSession.length ? subSession : undefined, request);
        return (0, clear_sign_1.decodeClearSignConnectorResult)(request, result);
    }
    static generateHardwareID(shareableViewingKey) {
        return (0, hash_1.sha256)(shareableViewingKey);
    }
    static async getHardwareViewingKeyPair(viewingPrivateKey) {
        const vpk = bytes_1.ByteUtils.hexStringToBytes(viewingPrivateKey);
        return {
            privateKey: vpk,
            pubkey: await (0, keys_utils_1.getPublicViewingKey)(vpk),
        };
    }
    static async createHardwareWallet(id, db, shareableViewingKey, creationBlockNumbers, prover, railgunAccountIndex) {
        assertRailgunAccountIndex(railgunAccountIndex);
        const { viewingPrivateKey, spendingPublicKey } = abstract_wallet_1.AbstractWallet.getKeysFromShareableViewingKey(shareableViewingKey);
        const viewingKeyPair = await HardwareWallet.getHardwareViewingKeyPair(viewingPrivateKey);
        return new HardwareWallet(id, db, viewingKeyPair, spendingPublicKey, creationBlockNumbers, prover, railgunAccountIndex);
    }
    /**
     * @param railgunAccountIndex - device account the shareable viewing key was read from;
     *   RelayAdapt7702 ephemeral keys are derived under the same account. Required on first
     *   create; a re-create may omit it and keeps the stored account.
     */
    static async fromShareableViewingKey(db, encryptionKey, shareableViewingKey, creationBlockNumbers, prover, requestedRailgunAccountIndex) {
        const id = HardwareWallet.generateHardwareID(shareableViewingKey);
        // Re-creating a wallet must not move its ephemeral keys to another device account.
        const stored = await HardwareWallet.readStoredRailgunAccountIndex(db, id, encryptionKey);
        if (!stored.readable && requestedRailgunAccountIndex === undefined) {
            throw new Error('A hardware wallet is stored under this ID but cannot be read with this encryption ' +
                'key. Pass railgunAccountIndex explicitly to replace it.');
        }
        if (!stored.exists && requestedRailgunAccountIndex === undefined) {
            // Two device accounts defaulting to one index would share ephemeral addresses.
            throw new Error('railgunAccountIndex is required when creating a hardware wallet.');
        }
        const storedRailgunAccountIndex = stored.railgunAccountIndex;
        if (requestedRailgunAccountIndex !== undefined &&
            storedRailgunAccountIndex !== undefined &&
            requestedRailgunAccountIndex !== storedRailgunAccountIndex) {
            throw new Error(`Hardware wallet is already stored with railgunAccountIndex ${storedRailgunAccountIndex}.`);
        }
        const railgunAccountIndex = requestedRailgunAccountIndex ?? storedRailgunAccountIndex ?? 0;
        assertRailgunAccountIndex(railgunAccountIndex);
        const data = {
            shareableViewingKey,
            creationBlockNumbers,
            railgunAccountIndex,
        };
        await abstract_wallet_1.AbstractWallet.write(db, id, encryptionKey, data);
        return this.createHardwareWallet(id, db, shareableViewingKey, creationBlockNumbers, prover, railgunAccountIndex);
    }
    // `exists` is meaningful only when `readable` is true; an unreadable record counts as present.
    static async readStoredRailgunAccountIndex(db, id, encryptionKey) {
        try {
            const { railgunAccountIndex } = (await abstract_wallet_1.AbstractWallet.read(db, id, encryptionKey));
            return { readable: true, exists: true, railgunAccountIndex: railgunAccountIndex ?? undefined };
        }
        catch (err) {
            if (err.notFound === true) {
                return { readable: true, exists: false };
            }
            // Stored under another encryption key (or corrupt): the write that follows replaces it.
            return { readable: false, exists: true };
        }
    }
    static async loadExisting(db, encryptionKey, id, prover) {
        const { shareableViewingKey, creationBlockNumbers, railgunAccountIndex } = (await abstract_wallet_1.AbstractWallet.read(db, id, encryptionKey));
        if (!shareableViewingKey) {
            throw new Error('Incorrect wallet type: Hardware wallet requires stored shareableViewingKey.');
        }
        return this.createHardwareWallet(id, db, shareableViewingKey, creationBlockNumbers, prover, railgunAccountIndex ?? 0);
    }
}
exports.HardwareWallet = HardwareWallet;
//# sourceMappingURL=hardware-wallet.js.map