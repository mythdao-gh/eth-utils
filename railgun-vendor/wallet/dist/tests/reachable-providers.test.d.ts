import { FetchGetUrlFunc } from 'ethers';
import { FallbackProviderJsonConfig } from '@railgun-community/shared-models';
export type ProviderProbe = (providerURL: string) => Promise<unknown>;
/**
 * Ask an RPC for its block number once: no retry when it is rate-limited.
 */
export declare const probeBlockNumber: (providerURL: string, getUrl?: FetchGetUrlFunc) => Promise<void>;
/**
 * ethers' FallbackProvider waits for a first block number from every provider before it
 * answers any request, and retries a rate-limited provider with backoff. One public RPC
 * that hangs or returns 429 therefore stalls loadProvider, even when the others meet
 * quorum. Drop the providers that do not answer, so a test only loads the ones that do.
 */
export declare const keepReachableProviders: (config: FallbackProviderJsonConfig, probe?: ProviderProbe, timeoutMs?: number) => Promise<FallbackProviderJsonConfig>;
