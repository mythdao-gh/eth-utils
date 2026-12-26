import { RailgunERC20Amount, NetworkName, RailgunERC20AmountRecipient, RailgunNFTAmountRecipient, TXIDVersion } from '@railgun-community/shared-models';
import { GenerateTransactionsProgressCallback } from './tx-generator';
import { UnshieldToOriginOwnershipProof } from './tx-unshield';
export declare const generateUnshieldProof: (txidVersion: TXIDVersion, networkName: NetworkName, railgunWalletID: string, encryptionKey: string, erc20AmountRecipients: RailgunERC20AmountRecipient[], nftAmountRecipients: RailgunNFTAmountRecipient[], broadcasterFeeERC20AmountRecipient: Optional<RailgunERC20AmountRecipient>, sendWithPublicWallet: boolean, overallBatchMinGasPrice: Optional<bigint>, progressCallback: GenerateTransactionsProgressCallback, mnemonicPassword?: string) => Promise<void>;
/**
 * Proves an unshield-to-origin. The recipients are not the app's to choose: they are resolved from
 * the route of the funds (see `getERC20AndNFTAmountRecipientsForUnshieldToOrigin`), with
 * `ownershipProofs` from the accounts the route names.
 */
export declare const generateUnshieldToOriginProof: (shieldTxid: string, txidVersion: TXIDVersion, networkName: NetworkName, railgunWalletID: string, encryptionKey: string, ownershipProofs: UnshieldToOriginOwnershipProof[], progressCallback: GenerateTransactionsProgressCallback, mnemonicPassword?: string) => Promise<void>;
export declare const generateUnshieldBaseTokenProof: (txidVersion: TXIDVersion, networkName: NetworkName, publicWalletAddress: string, railgunWalletID: string, encryptionKey: string, wrappedERC20Amount: RailgunERC20Amount, broadcasterFeeERC20AmountRecipient: Optional<RailgunERC20AmountRecipient>, sendWithPublicWallet: boolean, overallBatchMinGasPrice: Optional<bigint>, progressCallback: GenerateTransactionsProgressCallback, mnemonicPassword?: string) => Promise<void>;
