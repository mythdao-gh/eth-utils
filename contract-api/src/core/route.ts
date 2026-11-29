// Donation/asset ROUTING: a route is a GKE1 flow of swap/bridge/settle
// legs terminating at a destination (e.g. a cold wallet on Ethereum).
// The SwapProvider interface covers the venues the worker's funding.ts
// needs (UniV2 exact-in, UniV3 router+quoter, CCTP bridge) plus the
// private rail; quote→steps keeps privacy reviewable (GKE1).
export interface SwapQuote {
  venue: "univ2" | "univ3" | "bridge" | "rail";
  tokenIn: string; tokenOut: string; amountIn: string; amountOutMin: string;
  /** The route legs as GKE1 steps (with the settle leg last). */
  steps: unknown[]; // GKE1 FlowStep[] (typed loosely to avoid a circular import)
}

export interface SwapProvider {
  name: string;
  supports(chainId: number, tokenIn: string, tokenOut: string): boolean;
  /** Quote tokenIn→tokenOut and return the GKE1 steps to execute it. */
  quote(args: { chainId: number; tokenIn: string; tokenOut: string; amountIn: string; to: string }): Promise<SwapQuote>;
}

/** UniV2-style exact-in (the launch ensureGas shape). */
export function uniV2Provider(router: string, weth: string): SwapProvider {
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
export function bridgeLeg(args: { sourceChain: number; destChain: number; bridge: string; bridgeEth: string; token: string; amount: string; recipient: string }): unknown[] {
  return [
    { kind: "call", chain: args.sourceChain, to: args.bridge, data: { $abi: "deposit(address,uint256,address)", args: [args.token, args.amount, args.recipient] } },
    { kind: "await", chain: args.destChain, event: { emitter: args.bridgeEth, topic0: "Filled(bytes32)", match: {} }, timeout: 600 },
  ];
}

/** The settle leg: transfer the canonical asset to the destination (cold wallet). */
export function settleLeg(destChain: number, destination: string, token: string, amount: string): unknown {
  return { kind: "call", chain: destChain, to: token, data: { $abi: "transfer(address,uint256)", args: [destination, amount] } };
}

/** Compose a full route: [swap legs...] + [bridge legs...] + [settle]. */
export function composeRoute(parts: { swaps?: SwapQuote[]; bridges?: unknown[] | unknown[][]; settle: { destChain: number; destination: string; token: string; amount: string } }): unknown[] {
  const steps: unknown[] = [];
  for (const q of parts.swaps ?? []) steps.push(...(q.steps as unknown[]));
  for (const b of parts.bridges ?? []) {
    // accept either a single leg object or an array of legs
    if (Array.isArray(b)) steps.push(...(b as unknown[]));
    else steps.push(b);
  }
  steps.push(settleLeg(parts.settle.destChain, parts.settle.destination, parts.settle.token, parts.settle.amount));
  return steps;
}
