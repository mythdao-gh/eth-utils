import { NetworkName } from "@railgun-community/shared-models";
/** Chain ids with RAILGUN deployments (shared-models 8.2.x). Optimism is NOT covered —
 *  asserted below so its absence stays a decision, not an accident. */
export declare const RAILGUN_CHAIN_IDS: readonly number[];
export declare function networkNameForChain(chainId: number): NetworkName | undefined;
export declare function chainIdForNetwork(name: NetworkName): number | undefined;
