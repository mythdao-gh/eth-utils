import { Chain, PreTransactionPOIsPerTxidLeafPerList, TXIDVersion } from '@railgun-community/shared-models';
import type { AuthorizationLike, BigNumberish } from 'ethers';
type LegacyAuthorizationInput = {
    address: string;
    nonce: BigNumberish;
    chainId: BigNumberish;
    r: string;
    s: string;
    yParity: 0 | 1;
};
type AuthorizationInput = AuthorizationLike | LegacyAuthorizationInput;
export declare class BroadcasterTransaction {
    private messageData;
    private contentTopic;
    private txidVersionForInputs;
    private chain;
    private nullifiers;
    private constructor();
    static create(txidVersionForInputs: TXIDVersion, to: string, data: string, broadcasterRailgunAddress: string, broadcasterFeesID: string, chain: Chain, nullifiers: string[], overallBatchMinGasPrice: bigint, useRelayAdapt: boolean, preTransactionPOIsPerTxidLeafPerList: PreTransactionPOIsPerTxidLeafPerList, authorization?: AuthorizationInput, type4FeeOverrides?: {
        gasLimit: bigint;
        maxFeePerGas: bigint;
        maxPriorityFeePerGas: bigint;
    }): Promise<BroadcasterTransaction>;
    private static encryptTransaction;
    private findMatchingNullifierTxid;
    private getTransactionResponse;
    private getBroadcastRetryState;
    send(): Promise<string>;
    private broadcast;
}
export {};
