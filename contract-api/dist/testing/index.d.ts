import type { ContextFactory, ContractCall, ExecuteOpts, ExecutionEvent, ExecutionQuote, ExecutionResult, InteractionContext, SupportReport } from "../core/types.js";
export interface MockContextOptions {
    kind?: string;
    chainId?: number;
    supportReport?: SupportReport;
    quote?: ExecutionQuote;
    /** Events yielded per execute() run, before the result. Defaults to a
        prepared → submitted → confirmed sequence with a fake hash. */
    events?: ExecutionEvent[];
    result?: ExecutionResult;
}
/**
 * A scriptable context for consumer tests: records the calls it was asked to
 * execute and replays a configurable event stream.
 */
export declare class MockContext implements InteractionContext {
    readonly kind: string;
    readonly chainId: number;
    readonly executed: ContractCall[][];
    private readonly supportReport;
    private readonly quoteResult;
    private readonly events;
    private readonly result;
    constructor(options?: MockContextOptions);
    supports(_calls: ContractCall[]): Promise<SupportReport>;
    quote(_calls: ContractCall[]): Promise<ExecutionQuote>;
    execute(calls: ContractCall[], _opts?: ExecuteOpts): AsyncGenerator<ExecutionEvent, ExecutionResult>;
    /** Mocked funding primitive (see FundingSource / runPrivateDeploy). */
    fund(_to: string, _amount: bigint): AsyncGenerator<ExecutionEvent, ExecutionResult>;
    buildNativeShield(amount: bigint, _from: string): Promise<{
        to: "0x9999999999999999999999999999999999999999";
        data: "0x";
        value: bigint;
    }>;
}
export declare function mockContextFactory(options?: MockContextOptions): ContextFactory;
