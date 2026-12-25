import { NetworkName, RailgunERC20Amount, RailgunERC20AmountRecipient, TXIDVersion } from '@railgun-community/shared-models';
import { RelayAdapt7702, TransactionStructV2, TransactionStructV3 } from '@railgun-community/engine';
import { ContractTransaction } from 'ethers';
/**
 * Whether the unshield base-token flow can take the RelayAdapt7702 path on this network and
 * TXID version. The same three conditions shield base-token gates itself on: a chain that
 * accepts EIP-7702 authorizations, a deployed RelayAdapt7702, and TXID V2.
 *
 * Where any of them is missing — TXID V3, or a live network such as Polygon Amoy with no
 * RelayAdapt7702 deployment — the caller falls back to the relay-adapt path instead of
 * throwing.
 */
export declare const supportsRelayAdapt7702UnshieldBaseToken: (txidVersion: TXIDVersion, networkName: NetworkName) => boolean;
export declare const createRelayAdapt7702UnshieldBaseTokenERC20AmountRecipients: (unshieldERC20Amounts: RailgunERC20Amount[], ephemeralAddress: string) => RailgunERC20AmountRecipient[];
export declare const createUnshieldBaseTokenActionData7702: (txidVersion: TXIDVersion, networkName: NetworkName, unshieldAddress: string, ephemeralAddress: string, sendWithPublicWallet: boolean) => Promise<RelayAdapt7702.ActionDataStruct>;
export declare const createUnshieldBaseTokenTransaction7702: (txidVersion: TXIDVersion, networkName: NetworkName, railgunWalletID: string, encryptionKey: string, transactions: (TransactionStructV2 | TransactionStructV3)[], actionData: RelayAdapt7702.ActionDataStruct, ephemeralAddress: string, mnemonicPassword?: string) => Promise<ContractTransaction>;
