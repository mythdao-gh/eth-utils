/** UniV2-style exact-in (the launch ensureGas shape). */
export function uniV2Provider(router, weth) {
    return {
        name: "univ2",
        supports: () => true,
        quote: async ({ tokenIn, amountIn, to }) => ({
            venue: "univ2", tokenIn, tokenOut: "native", amountIn, amountOutMin: "0",
            steps: [
                { kind: "call", to: tokenIn, data: { $abi: "approve(address,uint256)", args: [router, amountIn] } },
                { kind: "call", to: router, data: { $abi: "swapExactTokensForETH(uint256,uint256,address[],address,uint256)", args: [amountIn, "0", [tokenIn, weth], to, "<deadline:600>"] } },
            ],
        }),
    };
}
/** A bridge leg: deposit on source, await the Fill on dest (the multi-chain shape). */
export function bridgeLeg(args) {
    return [
        { kind: "call", chain: args.sourceChain, to: args.bridge, data: { $abi: "deposit(address,uint256,address)", args: [args.token, args.amount, args.recipient] } },
        { kind: "await", chain: args.destChain, event: { emitter: args.bridgeEth, topic0: "Filled(bytes32)", match: {} }, timeout: 600 },
    ];
}
/** The settle leg: transfer the canonical asset to the destination (cold wallet). */
export function settleLeg(destChain, destination, token, amount) {
    return { kind: "call", chain: destChain, to: token, data: { $abi: "transfer(address,uint256)", args: [destination, amount] } };
}
/** Compose a full route: [swap legs...] + [bridge legs...] + [settle]. */
export function composeRoute(parts) {
    const steps = [];
    for (const q of parts.swaps ?? [])
        steps.push(...q.steps);
    for (const b of parts.bridges ?? []) {
        // accept either a single leg object or an array of legs
        if (Array.isArray(b))
            steps.push(...b);
        else
            steps.push(b);
    }
    steps.push(settleLeg(parts.settle.destChain, parts.settle.destination, parts.settle.token, parts.settle.amount));
    return steps;
}
