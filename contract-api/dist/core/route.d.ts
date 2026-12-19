export interface SwapQuote {
    venue: "univ2" | "univ3" | "bridge" | "rail";
    tokenIn: string;
    tokenOut: string;
    amountIn: string;
    amountOutMin: string;
    /** The route legs as GKE1 steps (with the settle leg last). */
    steps: unknown[];
}
export interface SwapProvider {
    name: string;
    supports(chainId: number, tokenIn: string, tokenOut: string): boolean;
    /** Quote tokenIn→tokenOut and return the GKE1 steps to execute it. */
    quote(args: {
        chainId: number;
        tokenIn: string;
        tokenOut: string;
        amountIn: string;
        to: string;
    }): Promise<SwapQuote>;
}
/** UniV2-style exact-in (the launch ensureGas shape). */
export declare function uniV2Provider(router: string, weth: string): SwapProvider;
/** A bridge leg: deposit on source, await the Fill on dest (the multi-chain shape). */
export declare function bridgeLeg(args: {
    sourceChain: number;
    destChain: number;
    bridge: string;
    bridgeEth: string;
    token: string;
    amount: string;
    recipient: string;
}): unknown[];
/** The settle leg: transfer the canonical asset to the destination (cold wallet). */
export declare function settleLeg(destChain: number, destination: string, token: string, amount: string): unknown;
/** Compose a full route: [swap legs...] + [bridge legs...] + [settle]. */
export declare function composeRoute(parts: {
    swaps?: SwapQuote[];
    bridges?: unknown[] | unknown[][];
    settle: {
        destChain: number;
        destination: string;
        token: string;
        amount: string;
    };
}): unknown[];
