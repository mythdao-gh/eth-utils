/** Canonical Multicall3 deployment (same address on every EVM chain). The typed
 *  dispatch is GENERATED (dispatch/multicall3.ts) — smart wallets delegate to it. */
export { multicall3 } from "./dispatch/multicall3.js";
import { multicall3, ADDRESS as MULTICALL3_DISPATCH_ADDRESS } from "./dispatch/multicall3.js";
export const MULTICALL3_ADDRESS = MULTICALL3_DISPATCH_ADDRESS;
/**
 * Extensibility proof: calls execute atomically from the Multicall3 contract —
 * a "special context" distinct from both direct signing and RAILGUN. One
 * transaction runs the whole batch; any failure reverts all of it.
 */
export class MulticallContext {
    kind = "multicall";
    chainId;
    deps;
    constructor(deps) {
        this.deps = deps;
        this.chainId = deps.chainId;
    }
    async supports(calls) {
        const blockers = [];
        calls.forEach((call, i) => {
            if (call.value !== undefined && call.value !== 0n) {
                blockers.push({
                    call: i,
                    reason: "aggregate3 cannot forward per-call native value.",
                });
            }
        });
        return { supported: blockers.length === 0, blockers };
    }
    multicallAddress() {
        return this.deps.multicallAddress ?? MULTICALL3_ADDRESS;
    }
    encodeBatch(calls) {
        return multicall3.aggregate3(calls.map((c) => ({ target: c.to, allowFailure: false, callData: c.data }))).data;
    }
    async quote(calls) {
        const data = this.encodeBatch(calls);
        let gas = 0n;
        if (this.deps.provider) {
            gas = await this.deps.provider.estimateGas({
                from: (await this.deps.signer.getAddress()),
                to: this.multicallAddress(),
                data,
            });
        }
        const fee = this.deps.provider ? await this.deps.provider.getFeeData() : null;
        const gasPrice = fee?.gasPrice ?? 0n;
        return {
            gas,
            nativeCost: gas * gasPrice,
            contextFees: [],
            notes: [
                `Atomic batch: ${calls.length} call(s) execute from Multicall3 in one transaction; any failure reverts all.`,
                "msg.sender inside the batch is Multicall3, not your wallet.",
            ],
        };
    }
    async *execute(calls, _opts) {
        const support = await this.supports(calls);
        if (!support.supported) {
            const error = new Error(`Unsupported for multicall: ${support.blockers[0].reason}`);
            yield { phase: "failed", error };
            throw error;
        }
        yield { phase: "prepared" };
        const txHashes = [];
        const receipts = [];
        try {
            const sent = await this.deps.signer.sendTransaction({
                to: this.multicallAddress(),
                data: this.encodeBatch(calls),
            });
            const txHash = sent.hash;
            txHashes.push(txHash);
            yield { phase: "submitted", txHash };
            if (this.deps.provider) {
                const raw = await this.deps.provider.waitForTransaction(txHash);
                if (!raw)
                    throw new Error(`Transaction ${txHash} not found.`);
                const receipt = {
                    transactionHash: raw.transactionHash,
                    status: raw.status === 1 ? "success" : "reverted",
                    blockNumber: BigInt(raw.blockNumber),
                };
                if (receipt.status === "reverted") {
                    throw new Error(`Transaction ${txHash} was reverted.`);
                }
                receipts.push(receipt);
                yield { phase: "confirmed", txHash };
            }
        }
        catch (error) {
            const err = error instanceof Error ? error : new Error(String(error));
            yield { phase: "failed", error: err };
            throw err;
        }
        return { txHashes, receipts };
    }
}
export const multicallContextFactory = {
    kind: "multicall",
    chains: [], // any chain with a Multicall3 deployment
    async create(deps) {
        // SAFETY: ContextDeps is an opaque bag by design; callers of the
        // "multicall" kind pass MulticallContextDeps-shaped deps.
        return new MulticallContext(deps);
    },
};
export function createMulticallContext(deps) {
    return new MulticallContext(deps);
}
