import { TransactionStructV2, TransactionStructV3 } from '../models/transaction-types';
import { RelayAdapt7702 } from '../abi/typechain/RelayAdapt7702';
import type { RelayAdapt7702HookedSigner } from './relay-adapt-7702-signer';
export declare enum RelayAdapt7702ExecutionType {
    ExecuteWithNonce = "ExecuteWithNonce",
    LegacyPreExecuteNonce = "LegacyPreExecuteNonce"
}
export type RelayAdapt7702ExecutionDetails = {
    executionType: RelayAdapt7702ExecutionType;
    executeNonce?: bigint;
};
export declare const DEFAULT_RELAY_ADAPT_7702_EXECUTION_TYPE = RelayAdapt7702ExecutionType.ExecuteWithNonce;
export declare const TRANSACTION_STRUCT_ABI: string;
export declare const ACTION_DATA_STRUCT_ABI: string;
export declare const ZERO_7702_ADAPT_PARAMS = "0x0000000000000000000000000000000000000000000000000000000000000000";
export declare const getExecutePayloadHash: (transactions: (TransactionStructV2 | TransactionStructV3)[], actionData: RelayAdapt7702.ActionDataStruct, executionDetails?: RelayAdapt7702ExecutionDetails) => string;
/**
 * Signs the execution payload for RelayAdapt7702.
 * Payload: keccak256(abi.encode(transactions, actionData))
 * Signed as EIP-712 typed data using the ephemeral address as verifyingContract.
 * @param signer - The ephemeral key signer
 * @param transactions - Railgun transactions
 * @param actionData - Action data
 * @param chainId - Chain ID
 * @returns Signature string
 */
export declare const signExecutionAuthorization: (signer: RelayAdapt7702HookedSigner, transactions: (TransactionStructV2 | TransactionStructV3)[], actionData: RelayAdapt7702.ActionDataStruct, chainId: number | bigint, executionDetails?: RelayAdapt7702ExecutionDetails) => Promise<string>;
