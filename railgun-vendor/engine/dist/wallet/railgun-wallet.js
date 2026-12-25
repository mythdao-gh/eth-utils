"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RailgunWallet = void 0;
const poseidon_1 = require("../utils/poseidon");
const key_derivation_1 = require("../key-derivation");
const bytes_1 = require("../utils/bytes");
const hash_1 = require("../utils/hash");
const abstract_wallet_1 = require("./abstract-wallet");
const bip39_1 = require("../key-derivation/bip39");
const keys_utils_1 = require("../utils/keys-utils");
const relay_adapt_7702_helper_1 = require("../contracts/relay-adapt/relay-adapt-7702-helper");
const relay_adapt_7702_signature_1 = require("../transaction/relay-adapt-7702-signature");
const relay_adapt_7702_validator_1 = require("../validation/relay-adapt-7702-validator");
const EPHEMERAL_KEY_INDEX_PROVIDER_NAMESPACE = 'provider';
const getEphemeralKeyIndexBaseDBPath = (id, chainId) => {
    return [id, 'ephemeral_index', chainId.toString(10)];
};
const normalizeEphemeralKeyIndexDBPathSuffix = (dbPathSuffix) => {
    if (dbPathSuffix.some((segment) => segment.length === 0 || segment === '.' || segment === '..')) {
        throw new Error('Invalid ephemeral key index DB path suffix.');
    }
    return dbPathSuffix;
};
const getEphemeralKeyIndexDBPath = (id, chainId, dbPathSuffix) => {
    const normalizedDBPathSuffix = normalizeEphemeralKeyIndexDBPathSuffix(dbPathSuffix);
    if (normalizedDBPathSuffix.length === 0) {
        return getEphemeralKeyIndexBaseDBPath(id, chainId);
    }
    return [
        ...getEphemeralKeyIndexBaseDBPath(id, chainId),
        EPHEMERAL_KEY_INDEX_PROVIDER_NAMESPACE,
        ...normalizedDBPathSuffix,
    ];
};
const getEphemeralSignerPathSuffix = (provider, index) => {
    const pathSuffix = provider.getPathSuffix(index);
    if (typeof pathSuffix !== 'string') {
        throw new Error('Invalid ephemeral wallet derivation path suffix.');
    }
    return pathSuffix;
};
const getEphemeralSignerDBPathSuffix = (provider) => {
    const dbPathSuffix = provider.getDBPathSuffix();
    if (!Array.isArray(dbPathSuffix) || dbPathSuffix.some((segment) => typeof segment !== 'string')) {
        throw new Error('Invalid ephemeral key index DB path suffix.');
    }
    return dbPathSuffix;
};
const defaultEphemeralSignerProvider = {
    getPathSuffix: key_derivation_1.getEphemeralWalletPathSuffix,
    getDBPathSuffix: () => [],
};
class RailgunWallet extends abstract_wallet_1.AbstractWallet {
    ephemeralWalletOverride;
    ephemeralSignerProvider = defaultEphemeralSignerProvider;
    ephemeralProviderIsCustom = false;
    ephemeralIndexLocks = new Map();
    /**
     * Load encrypted spending key Node from database
     * Spending key should be kept private and only accessed on demand
     * @returns {Promise<SpendingKeyPair>}
     */
    async getSpendingKeyPair(encryptionKey, mnemonicPassword) {
        const node = await this.loadSpendingKey(encryptionKey, mnemonicPassword);
        return node.getSpendingKeyPair();
    }
    async sign(publicInputs, encryptionKey, mnemonicPassword) {
        const spendingKeyPair = await this.getSpendingKeyPair(encryptionKey, mnemonicPassword);
        const msg = (0, poseidon_1.poseidon)([publicInputs.merkleRoot, publicInputs.boundParamsHash, ...publicInputs.nullifiers, ...publicInputs.commitmentsOut]);
        return (0, keys_utils_1.signEDDSA)(spendingKeyPair.privateKey, msg);
    }
    /**
     * Get ephemeral wallet for RelayAdapt7702
     * @param {string} encryptionKey - encryption key to use with database
     * @param {bigint} chainId - Chain ID for the ephemeral key
     * @param {number} index - index of derivation path
     * @param {string} mnemonicPassword - BIP-39 mnemonic password, if the wallet uses one
     * @returns {Promise<HDNodeWallet>}
     */
    async getEphemeralWallet(encryptionKey, chainId, index, mnemonicPassword) {
        const { mnemonic, index: railgunIndex } = (await abstract_wallet_1.AbstractWallet.read(this.db, this.id, encryptionKey));
        // The mnemonic password is never persisted; a wrong/missing one would silently derive a
        // different, unrelated ephemeral key. Fail loudly, as the spending-key path does.
        RailgunWallet.assertMnemonicPasswordMatchesID(this.id, mnemonic, railgunIndex, mnemonicPassword);
        const basePath = (0, key_derivation_1.getEphemeralWalletBasePath)(railgunIndex, chainId);
        const pathSuffix = getEphemeralSignerPathSuffix(this.ephemeralSignerProvider, index);
        return (0, key_derivation_1.deriveEphemeralWalletFromPathSuffix)(mnemonic, basePath, pathSuffix, mnemonicPassword);
    }
    /**
     * Get current ephemeral key index
     * @returns {Promise<number>}
     */
    async getEphemeralKeyIndex(chainId) {
        const dbPath = getEphemeralKeyIndexDBPath(this.id, chainId, getEphemeralSignerDBPathSuffix(this.ephemeralSignerProvider));
        try {
            const index = await this.db.get(dbPath, 'utf8');
            const parsed = parseInt(index, 10);
            return Number.isInteger(parsed) && parsed >= 0 ? parsed : 0;
        }
        catch (err) {
            return 0;
        }
    }
    /**
     * Set ephemeral key index
     * @param {bigint} chainId - Chain ID for the ephemeral key
     * @param {number} index - new index
     * @returns {Promise<void>}
     */
    async setEphemeralKeyIndex(chainId, index) {
        const dbPath = getEphemeralKeyIndexDBPath(this.id, chainId, getEphemeralSignerDBPathSuffix(this.ephemeralSignerProvider));
        await this.db.put(dbPath, index.toString(), 'utf8');
    }
    /**
     * Get current ephemeral address
     * @param {string} encryptionKey - encryption key to use with database
     * @param {bigint} chainId - Chain ID for the ephemeral key
     * @returns {Promise<string>}
     */
    async getCurrentEphemeralAddress(encryptionKey, chainId, mnemonicPassword) {
        const signer = await this.getCurrentEphemeralSigner(encryptionKey, chainId, mnemonicPassword);
        return signer.address;
    }
    async getCurrentEphemeralSigner(encryptionKey, chainId, mnemonicPassword) {
        // The EIP-7702 authorization authority MUST equal the tx `to` and the account whose nonce
        // is read. getCurrentEphemeralWallet (which drives `to` and the nonce) returns the override
        // first, so the signer that produces the authorization must honor the same override first —
        // otherwise a pinned ephemeral signs the authorization with a different (HD-derived) account,
        // authority != `to`, and a sponsored execute no-ops on-chain. Override wins over a custom
        // signer provider, matching getCurrentEphemeralWallet's precedence.
        if (this.ephemeralWalletOverride) {
            return this.ephemeralWalletOverride;
        }
        const ephemeralIndex = await this.getEphemeralKeyIndex(chainId);
        if (this.ephemeralSignerProvider.getSigner) {
            // Custom signer providers (e.g. hardware wallets) control their own keys and do not
            // derive from the mnemonic, so the mnemonic password does not apply to this branch.
            const railgunAccountIndex = await this.getEphemeralSignerAccountIndex(encryptionKey);
            return this.ephemeralSignerProvider.getSigner({
                railgunWalletID: this.id,
                railgunAccountIndex,
                chainId,
                ephemeralIndex,
            });
        }
        return this.getEphemeralWallet(encryptionKey, chainId, ephemeralIndex, mnemonicPassword);
    }
    /**
     * RAILGUN account index handed to a custom ephemeral signer provider.
     * @param {string} encryptionKey - encryption key to use with database
     * @returns {Promise<number>}
     */
    async getEphemeralSignerAccountIndex(encryptionKey) {
        const { index } = (await abstract_wallet_1.AbstractWallet.read(this.db, this.id, encryptionKey));
        return index;
    }
    /**
     * Get current ephemeral wallet
     * @param {string} encryptionKey - encryption key to use with database
     * @returns {Promise<HDNodeWallet>}
     */
    async getCurrentEphemeralWallet(encryptionKey, chainId, mnemonicPassword) {
        if (this.ephemeralWalletOverride) {
            return this.ephemeralWalletOverride;
        }
        const index = await this.getEphemeralKeyIndex(chainId);
        return this.getEphemeralWallet(encryptionKey, chainId, index, mnemonicPassword);
    }
    setEphemeralSignerProvider(provider) {
        this.ephemeralSignerProvider = provider;
        this.ephemeralProviderIsCustom = true;
    }
    setEphemeralWalletDerivationStrategy(strategy) {
        // Replace with a fresh object — never mutate the provider in place, which (when the
        // field still aliases the shared default singleton) would leak this strategy into
        // every other wallet, silently changing their derivation while their own
        // ephemeralProviderIsCustom flag stays false.
        this.ephemeralSignerProvider = { ...this.ephemeralSignerProvider, getPathSuffix: strategy };
        this.ephemeralProviderIsCustom = true;
    }
    /**
     * Whether ephemeral derivation uses the engine's default canonical layout
     * (m/.../<index>'). A custom signer provider controls its own derivation, so the
     * engine cannot reconstruct its addresses from an integer index — index ratcheting
     * and history scanning are therefore unsupported for custom providers, which must
     * manage their own index via setEphemeralKeyIndex (namespaced by getDBPathSuffix).
     */
    isCanonicalEphemeralProvider() {
        return !this.ephemeralProviderIsCustom;
    }
    /**
     * Set current ephemeral wallet. This is not typically needed as the wallet can be derived on demand, but can be used to set a specific wallet if desired.
     */
    async setCurrentEphemeralWallet(wallet) {
        this.ephemeralWalletOverride = wallet;
    }
    /**
     * Sign EIP-7702 Authorization and Execution Payload
     * @param {string} encryptionKey - encryption key to use with database
     * @param {string} contractAddress - RelayAdapt7702 contract address
     * @param {bigint} chainId - Chain ID
     * @param {(TransactionStructV2 | TransactionStructV3)[]} transactions - Railgun transactions
    * @param {RelayAdapt7702.ActionDataStruct} actionData - Action Data
     * @returns {Promise<{ authorization: Authorization; signature: string }>}
     */
    async sign7702Request(encryptionKey, contractAddress, chainId, transactions, actionData, nonce = 0, executionDetails = {
        executionType: relay_adapt_7702_signature_1.DEFAULT_RELAY_ADAPT_7702_EXECUTION_TYPE,
        executeNonce: 0n,
    }, mnemonicPassword = undefined, expectedEphemeralAddress = undefined) {
        const ephemeralSigner = await this.getCurrentEphemeralSigner(encryptionKey, chainId, mnemonicPassword);
        // The caller read `to` and the nonces from this address; a ratchet in between would
        // otherwise sign for a different account.
        if (expectedEphemeralAddress !== undefined &&
            ephemeralSigner.address.toLowerCase() !== expectedEphemeralAddress.toLowerCase()) {
            throw new Error('Ephemeral signer mismatch: the ephemeral address changed before signing.');
        }
        const authorization = await relay_adapt_7702_helper_1.RelayAdapt7702Helper.signEIP7702Authorization(ephemeralSigner, contractAddress, chainId, nonce);
        const signature = await relay_adapt_7702_helper_1.RelayAdapt7702Helper.signExecutionAuthorization(ephemeralSigner, transactions, actionData, chainId, executionDetails);
        // A signer provider (e.g. a hardware device) reports its address and signs separately;
        // both signatures must recover to that address and bind the requested nonce, or the
        // authority would differ from the `to` and nonce source the caller derived from it.
        if (authorization.nonce !== BigInt(nonce)) {
            throw new Error('Authorization nonce mismatch');
        }
        relay_adapt_7702_validator_1.RelayAdapt7702Validator.validateAuthorization(authorization, contractAddress, chainId, ephemeralSigner.address);
        relay_adapt_7702_validator_1.RelayAdapt7702Validator.validateExecution(transactions, actionData, signature, chainId, ephemeralSigner.address, executionDetails);
        return { authorization, signature };
    }
    /**
     * Serialize a read-modify-write of the ephemeral key index per chain so
     * concurrent callers can never observe the same index and derive the same
     * ephemeral signer (which would reuse the EIP-7702 key / execute nonce).
     */
    async runExclusiveEphemeralIndex(chainId, fn) {
        const previous = this.ephemeralIndexLocks.get(chainId) ?? Promise.resolve();
        const run = previous.then(fn, fn);
        this.ephemeralIndexLocks.set(chainId, run.then(() => undefined, () => undefined));
        return run;
    }
    /**
     * Whether the engine may ratchet the ephemeral key index. By default only for the
     * default provider: a custom provider manages its own index.
     * @returns {boolean}
     */
    // eslint-disable-next-line class-methods-use-this
    ratchetsEphemeralIndex(_provider, providerIsCustom) {
        return !providerIsCustom;
    }
    /**
     * Atomically increment and persist the ephemeral key index for a chain,
     * returning the new index.
     * @returns {Promise<number>}
     */
    async incrementEphemeralKeyIndex(chainId) {
        if (!this.ratchetsEphemeralIndex(this.ephemeralSignerProvider, this.ephemeralProviderIsCustom)) {
            throw new Error('Ephemeral key index ratcheting is only supported for the default ephemeral provider. ' +
                'A custom ephemeral signer provider must manage its own index via setEphemeralKeyIndex.');
        }
        return this.runExclusiveEphemeralIndex(chainId, async () => {
            const index = await this.getEphemeralKeyIndex(chainId);
            const nextIndex = index + 1;
            await this.setEphemeralKeyIndex(chainId, nextIndex);
            return nextIndex;
        });
    }
    /**
     * Atomically raise the ephemeral key index to candidateIndex when it exceeds the
     * current stored index, returning the resulting index. Serialized with
     * incrementEphemeralKeyIndex so a concurrent ratchet cannot be clobbered (used by the
     * history-recovery scan).
     * @returns {Promise<number>}
     */
    async setEphemeralKeyIndexIfGreater(chainId, candidateIndex) {
        return this.runExclusiveEphemeralIndex(chainId, async () => {
            const current = await this.getEphemeralKeyIndex(chainId);
            if (candidateIndex > current) {
                await this.setEphemeralKeyIndex(chainId, candidateIndex);
                return candidateIndex;
            }
            return current;
        });
    }
    /**
     * Ratchet ephemeral key index
     * @returns {Promise<void>}
     */
    async ratchetEphemeralAddress(chainId) {
        await this.incrementEphemeralKeyIndex(chainId);
    }
    /**
     * Load encrypted node from database with encryption key
     * @param {BytesData} encryptionKey
     * @returns {Node} BabyJubJub node
     */
    async loadSpendingKey(encryptionKey, mnemonicPassword) {
        const { mnemonic, index } = (await RailgunWallet.read(this.db, this.id, encryptionKey));
        RailgunWallet.assertMnemonicPasswordMatchesID(this.id, mnemonic, index, mnemonicPassword);
        return (0, key_derivation_1.deriveNodes)(mnemonic, index, mnemonicPassword).spending;
    }
    /**
     * Helper to get the ethereum/whatever address is associated with this wallet.
     * The BIP39 mnemonic password (if any) must be supplied; it is never stored.
     */
    async getChainAddress(encryptionKey, mnemonicPassword) {
        const { mnemonic, index } = (await abstract_wallet_1.AbstractWallet.read(this.db, this.id, encryptionKey));
        RailgunWallet.assertMnemonicPasswordMatchesID(this.id, mnemonic, index, mnemonicPassword);
        return bip39_1.Mnemonic.to0xAddress(mnemonic, index, mnemonicPassword);
    }
    /**
     * Calculate Wallet ID from mnemonic and derivation path index
     * @returns {string} hash of mnemonic and index
     */
    static generateID(mnemonic, index, mnemonicPassword = '') {
        return (0, hash_1.sha256)(bytes_1.ByteUtils.combine([bip39_1.Mnemonic.toSeed(mnemonic, mnemonicPassword), index.toString(16)]));
    }
    /**
     * The BIP39 mnemonic password is never persisted; it must be supplied by the caller
     * on load and on every spend. Verify the supplied password reproduces this wallet's
     * ID — a mismatch means the wrong (or a missing) password was supplied, which would
     * otherwise silently derive a different, unrelated key. Fail loudly instead.
     */
    static assertMnemonicPasswordMatchesID(id, mnemonic, index, mnemonicPassword = '') {
        if (RailgunWallet.generateID(mnemonic, index, mnemonicPassword) !== id) {
            throw new Error('Incorrect mnemonic password for wallet.');
        }
    }
    static async createWallet(id, db, mnemonic, mnemonicPassword, index, creationBlockNumbers, prover) {
        const nodes = (0, key_derivation_1.deriveNodes)(mnemonic, index, mnemonicPassword);
        const viewingKeyPair = await nodes.viewing.getViewingKeyPair();
        const spendingPublicKey = nodes.spending.getSpendingKeyPair().pubkey;
        return new RailgunWallet(id, db, viewingKeyPair, spendingPublicKey, creationBlockNumbers, prover);
    }
    /**
     * Create a wallet from mnemonic
     * @param {Database} db - database
     * @param {BytesData} encryptionKey - encryption key to use with database
     * @param {string} mnemonic - mnemonic to load wallet from
     * @param {number} index - index of derivation path to derive if not 0
     * @returns {RailgunWallet} Wallet
     */
    static async fromMnemonic(db, encryptionKey, mnemonic, index, creationBlockNumbers, prover) {
        return this.fromMnemonicWithPassword(db, encryptionKey, mnemonic, '', // mnemonicPassword
        index, creationBlockNumbers, prover);
    }
    /**
     * Create a wallet from mnemonic and BIP39 mnemonic password.
     */
    static async fromMnemonicWithPassword(db, encryptionKey, mnemonic, mnemonicPassword, index, creationBlockNumbers, prover) {
        const id = RailgunWallet.generateID(mnemonic, index, mnemonicPassword);
        // Write encrypted mnemonic to DB. The BIP39 mnemonic password is intentionally NOT
        // persisted: storing it next to the mnemonic would defeat its purpose as a second
        // factor. The caller owns the password and must supply it on load and on spend.
        await abstract_wallet_1.AbstractWallet.write(db, id, encryptionKey, { mnemonic, index, creationBlockNumbers });
        return this.createWallet(id, db, mnemonic, mnemonicPassword, index, creationBlockNumbers, prover);
    }
    /**
     * Loads wallet data from database and creates wallet object
     * @param {Database} db - database
     * @param {BytesData} encryptionKey - encryption key to use with database
     * @param {string} id - wallet id
     * @returns {RailgunWallet} Wallet
     */
    static async loadExisting(db, encryptionKey, id, prover, mnemonicPassword) {
        // Get encrypted mnemonic and index from DB
        const { mnemonic, index, creationBlockNumbers } = (await abstract_wallet_1.AbstractWallet.read(db, id, encryptionKey));
        if (!mnemonic) {
            throw new Error('Incorrect wallet type.');
        }
        // The mnemonic password is not stored — the supplied one must reproduce this wallet's
        // ID. Verifying here turns a wrong/missing password into a clear error instead of
        // silently loading a different, unrelated wallet's keys.
        RailgunWallet.assertMnemonicPasswordMatchesID(id, mnemonic, index, mnemonicPassword);
        return this.createWallet(id, db, mnemonic, mnemonicPassword ?? '', index, creationBlockNumbers, prover);
    }
}
exports.RailgunWallet = RailgunWallet;
//# sourceMappingURL=railgun-wallet.js.map