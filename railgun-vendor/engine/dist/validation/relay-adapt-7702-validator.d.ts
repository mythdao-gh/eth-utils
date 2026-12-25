import { Authorization } from 'ethers';
import { TransactionStructV2, TransactionStructV3 } from '../models/transaction-types';
import { RelayAdapt7702 } from '../abi/typechain/RelayAdapt7702';
import { RelayAdapt7702ExecutionDetails } from '../transaction/relay-adapt-7702-signature';
export declare class RelayAdapt7702Validator {
    static validateAuthorization(authorization: Authorization, expectedContractAddress: string, expectedChainId: number | bigint, expectedSigner?: string): string;
    static validateExecution(transactions: (TransactionStructV2 | TransactionStructV3)[], actionData: RelayAdapt7702.ActionDataStruct, signature: string, chainId: number | bigint, expectedSigner: string, executionDetails?: RelayAdapt7702ExecutionDetails): void;
}
