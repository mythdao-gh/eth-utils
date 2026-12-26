"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getHardwareWalletClearSignMaxTransactions = exports.setHardwareWalletClearSignMaxTransactions = exports.getHardwareWalletClearSignMode = exports.setHardwareWalletClearSignMode = exports.getHardwareWalletClearSignEnabled = exports.setHardwareWalletClearSignEnabled = exports.setHardwareWalletEphemeralSignerProvider = exports.setHardwareWalletConnector = exports.loadHardwareRailgunWallet = exports.createHardwareRailgunWallet = exports.hardwareWalletForID = void 0;
const engine_1 = require("@railgun-community/engine");
const ethers_1 = require("ethers");
const wallets_1 = require("./wallets");
const engine_2 = require("../core/engine");
const error_1 = require("../../../utils/error");
const infoForWallet = (wallet) => ({
    id: wallet.id,
    railgunAddress: wallet.getAddress(),
});
/**
 * Typed accessor. Throws rather than returning a wrong-typed wallet, so callers cannot
 * silently operate on a software wallet believing a device is in the loop.
 */
const hardwareWalletForID = (id) => {
    const wallet = (0, wallets_1.walletForID)(id);
    if (!(wallet instanceof engine_1.HardwareWallet)) {
        throw new Error('Can only load hardware wallets.');
    }
    return wallet;
};
exports.hardwareWalletForID = hardwareWalletForID;
/**
 * Create a hardware wallet from the device's shareable viewing key.
 *
 * The viewing key is exported from the device once; the spending key never is. Obtain the
 * shareable viewing key through the device library before calling this.
 *
 * `railgunAccountIndex` is the device account the viewing key came from. It is required
 * the first time a wallet is created; re-creating a stored wallet may omit it.
 */
const createHardwareRailgunWallet = async (encryptionKey, shareableViewingKey, creationBlockNumbers, connector, railgunAccountIndex) => {
    try {
        const wallet = await (0, engine_2.getEngine)().createHardwareWalletFromShareableViewingKey(encryptionKey, shareableViewingKey, creationBlockNumbers, connector, railgunAccountIndex);
        return infoForWallet(wallet);
    }
    catch (err) {
        throw (0, error_1.reportAndSanitizeError)(exports.createHardwareRailgunWallet.name, err);
    }
};
exports.createHardwareRailgunWallet = createHardwareRailgunWallet;
/**
 * Load a previously-created hardware wallet and attach a connector.
 *
 * A connector is required on every load: it represents a live device session, and
 * sessions do not survive disconnects. Reloading with a fresh connector is the supported
 * way to reconnect.
 */
const loadHardwareRailgunWallet = async (encryptionKey, railgunWalletID, connector) => {
    try {
        const wallet = await (0, engine_2.getEngine)().loadExistingHardwareWallet(encryptionKey, railgunWalletID, connector);
        return infoForWallet(wallet);
    }
    catch (err) {
        throw (0, error_1.reportAndSanitizeError)(exports.loadHardwareRailgunWallet.name, err);
    }
};
exports.loadHardwareRailgunWallet = loadHardwareRailgunWallet;
/** Swap the connector on a loaded wallet — e.g. after the device reconnects. */
const setHardwareWalletConnector = (railgunWalletID, connector) => {
    (0, exports.hardwareWalletForID)(railgunWalletID).setConnector(connector);
};
exports.setHardwareWalletConnector = setHardwareWalletConnector;
const toHardwareAuthorizationRequest = (request) => {
    if (typeof request.address !== 'string') {
        throw new Error('EIP-7702 authorization address must be a resolved address.');
    }
    return {
        address: request.address,
        ...(request.chainId != null && { chainId: BigInt(request.chainId) }),
        ...(request.nonce != null && { nonce: BigInt(request.nonce) }),
    };
};
const toAuthorizationRequest = (request) => ({
    address: request.address,
    ...(request.chainId != null && { chainId: BigInt(request.chainId) }),
    ...(request.nonce != null && { nonce: BigInt(request.nonce) }),
});
/**
 * Route this wallet's RelayAdapt7702 ephemeral signing (the EIP-7702 authorization and the
 * execute signature) through the device.
 *
 * A hardware wallet holds no mnemonic, so its 7702 flows fail until a provider is attached.
 * The provider is not stored: attach it again after every create or load. The engine
 * checks that both signatures recover to the address the device reports.
 */
const setHardwareWalletEphemeralSignerProvider = (railgunWalletID, provider) => {
    const wallet = (0, exports.hardwareWalletForID)(railgunWalletID);
    wallet.setEphemeralSignerProvider({
        getPathSuffix: (index) => provider.getPathSuffix(index),
        getDBPathSuffix: () => provider.getDBPathSuffix(),
        getSigner: async (request) => {
            const signer = await provider.getSigner(request);
            return {
                address: signer.address,
                populateAuthorization: async (authorizationRequest) => toAuthorizationRequest(await signer.populateAuthorization(toHardwareAuthorizationRequest(authorizationRequest))),
                authorize: async (authorizationRequest) => {
                    const authorization = await signer.authorize(toHardwareAuthorizationRequest(authorizationRequest));
                    const { yParity, r, s } = authorization.signature;
                    if (yParity !== 0 && yParity !== 1) {
                        throw new Error('Device returned an invalid EIP-7702 authorization yParity.');
                    }
                    // Signature.from rejects malformed device output before it reaches a transaction.
                    return {
                        address: authorization.address,
                        chainId: authorization.chainId,
                        nonce: authorization.nonce,
                        signature: ethers_1.Signature.from({ yParity, r, s }),
                    };
                },
                signTypedData: (domain, types, value) => signer.signTypedData(domain, types, value),
            };
        },
    });
};
exports.setHardwareWalletEphemeralSignerProvider = setHardwareWalletEphemeralSignerProvider;
/**
 * Opt this wallet into clear-signing.
 *
 * **The caller must confirm the device supports it first** — check the app profile's
 * `capabilities.railgunClearSign` (RAILGUN firmware 1.6.1+). Neither this SDK nor the
 * engine can detect it: the connector exposes no capability surface. If the assertion is
 * wrong the device simply returns no clear-sign data and the transaction fails loudly
 * rather than silently falling back to host-side encryption.
 *
 * Consequences to surface in your UI before enabling:
 *
 *  - **Transaction shape is capped** at 1-3 inputs, 1-3 outputs, inputs + outputs <= 5,
 *    because the device builds and hashes the transact itself. A wallet holding many small
 *    UTXOs will produce several transactions where blind-signing produced one — and each
 *    is a separate on-device approval. Spending-solution generation already respects this
 *    once the flag is set.
 *  - **Memos are unsupported.** A transact output carrying `memoText` is rejected rather
 *    than silently stripped.
 *  - **V2 only.** V3 transacts are rejected.
 */
const setHardwareWalletClearSignEnabled = (railgunWalletID, enabled) => {
    (0, exports.hardwareWalletForID)(railgunWalletID).clearSignEnabled = enabled;
};
exports.setHardwareWalletClearSignEnabled = setHardwareWalletClearSignEnabled;
const getHardwareWalletClearSignEnabled = (railgunWalletID) => (0, exports.hardwareWalletForID)(railgunWalletID).clearSignEnabled;
exports.getHardwareWalletClearSignEnabled = getHardwareWalletClearSignEnabled;
/**
 * Choose how this wallet resolves clear-vs-blind signing, per batch.
 *
 *  - `'prefer'` (default) — clear-sign when the batch qualifies and fits, otherwise blind.
 *    A send never fails merely because a shape is out of clear-sign range.
 *  - `'require'` — clear-sign or fail, for flows where an unreviewed signature is not an
 *    acceptable outcome.
 *  - `'never'` — blind-sign, on a device that could clear-sign.
 *
 * Only consulted when {@link setHardwareWalletClearSignEnabled} is on. `'prefer'`
 * downgrades silently by design; use `'require'` when the caller must know.
 */
const setHardwareWalletClearSignMode = (railgunWalletID, mode) => {
    (0, exports.hardwareWalletForID)(railgunWalletID).clearSignMode = mode;
};
exports.setHardwareWalletClearSignMode = setHardwareWalletClearSignMode;
const getHardwareWalletClearSignMode = (railgunWalletID) => (0, exports.hardwareWalletForID)(railgunWalletID).clearSignMode;
exports.getHardwareWalletClearSignMode = getHardwareWalletClearSignMode;
/**
 * Cap how many transactions a batch may split into and still be clear-signed.
 *
 * This is the knob that makes `'prefer'` useful in practice. The clear-sign envelope
 * rarely makes a request impossible — it makes it *bigger*, splitting one transaction into
 * several, each with its own on-device approval. Without a cap, a wallet holding many small
 * UTXOs would walk the user through an unbounded number of reviews rather than falling back
 * to a single blind signature.
 *
 * Undefined (the default) means no cap, preserving the behaviour of every other signer.
 * Under `'require'` a batch that exceeds the cap fails instead of falling back.
 */
const setHardwareWalletClearSignMaxTransactions = (railgunWalletID, maxTransactions) => {
    (0, exports.hardwareWalletForID)(railgunWalletID).clearSignMaxTransactions = maxTransactions;
};
exports.setHardwareWalletClearSignMaxTransactions = setHardwareWalletClearSignMaxTransactions;
const getHardwareWalletClearSignMaxTransactions = (railgunWalletID) => (0, exports.hardwareWalletForID)(railgunWalletID).clearSignMaxTransactions;
exports.getHardwareWalletClearSignMaxTransactions = getHardwareWalletClearSignMaxTransactions;
//# sourceMappingURL=hardware-wallets.js.map