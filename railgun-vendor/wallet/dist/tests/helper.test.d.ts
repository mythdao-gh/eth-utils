import { TXIDVersion } from '@railgun-community/engine';
export declare const isV2Test: () => boolean;
/**
 * Tests that scan a live network's full merkletree history are opt-in: they
 * take minutes and fail whenever a public RPC lags the head block. Enable them
 * with `npm run test-V2-live-scan`, or RUN_LIVE_SCAN_TESTS=1.
 */
export declare const isLiveScanTest: () => boolean;
export declare const getTestTXIDVersion: () => TXIDVersion;
