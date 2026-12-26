import { AccumulatedEvents, Chain } from '@railgun-community/engine';
import { GraphCommitmentV2, GraphCommitmentBatchV2 } from './graph-type-formatters-v2';
export declare const quickSyncEventsGraphV2: (chain: Chain, startingBlock: number) => Promise<AccumulatedEvents>;
export declare const createGraphCommitmentBatches: (flattenedCommitments: GraphCommitmentV2[]) => GraphCommitmentBatchV2[];
export declare const sortByTreeNumberAndStartPosition: (a: GraphCommitmentBatchV2, b: GraphCommitmentBatchV2) => 0 | 1 | -1;
