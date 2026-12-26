import { RailgunPopulateTransactionResponse, RailgunTransactionGasEstimateResponse, RailgunERC20Amount, NetworkName, FeeTokenDetails, RailgunERC20AmountRecipient, RailgunNFTAmountRecipient, TransactionGasDetails, TXIDVersion } from '@railgun-community/shared-models';
import { getUnshieldToOriginOwnershipTypedData, UnshieldToOriginOwnershipError, UnshieldToOriginOwnershipProof } from './tx-unshield-to-origin-ownership';
export { getUnshieldToOriginOwnershipTypedData, UnshieldToOriginOwnershipError, type UnshieldToOriginOwnershipProof, };
export declare const populateProvedUnshield: (txidVersion: TXIDVersion, networkName: NetworkName, railgunWalletID: string, erc20AmountRecipients: RailgunERC20AmountRecipient[], nftAmountRecipients: RailgunNFTAmountRecipient[], broadcasterFeeERC20AmountRecipient: Optional<RailgunERC20AmountRecipient>, sendWithPublicWallet: boolean, overallBatchMinGasPrice: Optional<bigint>, gasDetails: TransactionGasDetails) => Promise<RailgunPopulateTransactionResponse>;
export declare const populateProvedUnshieldBaseToken: (txidVersion: TXIDVersion, networkName: NetworkName, publicWalletAddress: string, railgunWalletID: string, wrappedERC20Amount: RailgunERC20Amount, broadcasterFeeERC20AmountRecipient: Optional<RailgunERC20AmountRecipient>, sendWithPublicWallet: boolean, overallBatchMinGasPrice: Optional<bigint>, gasDetails: TransactionGasDetails) => Promise<RailgunPopulateTransactionResponse>;
export declare const gasEstimateForUnprovenUnshield: (txidVersion: TXIDVersion, networkName: NetworkName, railgunWalletID: string, encryptionKey: string, erc20AmountRecipients: RailgunERC20AmountRecipient[], nftAmountRecipients: RailgunNFTAmountRecipient[], originalGasDetails: TransactionGasDetails, feeTokenDetails: Optional<FeeTokenDetails>, sendWithPublicWallet: boolean, mnemonicPassword?: string) => Promise<RailgunTransactionGasEstimateResponse>;
export declare const gasEstimateForUnprovenUnshieldBaseToken: (txidVersion: TXIDVersion, networkName: NetworkName, publicWalletAddress: string, railgunWalletID: string, encryptionKey: string, wrappedERC20Amount: RailgunERC20Amount, originalGasDetails: TransactionGasDetails, feeTokenDetails: Optional<FeeTokenDetails>, sendWithPublicWallet: boolean, mnemonicPassword?: string) => Promise<RailgunTransactionGasEstimateResponse>;
/**
 * Shield notes the receipt cannot trace to where their funds came from, such as funds a contract
 * passed on from a source the receipt does not show, or funds that came out of Railgun through a
 * shared adapt. It is final: no proof or address the app passes changes it, so these notes cannot
 * be unshielded to origin.
 */
export declare class UnattributableShieldError extends Error {
    constructor(message: string);
}
/**
 * `reportAndSanitizeError` for the unshield-to-origin entry points. Their refusals reach the app
 * as thrown, so it can read who has to sign (`UnshieldToOriginOwnershipError.addresses`) or where
 * the shield stands (`UnshieldToOriginUnavailableError.status`); sanitizing would drop both.
 */
export declare const reportUnshieldToOriginError: (func: string, err: Error | any) => Error;
export type UnshieldToOriginOptions = {
    /** Signatures proving the user owns the accounts the funds came from. */
    ownershipProofs?: UnshieldToOriginOwnershipProof[];
    /** The wallet's encryption key, so its own derived RelayAdapt7702 ephemerals need no proof. */
    encryptionKey?: string;
    /** The wallet's mnemonic password, if it has one, to derive those ephemerals. */
    mnemonicPassword?: string;
};
/**
 * The recipients that return the wallet's notes from `originalShieldTxid` to where they came from.
 *
 * Unshield-to-origin pays only an account proven to be the user's:
 * - the wallet's own RelayAdapt7702 ephemeral that ran the interaction, recognised from the
 *   wallet's keys when the app passes its `encryptionKey`: only one derived from its mnemonic and
 *   still delegated to the current RelayAdapt7702 or an earlier official one. A pinned or
 *   custom-signer ephemeral, or one no longer delegated there, is refused and needs manual
 *   review; or
 * - the account the route of the funds names, once it proves it belongs to the user with a
 *   signature in `ownershipProofs` (see `getUnshieldToOriginOwnershipTypedData`). An externally
 *   owned or 7702 account signs with its key; a smart account answers ERC-1271.
 *
 * Nothing else is returned, and no address stands in for the one the route names. A service, a
 * gas sponsor, a broadcaster, a router or anyone else's account cannot prove it is the user's, so
 * funds that came from one are never returned. Nor are the Railgun proxy, the zero address or the
 * relay adapts.
 *
 * The route: each note is traced back from the `shield()` call that created it to the account its
 * token came from (see `getShieldOriginAddresses`). Funds that came out of Railgun in the same
 * transaction go back only to the RelayAdapt7702 account the transaction was sent to, which ran the
 * interaction.
 *
 * Refusals:
 * - several funders for one token is a plain error, and final;
 * - a route that cannot be read is an `UnattributableShieldError`, and final;
 * - origins not yet proven are refused together in one `UnshieldToOriginOwnershipError` naming
 *   each address that has to sign;
 * - a proof that does not verify is an error.
 */
export declare const getERC20AndNFTAmountRecipientsForUnshieldToOrigin: (txidVersion: TXIDVersion, networkName: NetworkName, railgunWalletID: string, shieldTxid: string, options?: UnshieldToOriginOptions) => Promise<{
    erc20AmountRecipients: RailgunERC20AmountRecipient[];
    nftAmountRecipients: RailgunNFTAmountRecipient[];
}>;
/**
 * Populates the unshield-to-origin transaction proved by `generateUnshieldToOriginProof`. The
 * recipients are resolved again, as there, so the transaction pays only where the route of the
 * funds leads, and only while the shield is still pending or blocked.
 */
export declare const populateProvedUnshieldToOrigin: (shieldTxid: string, txidVersion: TXIDVersion, networkName: NetworkName, railgunWalletID: string, encryptionKey: string, ownershipProofs: UnshieldToOriginOwnershipProof[], gasDetails: TransactionGasDetails, mnemonicPassword?: string) => Promise<RailgunPopulateTransactionResponse>;
/**
 * Estimates gas for unshield-to-origin. The recipients are not the app's to choose: they are
 * resolved from the route of the funds (see `getERC20AndNFTAmountRecipientsForUnshieldToOrigin`),
 * with `ownershipProofs` from the accounts the route names.
 */
export declare const gasEstimateForUnprovenUnshieldToOrigin: (shieldTxid: string, txidVersion: TXIDVersion, networkName: NetworkName, railgunWalletID: string, encryptionKey: string, ownershipProofs: UnshieldToOriginOwnershipProof[], mnemonicPassword?: string) => Promise<RailgunTransactionGasEstimateResponse>;
