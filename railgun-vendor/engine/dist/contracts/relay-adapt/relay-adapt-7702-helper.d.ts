import { ContractTransaction, Interface, Authorization } from 'ethers';
import { RelayAdaptShieldERC20Recipient, RelayAdaptShieldNFTRecipient } from '../../models/formatted-types';
import { ShieldRequestStruct } from '../../abi/typechain/RelayAdapt';
import { RelayAdapt7702 } from '../../abi/typechain/RelayAdapt7702';
import { TransactionStructV2, TransactionStructV3 } from '../../models/transaction-types';
import { RelayAdapt7702ExecutionDetails } from '../../transaction/relay-adapt-7702-signature';
import type { RelayAdapt7702HookedSigner } from '../../transaction/relay-adapt-7702-signer';
declare class RelayAdapt7702Helper {
    /**
     * Signs an EIP-7702 Authorization using ethers native methods.
     * @param signer - The ephemeral key signer
     * @param contractAddress - The address to delegate to (RelayAdapt7702)
     * @param chainId - Chain ID
     * @param nonce - Nonce (typically 0 for ephemeral keys)
     * @returns Authorization tuple
     */
    static signEIP7702Authorization(signer: RelayAdapt7702HookedSigner, contractAddress: string, chainId: bigint, nonce: number): Promise<Authorization>;
    static signExecutionAuthorization(signer: RelayAdapt7702HookedSigner, transactions: (TransactionStructV2 | TransactionStructV3)[], actionData: RelayAdapt7702.ActionDataStruct, chainId: bigint, executionDetails?: RelayAdapt7702ExecutionDetails): Promise<string>;
    static getExecutePayloadHash(transactions: (TransactionStructV2 | TransactionStructV3)[], actionData: RelayAdapt7702.ActionDataStruct, executionDetails?: RelayAdapt7702ExecutionDetails): string;
    static encodeExecute(relayAdapt7702Interface: Interface, transactions: TransactionStructV2[], actionData: RelayAdapt7702.ActionDataStruct, signature: string, executionDetails: RelayAdapt7702ExecutionDetails): string;
    static getZeroAdaptParams(): string;
    static generateRelayShieldRequests(random: string, shieldERC20Recipients: RelayAdaptShieldERC20Recipient[], shieldNFTRecipients: RelayAdaptShieldNFTRecipient[]): Promise<ShieldRequestStruct[]>;
    private static createRelayShieldRequestsERC20s;
    private static createRelayShieldRequestsNFTs;
    private static valueForNFTShield;
    /**
     * Format action data field for relay call.
     */
    static getActionData(requireSuccess: boolean, calls: ContractTransaction[], minGasLimit: bigint): RelayAdapt7702.ActionDataStruct;
    /**
     * Strips all unnecessary fields from populated transactions
     *
     * @param {object[]} calls - calls list
     * @returns {object[]} formatted calls
     */
    static formatCalls(calls: ContractTransaction[]): RelayAdapt7702.CallStruct[];
}
export { RelayAdapt7702Helper };
