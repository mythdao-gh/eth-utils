import { HardwareWallet, type ClearSignMode, type EphemeralSignerRequest, type ExternalSignerConnector } from '@railgun-community/engine';
import { type TypedDataDomain, type TypedDataField } from 'ethers';
import { RailgunWalletInfo } from '@railgun-community/shared-models';
/**
 * Hardware-wallet surface.
 *
 * A hardware RAILGUN wallet is a view-only wallet plus an external signer: the host holds
 * the viewing key and can therefore scan, decrypt and build transactions, while the
 * spending key never leaves the device. Everything below is the engine's existing
 * hardware-wallet support surfaced through the same shapes the rest of this service uses.
 *
 * Two signing modes exist, and the difference is user-visible:
 *
 *  - **blind** (default) — the host builds the transaction, hashes it, and the device
 *    signs 32 opaque bytes. The user approves a hash they cannot interpret.
 *  - **clear-sign** — the device is shown the plaintext recipients, tokens and amounts,
 *    picks each output's randomness, and encrypts the output notes itself. The host then
 *    rebuilds the transaction from what the device produced and verifies every byte of it
 *    before generating a proof.
 *
 * Clear-signing is opt-in per wallet via {@link setHardwareWalletClearSignEnabled}, and
 * carries real constraints — see that function.
 *
 * The two modes are not an either/or choice for the app. A device that can clear-sign can
 * always also blind-sign, and clear-signing only applies to a limited set of transaction
 * shapes, so enabling it selects a *preference*, resolved per batch. See
 * {@link setHardwareWalletClearSignMode}.
 */
/**
 * The connector is supplied by the device library (e.g. `createEngineLedgerConnector`
 * from `@railgun-community/ledger-client`). It is injected, never imported: the engine
 * and this SDK stay device-agnostic, and a second vendor requires no changes here.
 */
export type RailgunHardwareConnector = ExternalSignerConnector;
/**
 * Typed accessor. Throws rather than returning a wrong-typed wallet, so callers cannot
 * silently operate on a software wallet believing a device is in the loop.
 */
export declare const hardwareWalletForID: (id: string) => HardwareWallet;
/**
 * Create a hardware wallet from the device's shareable viewing key.
 *
 * The viewing key is exported from the device once; the spending key never is. Obtain the
 * shareable viewing key through the device library before calling this.
 *
 * `railgunAccountIndex` is the device account the viewing key came from. It is required
 * the first time a wallet is created; re-creating a stored wallet may omit it.
 */
export declare const createHardwareRailgunWallet: (encryptionKey: string, shareableViewingKey: string, creationBlockNumbers: Optional<number[][]>, connector: RailgunHardwareConnector, railgunAccountIndex?: number) => Promise<RailgunWalletInfo>;
/**
 * Load a previously-created hardware wallet and attach a connector.
 *
 * A connector is required on every load: it represents a live device session, and
 * sessions do not survive disconnects. Reloading with a fresh connector is the supported
 * way to reconnect.
 */
export declare const loadHardwareRailgunWallet: (encryptionKey: string, railgunWalletID: string, connector: RailgunHardwareConnector) => Promise<RailgunWalletInfo>;
/** Swap the connector on a loaded wallet — e.g. after the device reconnects. */
export declare const setHardwareWalletConnector: (railgunWalletID: string, connector: RailgunHardwareConnector) => void;
/** An EIP-7702 authorization request as the device sees it. */
export type RailgunHardwareAuthorizationRequest = {
    readonly address: string;
    readonly chainId?: number | bigint | string;
    readonly nonce?: number | bigint | string;
};
/** A device signature as `{ yParity, r, s }` parts. */
export type RailgunHardwareSignatureParts = {
    readonly yParity: number;
    readonly r: string;
    readonly s: string;
};
/**
 * The device's RelayAdapt7702 signer as the device library hands it over (e.g.
 * `createRailgun7702SignerProvider` from `@railgun-community/ledger-client`). Typed
 * structurally so a device library need not share this SDK's ethers types; its
 * authorization signature may be plain `{ yParity, r, s }` parts.
 */
export type RailgunHardwareEphemeralSigner = {
    readonly address: string;
    populateAuthorization(request: RailgunHardwareAuthorizationRequest): Promise<RailgunHardwareAuthorizationRequest>;
    authorize(request: RailgunHardwareAuthorizationRequest): Promise<{
        readonly address: string;
        readonly chainId: bigint;
        readonly nonce: bigint;
        readonly signature: RailgunHardwareSignatureParts;
    }>;
    signTypedData(domain: TypedDataDomain, types: Record<string, readonly TypedDataField[]>, value: Record<string, unknown>): Promise<string>;
};
export type RailgunHardwareEphemeralSignerProvider = {
    getPathSuffix: (index: number) => string;
    getDBPathSuffix: () => string[];
    getSigner: (request: EphemeralSignerRequest) => Promise<RailgunHardwareEphemeralSigner>;
};
/**
 * Route this wallet's RelayAdapt7702 ephemeral signing (the EIP-7702 authorization and the
 * execute signature) through the device.
 *
 * A hardware wallet holds no mnemonic, so its 7702 flows fail until a provider is attached.
 * The provider is not stored: attach it again after every create or load. The engine
 * checks that both signatures recover to the address the device reports.
 */
export declare const setHardwareWalletEphemeralSignerProvider: (railgunWalletID: string, provider: RailgunHardwareEphemeralSignerProvider) => void;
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
export declare const setHardwareWalletClearSignEnabled: (railgunWalletID: string, enabled: boolean) => void;
export declare const getHardwareWalletClearSignEnabled: (railgunWalletID: string) => boolean;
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
export declare const setHardwareWalletClearSignMode: (railgunWalletID: string, mode: ClearSignMode) => void;
export declare const getHardwareWalletClearSignMode: (railgunWalletID: string) => ClearSignMode;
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
export declare const setHardwareWalletClearSignMaxTransactions: (railgunWalletID: string, maxTransactions: Optional<number>) => void;
export declare const getHardwareWalletClearSignMaxTransactions: (railgunWalletID: string) => Optional<number>;
