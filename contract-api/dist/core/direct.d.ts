import type { ContractCall, ContextFactory, ExecuteOpts, ExecutionEvent, ExecutionQuote, ExecutionResult, InteractionContext, ReadProvider, SupportReport, WriteSigner } from "./types.js";
export interface DirectContextDeps {
    /** The connected signer (an ethers `Signer` satisfies this). */
    signer: WriteSigner;
    provider?: ReadProvider;
    chainId: number;
}
/**
 * The baseline context: the connected wallet signs and sends each call
 * directly. Identity and funding source are fully public.
 */
export declare class DirectContext implements InteractionContext {
    readonly kind = "direct";
    readonly chainId: number;
    private readonly signer;
    private readonly provider?;
    constructor(deps: DirectContextDeps);
    supports(_calls: ContractCall[]): Promise<SupportReport>;
    quote(calls: ContractCall[]): Promise<ExecutionQuote>;
    execute(calls: ContractCall[], _opts?: ExecuteOpts): AsyncGenerator<ExecutionEvent, ExecutionResult>;
}
export declare const directContextFactory: ContextFactory;
export declare function createDirectContext(deps: DirectContextDeps): DirectContext;
