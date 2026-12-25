/// <reference types="node" />
import { ContractEventPayload, ContractTransaction, FallbackProvider } from 'ethers';
import EventEmitter from 'events';
import { EventsCommitmentListener, EventsNullifierListener, EventsUnshieldListener } from '../../../models/event-types';
import { AssembledActionTransactions } from './V2-action-events';
/**
 * An assembled batch plus how far the scan actually walked. The caller needs the block,
 * not just the records: a window can legitimately contain none, and without it the cursor
 * would not advance and the sync would spin on the same range forever.
 */
export type ActionScanResult = AssembledActionTransactions & {
    scannedThroughBlock: number;
};
import { CommitmentPreimageStruct, ShieldRequestStruct, TokenDataStructOutput, TransactionStruct, RailgunSmartWallet } from '../../../abi/typechain/RailgunSmartWallet';
import { Chain } from '../../../models/engine-types';
import { PollingJsonRpcProvider } from '../../../provider/polling-json-rpc-provider';
import { TXIDVersion } from '../../../models/poi-types';
export declare class RailgunSmartWalletContract extends EventEmitter {
    readonly contract: RailgunSmartWallet;
    readonly contractForListeners: RailgunSmartWallet;
    readonly address: string;
    readonly chain: Chain;
    readonly txidVersion = TXIDVersion.V2_PoseidonMerkle;
    /**
     * Connect to Railgun instance on network
     * @param railgunSmartWalletContractAddress - address of Railgun instance (Proxy contract)
     * @param provider - Network provider
     */
    constructor(railgunSmartWalletContractAddress: string, defaultProvider: PollingJsonRpcProvider | FallbackProvider, pollingProvider: PollingJsonRpcProvider, chain: Chain);
    /**
     * Get current merkle root
     * @returns merkle root
     */
    merkleRoot(): Promise<string>;
    /**
     * Gets transaction fees
     * Shield and unshield fees are in basis points, NFT is in wei.
     */
    fees(): Promise<{
        shield: bigint;
        unshield: bigint;
        nft: bigint;
    }>;
    /**
     * Validate root
     * @param root - root to validate
     * @returns isValid
     */
    validateMerkleroot(tree: number, root: string): Promise<boolean>;
    /**
     * Get NFT token data from tokenHash.
     * @param tokenHash - tokenHash
     * @returns token data
     */
    getNFTTokenData(tokenHash: string): Promise<TokenDataStructOutput>;
    private handleNullifiedEvent;
    private handleShieldEvent;
    private handleTransactEvent;
    private handleUnshieldEvent;
    /**
     * Listens for tree update events
     * @param eventsCommitmentListener - commitment listener callback
     * @param eventsNullifierListener - nullifier listener callback
     * @param eventsUnshieldListener - unshield listener callback
     */
    /** Topic hashes the live listener dispatches on, resolved once. */
    private listenerTopics;
    private getListenerTopics;
    /**
     * Topic dispatch for the live '*' listener.
     *
     * Extracted from the subscription callback so it can be driven directly - by a test, or
     * by anything replaying a captured log - without a node that can deploy contracts and
     * send transactions. This is the code path where the Action deployment turned into an
     * error firing once per RAILGUN transaction on four mainnets, so it is worth being
     * reachable.
     *
     * Throws on an unrecognized topic exactly as before; the caller owns the catch.
     */
    dispatchTreeUpdateEvent(event: ContractEventPayload, eventsCommitmentListener: EventsCommitmentListener, eventsNullifierListener: EventsNullifierListener, eventsUnshieldListener: EventsUnshieldListener): void;
    setTreeUpdateListeners(eventsCommitmentListener: EventsCommitmentListener, eventsNullifierListener: EventsNullifierListener, eventsUnshieldListener: EventsUnshieldListener): Promise<void>;
    private scanAllEvents;
    static getEngineV2StartBlockNumber(chain: Chain): number;
    private static getEngineV2ShieldEventUpdate030923BlockNumber;
    private static getShieldPreMar23EventFilter;
    private static filterEventsByTopic;
    /**
     * Gets historical events from block
     * @param startBlock - block to scan from
     * @param latestBlock - block to scan to
     */
    getHistoricalEvents(initialStartBlock: number, latestBlock: number, getNextStartBlockFromValidMerkletree: () => Promise<number>, eventsCommitmentListener: EventsCommitmentListener, eventsNullifierListener: EventsNullifierListener, eventsUnshieldListener: EventsUnshieldListener, setLastSyncedBlock: (lastSyncedBlock: number) => Promise<void>): Promise<void>;
    /**
     * First block on this chain whose implementation emits the Action event.
     *
     * Returns undefined - never 0 - for a chain with no entry. A chain absent from the table
     * has no Action event deployed at all, and defaulting to 0 the way the other block-number
     * getters do would claim it was active from genesis and feed pre-Action blocks to a path
     * that cannot read them.
     */
    static getActionEventActivationBlockNumber(chain: Chain): Optional<number>;
    /**
     * Rebuild RailgunTransactionV2 records for a block range from on-chain data alone.
     *
     * Uses the same scanAllEvents helper the UTXO slow-sync uses, but issues its OWN
     * eth_getLogs over its own range - the two sweeps are separate and this one is
     * additional cost, not free. (The Action topic IS already present in the UTXO sweep's
     * queryFilter('*') response and discarded there, so a fused sweep could be free; that
     * fusion is deliberately not built, because the two cursors cannot safely share.)
     * Beyond the logs it spends one eth_getBlockByNumber per distinct block for timestamps,
     * and one eth_getTransactionByHash per transaction that unshields, which is the only
     * case whose trailing commitment is not in the logs.
     *
     * Blocks below the activation block are never scanned: the filter is applied to the
     * range here rather than per chunk, because a chunk can straddle activation.
     */
    getRailgunTransactionsV2FromActionEvents(startBlock: number, endBlock: number, previousVerificationHash: Optional<string>, afterGraphID?: string, maxTransactions?: number, maxBlocks?: number): Promise<ActionScanResult>;
    /**
     * GenerateShield populated transaction
     * @returns Populated transaction
     */
    generateShield(shieldRequests: ShieldRequestStruct[]): Promise<ContractTransaction>;
    /**
     * Create transaction call for ETH
     * @param transactions - serialized railgun transaction
     * @returns - populated ETH transaction
     */
    generateTransact(transactions: TransactionStruct[]): Promise<ContractTransaction>;
    hashCommitment(commitment: CommitmentPreimageStruct): Promise<string>;
    /**
     * Remove all listeners and shutdown contract instance
     */
    unload(): Promise<void>;
}
