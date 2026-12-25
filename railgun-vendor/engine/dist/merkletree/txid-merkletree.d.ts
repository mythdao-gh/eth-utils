import { Database } from '../database/database';
import { Chain } from '../models/engine-types';
import { MerklerootValidator } from '../models/merkletree-types';
import { Merkletree } from './merkletree';
import { TXIDMerkletreeData, RailgunTransactionWithHash, MerkleProof } from '../models/formatted-types';
import { TXIDVersion } from '../models';
type POILaunchSnapshotNode = {
    hash: string;
    index: number;
};
export declare class TXIDMerkletree extends Merkletree<RailgunTransactionWithHash> {
    protected merkletreePrefix: string;
    protected merkletreeType: string;
    shouldStoreMerkleroots: boolean;
    shouldSavePOILaunchSnapshot: boolean;
    savedPOILaunchSnapshot: Optional<boolean>;
    private constructor();
    /**
     * Wallet validates merkleroots against POI Nodes.
     */
    static createForWallet(db: Database, chain: Chain, txidVersion: TXIDVersion, merklerootValidator: MerklerootValidator): Promise<TXIDMerkletree>;
    /**
     * POI Node is the source of truth, so it will not validate merkleroots.
     * Instead, it will process every tree update individually, and store each in the database.
     */
    static createForPOINode(db: Database, chain: Chain, txidVersion: TXIDVersion): Promise<TXIDMerkletree>;
    /**
     * Gets Railgun Transaction data from txid tree.
     */
    getRailgunTransaction(tree: number, index: number): Promise<Optional<RailgunTransactionWithHash>>;
    getGlobalUTXOTreePositionForRailgunTransactionCommitment(tree: number, index: number, commitmentHash: string): Promise<number>;
    getRailgunTxidCurrentMerkletreeData(railgunTxid: string): Promise<TXIDMerkletreeData>;
    getMerkleProofWithSnapshot(snapshotLeaf: POILaunchSnapshotNode, tree: number, index: number): Promise<MerkleProof>;
    railgunTxidOccurredBeforeBlockNumber(tree: number, index: number, blockNumber: number): Promise<boolean>;
    getLatestRailgunTransaction(): Promise<Optional<RailgunTransactionWithHash>>;
    queueRailgunTransactions(railgunTransactionsWithTxids: RailgunTransactionWithHash[], maxTxidIndex: Optional<number>): Promise<void>;
    static isOutOfBounds(tree: number, index: number, maxTxidIndex?: number): boolean;
    static nextTreeAndIndex(tree: number, index: number): {
        tree: number;
        index: number;
    };
    private savePOILaunchSnapshotIfNecessary;
    private hasSavedPOILaunchSnapshot;
    getPOILaunchSnapshotNode(level: number): Promise<Optional<POILaunchSnapshotNode>>;
    private static getRightmostNonzeroIndices;
    private savePOILaunchSnapshot;
    clearLeavesForInvalidVerificationHash(numLeavesToClear: number): Promise<void>;
    clearLeavesAfterTxidIndex(txidIndex: number): Promise<void>;
    getCurrentTxidIndex(): Promise<number>;
    protected validRootCallback(): Promise<void>;
    protected invalidRootCallback(): Promise<void>;
    private getPOILaunchSnapshotNodeDBPath;
    private getRailgunTxidLookupDBPath;
    getTxidIndexByRailgunTxid(railgunTxid: string): Promise<Optional<number>>;
    getRailgunTransactionByTxid(railgunTxid: string): Promise<Optional<RailgunTransactionWithHash>>;
    /**
     * Durable resume point for the Action-event RPC scan.
     *
     * The tree stores records, not scanned blocks, so without this every sync restarts the
     * scan at the newest record's block and re-walks [newest-record-block, chain tip] from
     * scratch. On a sparse chain that is the dominant recurring cost - arbitrum carries ~0.4
     * records per 1,000 blocks, so the re-walk is almost entirely empty.
     *
     * Durability is exactly what makes this dangerous if it is ever ahead of the records it
     * claims to account for, so it is cleared on every rewind (clearLeavesAfterTxidIndex)
     * and on a full wipe (clearDataForMerkletree). Absent means "resume from the record
     * cursor", which is always safe and is what the engine did before this existed.
     */
    private getActionScanBlockDBPath;
    /**
     * A full wipe removes every record the block cursor was accounting for.
     */
    clearDataForMerkletree(): Promise<void>;
    getActionScanBlock(): Promise<Optional<number>>;
    setActionScanBlock(blockNumber: number): Promise<void>;
    clearActionScanBlock(): Promise<void>;
    private getHistoricalMerklerootDBPath;
    protected newLeafRootTrigger(tree: number, index: number, leaf: string, merkleroot: string): Promise<void>;
    getHistoricalMerkleroot(tree: number, index: number): Promise<Optional<string>>;
    getHistoricalMerklerootForTxidIndex(txidIndex: number): Promise<Optional<string>>;
}
export {};
