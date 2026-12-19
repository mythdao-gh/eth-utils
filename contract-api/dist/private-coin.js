import { isPrivacySupported, resolveRailgunContext } from "./host-railgun.js";
export { isPrivacySupported };
function toContractCall(call) {
    return {
        to: call.to,
        data: call.data,
        tokens: {
            spends: (call.spends ?? []).map((s) => ({ token: s.token, amount: s.amount })),
            receives: (call.receives ?? []).map((token) => ({ token })),
        },
    };
}
/**
 * Quote a private execution (gas + RAILGUN context fees) without proving.
 * Throws when privacy is unsupported on the chain or a call is undeclared.
 */
export async function quoteCoinsPrivately(host, calls) {
    if (!isPrivacySupported(host.chainId)) {
        throw new Error(`RAILGUN is not available on chain ${host.chainId}.`);
    }
    const ctx = await resolveRailgunContext(host);
    return ctx.quote(calls.map(toContractCall));
}
/**
 * Run coin interactions privately: one atomic RAILGUN transaction executing
 * the calls in order, outputs re-shielded to the user's 0zk address. Returns
 * the execution result (tx hashes); progress phases stream to onStatus.
 */
export async function runCoinsPrivately(host, calls, onStatus = () => undefined) {
    if (!isPrivacySupported(host.chainId)) {
        throw new Error(`RAILGUN is not available on chain ${host.chainId}.`);
    }
    const ctx = await resolveRailgunContext(host);
    const gen = ctx.execute(calls.map(toContractCall), {
        onProgress: (p) => onStatus(`proving ${(p * 100).toFixed(0)}%`),
    });
    // Drive manually (for-await discards the generator's return value).
    let step = await gen.next();
    while (!step.done) {
        const event = step.value;
        if (event.phase === "failed")
            throw event.error;
        if (event.phase !== "proving") {
            onStatus(event.phase === "confirmed" ? `confirmed: ${event.txHash}` : event.phase);
        }
        step = await gen.next();
    }
    return step.value;
}
/**
 * Shield ERC-20 into the user's RAILGUN balance (the on-ramp for private
 * interactions). Shielding is a public transaction by construction — privacy
 * starts inside the shielded pool — so the connected wallet signs directly.
 */
export async function shieldErc20(host, token, amount) {
    const { populateShield } = await import("@railgun-community/wallet");
    const { TXIDVersion } = await import("@railgun-community/shared-models");
    const { networkNameForChain } = await import("@mythdao/contract-api/railgun");
    const networkName = networkNameForChain(host.chainId);
    if (!networkName)
        throw new Error(`RAILGUN is not available on chain ${host.chainId}.`);
    const populated = await populateShield(TXIDVersion.V2_PoseidonMerkle, networkName, host.shieldPrivateKey, [{ tokenAddress: token, amount, recipientAddress: host.railgunAddress }], []);
    const tx = populated.transaction;
    return { to: tx.to, data: (tx.data ?? "0x") };
}
