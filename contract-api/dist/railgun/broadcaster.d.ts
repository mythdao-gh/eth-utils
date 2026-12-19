import type { Address } from "../core/types.js";
import type { SelectedBroadcaster } from "@railgun-community/shared-models";
import type { BroadcasterClient, BroadcasterSelection } from "./types.js";
/**
 * Selects the best broadcaster for a fee token on a chain. Starts the Waku
 * client on first use (peer discovery takes a few seconds — callers should
 * surface the status callback).
 *
 * `feePerUnitGas` comes from the broadcaster's advertised token fee; the fee
 * amount itself is resolved by the caller via the wallet SDK's
 * calculateBroadcasterFeeERC20Amount once a gas estimate exists.
 */
export declare function selectBroadcaster(chainId: number, feeTokenAddress: Address, onStatus?: (status: string) => void): Promise<{
    broadcaster: SelectedBroadcaster;
    feePerUnitGas: bigint;
}>;
/**
 * BroadcasterClient over the Waku broadcaster network: wraps the populated
 * RAILGUN transaction in a BroadcasterTransaction and sends it — the
 * broadcaster pays gas, so nothing the user controls appears on-chain.
 */
export declare function createWakuBroadcasterClient(opts: {
    chainId: number;
    broadcaster: SelectedBroadcaster;
    /** From calculateGasPrice on the transaction's gas details. */
    overallBatchMinGasPrice: bigint;
}): BroadcasterClient;
/**
 * Full broadcaster selection for a RailgunContext: picks a broadcaster for the
 * fee token and returns the BroadcasterSelection the context expects.
 * `feeAmount` comes from the wallet SDK's fee calculation at session setup.
 */
export declare function selectBroadcasterForContext(opts: {
    chainId: number;
    feeTokenAddress: Address;
    feeAmount: bigint;
    overallBatchMinGasPrice: bigint;
    onStatus?: (status: string) => void;
}): Promise<BroadcasterSelection>;
