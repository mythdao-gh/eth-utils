import type { Address, ContextFactory, ContractCall, ExecuteOpts, ExecutionEvent, ExecutionQuote, ExecutionResult, InteractionContext, ReadProvider, SupportReport, WriteSigner } from "./types.js";
/** Canonical Multicall3 deployment (same address on every EVM chain). The typed
 *  dispatch is GENERATED (dispatch/multicall3.ts) — smart wallets delegate to it. */
export { multicall3 } from "./dispatch/multicall3.js";
export declare const MULTICALL3_ADDRESS: Address;
export interface MulticallContextDeps {
    /** The connected signer (an ethers `Signer` satisfies this). */
    signer: WriteSigner;
    provider?: ReadProvider;
    chainId: number;
    /** Override for chains with a non-canonical Multicall3. */
    multicallAddress?: Address;
}
/**
 * Extensibility proof: calls execute atomically from the Multicall3 contract —
 * a "special context" distinct from both direct signing and RAILGUN. One
 * transaction runs the whole batch; any failure reverts all of it.
 */
export declare class MulticallContext implements InteractionContext {
    readonly kind = "multicall";
    readonly chainId: number;
    private readonly deps;
    constructor(deps: MulticallContextDeps);
    supports(calls: ContractCall[]): Promise<SupportReport>;
    private multicallAddress;
    private encodeBatch;
    quote(calls: ContractCall[]): Promise<ExecutionQuote>;
    execute(calls: ContractCall[], _opts?: ExecuteOpts): AsyncGenerator<ExecutionEvent, ExecutionResult>;
}
export declare const multicallContextFactory: ContextFactory;
export declare function createMulticallContext(deps: MulticallContextDeps): MulticallContext;
