import { NETWORK_CONFIG, TXIDVersion } from "@railgun-community/shared-models";
import { networkNameForChain } from "./networks.js";
let wakuModulePromise;
function loadWaku() {
    wakuModulePromise ??= import("@railgun-community/waku-broadcaster-client-web");
    return wakuModulePromise;
}
function chainForId(chainId) {
    const networkName = networkNameForChain(chainId);
    if (!networkName)
        throw new Error(`RAILGUN is not available on chain ${chainId}.`);
    return NETWORK_CONFIG[networkName].chain;
}
/**
 * Selects the best broadcaster for a fee token on a chain. Starts the Waku
 * client on first use (peer discovery takes a few seconds — callers should
 * surface the status callback).
 *
 * `feePerUnitGas` comes from the broadcaster's advertised token fee; the fee
 * amount itself is resolved by the caller via the wallet SDK's
 * calculateBroadcasterFeeERC20Amount once a gas estimate exists.
 */
export async function selectBroadcaster(chainId, feeTokenAddress, onStatus) {
    const { WakuBroadcasterClient } = await loadWaku();
    const chain = chainForId(chainId);
    if (!WakuBroadcasterClient.isStarted()) {
        await WakuBroadcasterClient.start(chain, 
        // The docs' own example passes an empty options object; the client's
        // built-in defaults cover the official broadcaster network.
        {}, (_chain, status) => onStatus?.(String(status)));
    }
    // Fee quotes arrive asynchronously over Waku; poll briefly for a broadcaster.
    const deadline = Date.now() + 30_000;
    let broadcaster;
    while (Date.now() < deadline) {
        broadcaster = WakuBroadcasterClient.findBestBroadcaster(chain, feeTokenAddress, true) ?? undefined;
        if (broadcaster)
            break;
        await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
    if (!broadcaster) {
        throw new Error(`No broadcaster on chain ${chainId} accepts fees in ${feeTokenAddress}. ` +
            "Try a more common fee token (WETH, USDC, DAI).");
    }
    return { broadcaster, feePerUnitGas: BigInt(broadcaster.tokenFee.feePerUnitGas) };
}
/**
 * BroadcasterClient over the Waku broadcaster network: wraps the populated
 * RAILGUN transaction in a BroadcasterTransaction and sends it — the
 * broadcaster pays gas, so nothing the user controls appears on-chain.
 */
export function createWakuBroadcasterClient(opts) {
    const chain = chainForId(opts.chainId);
    return {
        async submit(tx) {
            if (!tx.nullifiers || tx.nullifiers.length === 0) {
                throw new Error("Broadcaster submission needs the populated transaction's nullifiers.");
            }
            const { BroadcasterTransaction } = await loadWaku();
            const broadcasterTx = await BroadcasterTransaction.create(TXIDVersion.V2_PoseidonMerkle, tx.to, tx.data, opts.broadcaster.railgunAddress, opts.broadcaster.tokenFee.feesID, chain, tx.nullifiers, opts.overallBatchMinGasPrice, true, // useRelayAdapt: cross-contract calls go through Relay Adapt
            {});
            const txHash = await broadcasterTx.send();
            return txHash;
        },
    };
}
/**
 * Full broadcaster selection for a RailgunContext: picks a broadcaster for the
 * fee token and returns the BroadcasterSelection the context expects.
 * `feeAmount` comes from the wallet SDK's fee calculation at session setup.
 */
export async function selectBroadcasterForContext(opts) {
    const { broadcaster, feePerUnitGas } = await selectBroadcaster(opts.chainId, opts.feeTokenAddress, opts.onStatus);
    return {
        client: createWakuBroadcasterClient({
            chainId: opts.chainId,
            broadcaster,
            overallBatchMinGasPrice: opts.overallBatchMinGasPrice,
        }),
        fee: {
            tokenAddress: opts.feeTokenAddress,
            amount: opts.feeAmount,
            recipientAddress: broadcaster.railgunAddress,
        },
        feeTokenDetails: {
            tokenAddress: opts.feeTokenAddress,
            feePerUnitGas,
        },
    };
}
