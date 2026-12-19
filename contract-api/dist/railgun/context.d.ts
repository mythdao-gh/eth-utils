import type { Address } from "../core/types.js";
import type { ContextFactory, ContractCall, ExecuteOpts, ExecutionEvent, ExecutionQuote, ExecutionResult, InteractionContext, SupportReport } from "../core/types.js";
import type { PopulatedRailgunTransaction, RailgunContextDeps } from "./types.js";
/**
 * Interactions executed against a shielded RAILGUN balance: unshield the exact
 * (fee-padded) ERC-20 spends into Relay Adapt, run the ordered calls from
 * Relay Adapt, then re-shield every declared output token — one atomic,
 * unlinkable transaction.
 *
 * Scope limits (honest blockers via supports()):
 * - every call must declare its ERC-20 flows (`tokens`) — undeclared flows are
 *   a funds-safety risk (re-shield completeness) and are refused;
 * - native `value` on calls is not supported yet (base-token unshielding is a
 *   separate SDK path);
 * - calls execute with Relay Adapt as msg.sender, so calls that authenticate
 *   msg.sender cannot be made private this way.
 */
export declare class RailgunContext implements InteractionContext {
    readonly kind = "railgun";
    readonly chainId: number;
    private readonly deps;
    constructor(deps: RailgunContextDeps);
    /** Blockers for calls the Relay Adapt path cannot safely execute. */
    supports(calls: ContractCall[]): Promise<SupportReport>;
    /**
     * Aggregate per-token spends and pad for the unshield fee: to have `amount`
     * available in Relay Adapt, unshield ceil(amount × 10000 / (10000 − feeBps)).
     */
    private buildExecutionInput;
    /**
     * Funding primitive: unshield native base token from the private balance to
     * `to` (e.g. an ephemeral deployer EOA). Proofed and submitted like any
     * other private transaction.
     */
    fund(to: Address, amount: bigint, opts?: ExecuteOpts): AsyncGenerator<ExecutionEvent, ExecutionResult>;
    /**
     * Build a base-token shield transaction (public; no proof needed) — used to
     * sweep leftover gas from an ephemeral deployer back into the private
     * balance. The returned transaction must be sent by `fromWalletAddress`.
     */
    buildNativeShield(amount: bigint, fromWalletAddress: Address): Promise<PopulatedRailgunTransaction>;
    /** Wait for + normalize a receipt from the narrow read provider (ethers shape). */
    private waitForReceipt;
    private submit;
    private depsWithDefaults;
    quote(calls: ContractCall[]): Promise<ExecutionQuote>;
    execute(calls: ContractCall[], opts?: ExecuteOpts): AsyncGenerator<ExecutionEvent, ExecutionResult>;
}
export declare const railgunContextFactory: ContextFactory;
export declare function createRailgunContext(deps: RailgunContextDeps): RailgunContext;
