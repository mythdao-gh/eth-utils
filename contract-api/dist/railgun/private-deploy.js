import { DirectContext } from "../core/direct.js";
/**
 * The private-deployment pipeline (plan, section 3): RAILGUN funds an
 * ephemeral EOA (unlinkable via Broadcaster submission), the unchanged
 * direct/deployment flow runs from it, and leftover gas is shielded back.
 * Deployment semantics — salts, canonical addresses, gas profile — are
 * untouched; only the funding link is broken.
 */
export async function* runPrivateDeploy(deps) {
    const outputs = [];
    async function* runStage(name, stream) {
        yield { type: "stage-started", stage: name };
        let step = await stream.next();
        while (!step.done) {
            yield { type: "stage-event", stage: name, event: step.value };
            if (step.value.phase === "failed")
                throw step.value.error;
            step = await stream.next();
        }
        outputs.push({ stage: name, result: step.value });
        yield { type: "stage-finished", stage: name, result: step.value };
        return step.value;
    }
    // Stage 1: fund the ephemeral deployer from the shielded balance.
    for await (const event of runStage("fund", deps.funding.fund(deps.ephemeralAccount, deps.fundAmount))) {
        yield event;
    }
    // Stage 2: deploy from the ephemeral EOA via the direct context. E-3: the
    // deps already carry the narrow ethers shapes, so no adaptation is needed.
    const direct = new DirectContext({
        signer: deps.ephemeralWalletClient,
        provider: deps.publicClient,
        chainId: deps.chain.id,
    });
    const deployCalls = await deps.buildDeployCalls(deps.ephemeralAccount);
    for await (const event of runStage("deploy", direct.execute(deployCalls))) {
        yield event;
    }
    // Stage 3: sweep leftover gas back into the shielded balance.
    const sweep = deps.sweep ?? { reserve: 1000000000000000n }; // 0.001
    if (sweep !== false) {
        const balance = await deps.publicClient.getBalance(deps.ephemeralAccount);
        const amount = balance - sweep.reserve;
        if (amount > 0n) {
            const shieldTx = await deps.funding.buildNativeShield(amount, deps.ephemeralAccount);
            for await (const event of runStage("sweep", direct.execute([{ to: shieldTx.to, data: shieldTx.data, value: shieldTx.value }]))) {
                yield event;
            }
        }
    }
    return { stages: outputs };
}
