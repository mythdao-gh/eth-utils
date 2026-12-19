function toError(error) {
    return error instanceof Error ? error : new Error(String(error));
}
function normalizeReceipt(r) {
    return {
        transactionHash: r.transactionHash,
        status: r.status === 1 ? "success" : "reverted",
        blockNumber: BigInt(r.blockNumber),
    };
}
/**
 * The baseline context: the connected wallet signs and sends each call
 * directly. Identity and funding source are fully public.
 */
export class DirectContext {
    kind = "direct";
    chainId;
    signer;
    provider;
    constructor(deps) {
        this.signer = deps.signer;
        this.provider = deps.provider;
        this.chainId = deps.chainId;
    }
    async supports(_calls) {
        // A directly-signing wallet can attempt any call; the contract decides.
        return { supported: true, blockers: [] };
    }
    async quote(calls) {
        let gas = 0n;
        const from = (await this.signer.getAddress());
        if (this.provider) {
            for (const call of calls) {
                gas += await this.provider.estimateGas({
                    from,
                    to: call.to,
                    data: call.data,
                    value: call.value,
                });
            }
        }
        const fee = this.provider ? await this.provider.getFeeData() : null;
        const gasPrice = fee?.gasPrice ?? 0n;
        return {
            gas,
            nativeCost: gas * gasPrice,
            contextFees: [],
            notes: ["Public execution: the connected wallet signs and pays, and is visible on-chain."],
        };
    }
    async *execute(calls, _opts) {
        yield { phase: "prepared" };
        const txHashes = [];
        const receipts = [];
        try {
            for (const call of calls) {
                const sent = await this.signer.sendTransaction({
                    to: call.to,
                    data: call.data,
                    value: call.value,
                });
                const txHash = sent.hash;
                txHashes.push(txHash);
                yield { phase: "submitted", txHash };
                if (this.provider) {
                    const raw = await this.provider.waitForTransaction(txHash);
                    if (!raw)
                        throw new Error(`Transaction ${txHash} not found.`);
                    const receipt = normalizeReceipt(raw);
                    if (receipt.status === "reverted") {
                        throw new Error(`Transaction ${txHash} was reverted.`);
                    }
                    receipts.push(receipt);
                    yield { phase: "confirmed", txHash };
                }
            }
        }
        catch (error) {
            const err = toError(error);
            yield { phase: "failed", error: err };
            throw err;
        }
        return { txHashes, receipts };
    }
}
export const directContextFactory = {
    kind: "direct",
    chains: [], // every chain
    async create(deps) {
        // SAFETY: ContextDeps is an opaque bag by design (each factory narrows it);
        // the registry contract is that callers of the "direct" kind pass
        // DirectContextDeps-shaped deps, and DirectContext only reads those fields.
        return new DirectContext(deps);
    },
};
export function createDirectContext(deps) {
    return new DirectContext(deps);
}
