import { NETWORK_CONFIG, TXIDVersion, calculateGasPrice, } from "@railgun-community/shared-models";
let walletSdkPromise;
function loadWalletSdk() {
    walletSdkPromise ??= import("@railgun-community/wallet");
    return walletSdkPromise;
}
import { networkNameForChain } from "./networks.js";
async function gasDetailsFor(provider, gasEstimate) {
    const fees = await provider.getFeeData();
    if (fees.maxFeePerGas == null || fees.maxPriorityFeePerGas == null) {
        throw new Error("RAILGUN needs an EIP-1559 chain: the provider returned no maxFeePerGas/maxPriorityFeePerGas.");
    }
    return {
        evmGasType: 2, // EVMGasType.Type2 — EIP-1559 chains only for Phase B
        gasEstimate,
        maxFeePerGas: fees.maxFeePerGas,
        maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
    };
}
export function createRailgunSdk(deps) {
    const networkName = networkNameForChain(deps.chainId);
    if (!networkName)
        throw new Error(`RAILGUN is not available on chain ${deps.chainId}.`);
    const txidVersion = TXIDVersion.V2_PoseidonMerkle;
    // Base-token unshields/shields are denominated in the wrapped base token.
    const wrappedBaseToken = NETWORK_CONFIG[networkName].baseToken.wrappedAddress;
    const wrappedBaseAmount = (amount) => ({ tokenAddress: wrappedBaseToken, amount });
    return {
        async estimateCrossContractCalls(input) {
            const { gasEstimateForUnprovenCrossContractCalls } = await loadWalletSdk();
            const originalGasDetails = await gasDetailsFor(deps.publicClient, 0n);
            const { gasEstimate } = await gasEstimateForUnprovenCrossContractCalls(txidVersion, networkName, deps.railgunWalletId, deps.encryptionKey, input.unshieldAmounts, [], // no NFT unshield
            input.shieldRecipients, [], input.calls.map((c) => ({ to: c.to, data: c.data, value: c.value ?? 0n })), originalGasDetails, 
            // The broadcaster's fee terms let the SDK resolve the fee iteratively
            // during estimation; the fee itself is a private output in the proof.
            input.feeTokenDetails ?? undefined, input.sendWithPublicWallet, input.minGasLimit ?? null);
            return gasEstimate;
        },
        async proveCrossContractCalls(input, onProgress) {
            const { generateCrossContractCallsProof } = await loadWalletSdk();
            const gasEstimate = await this.estimateCrossContractCalls(input);
            const gasDetails = await gasDetailsFor(deps.publicClient, gasEstimate);
            await generateCrossContractCallsProof(txidVersion, networkName, deps.railgunWalletId, deps.encryptionKey, input.unshieldAmounts, [], input.shieldRecipients, [], input.calls.map((c) => ({ to: c.to, data: c.data, value: c.value ?? 0n })), input.broadcasterFee, input.sendWithPublicWallet, calculateGasPrice(gasDetails), input.minGasLimit ?? null, onProgress);
        },
        async populateCrossContractCalls(input) {
            const { populateProvedCrossContractCalls } = await loadWalletSdk();
            const gasEstimate = await this.estimateCrossContractCalls(input);
            const gasDetails = await gasDetailsFor(deps.publicClient, gasEstimate);
            const response = await populateProvedCrossContractCalls(txidVersion, networkName, deps.railgunWalletId, input.unshieldAmounts, [], input.shieldRecipients, [], input.calls.map((c) => ({ to: c.to, data: c.data, value: c.value ?? 0n })), input.broadcasterFee, input.sendWithPublicWallet, calculateGasPrice(gasDetails), gasDetails);
            const tx = response.transaction;
            if (!tx.to || !tx.data) {
                throw new Error("RAILGUN returned an incomplete populated transaction.");
            }
            const populated = {
                to: tx.to,
                data: tx.data,
                value: tx.value,
                nullifiers: response.nullifiers ?? undefined,
            };
            return populated;
        },
        async estimateNativeUnshield(input) {
            const { gasEstimateForUnprovenUnshieldBaseToken } = await loadWalletSdk();
            const originalGasDetails = await gasDetailsFor(deps.publicClient, 0n);
            const { gasEstimate } = await gasEstimateForUnprovenUnshieldBaseToken(txidVersion, networkName, deps.publicWalletAddress, deps.railgunWalletId, deps.encryptionKey, wrappedBaseAmount(input.amount), originalGasDetails, undefined, input.sendWithPublicWallet);
            return gasEstimate;
        },
        async proveNativeUnshield(input, onProgress) {
            const { generateUnshieldBaseTokenProof } = await loadWalletSdk();
            const gasEstimate = await this.estimateNativeUnshield(input);
            const gasDetails = await gasDetailsFor(deps.publicClient, gasEstimate);
            await generateUnshieldBaseTokenProof(txidVersion, networkName, deps.publicWalletAddress, deps.railgunWalletId, deps.encryptionKey, wrappedBaseAmount(input.amount), input.broadcasterFee, input.sendWithPublicWallet, calculateGasPrice(gasDetails), onProgress);
        },
        async populateNativeUnshield(input) {
            const { populateProvedUnshieldBaseToken } = await loadWalletSdk();
            const gasEstimate = await this.estimateNativeUnshield(input);
            const gasDetails = await gasDetailsFor(deps.publicClient, gasEstimate);
            const response = await populateProvedUnshieldBaseToken(txidVersion, networkName, input.to, deps.railgunWalletId, wrappedBaseAmount(input.amount), input.broadcasterFee, input.sendWithPublicWallet, calculateGasPrice(gasDetails), gasDetails);
            const tx = response.transaction;
            if (!tx.to || !tx.data) {
                throw new Error("RAILGUN returned an incomplete populated transaction.");
            }
            return { to: tx.to, data: tx.data, value: tx.value };
        },
        async populateNativeShield(amount, fromWalletAddress) {
            const { populateShield } = await loadWalletSdk();
            const response = await populateShield(txidVersion, networkName, deps.shieldPrivateKey, [{ ...wrappedBaseAmount(amount), recipientAddress: deps.railgunAddress }], []);
            const tx = response.transaction;
            if (!tx.to || !tx.data) {
                throw new Error(`RAILGUN returned an incomplete shield transaction for ${fromWalletAddress}.`);
            }
            // Base-token shields carry the native value on the transaction itself.
            return { to: tx.to, data: tx.data, value: tx.value ?? amount };
        },
    };
}
/** The unshield fee for a chain, in basis points (RAILGUN charges 25 = 0.25%). */
export function unshieldFeeBpsForChain(chainId) {
    const networkName = networkNameForChain(chainId);
    if (!networkName)
        throw new Error(`RAILGUN is not available on chain ${chainId}.`);
    // The published Network type omits the fee fields even though the runtime
    // config carries them (checked against @railgun-community/wallet 11.x's
    // load-provider). Probe defensively; the documented default is 25 bps.
    const network = NETWORK_CONFIG[networkName];
    if (!network.fees?.unshieldFeeV2)
        return 25n;
    return BigInt(network.fees.unshieldFeeV2);
}
