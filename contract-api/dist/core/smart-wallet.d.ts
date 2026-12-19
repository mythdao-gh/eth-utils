import type { Address, Hex, ReadProvider } from "./types.js";
import type { ContractCall, ExecuteOpts, ExecutionEvent, ExecutionQuote, ExecutionResult, InteractionContext, SupportReport } from "./types.js";
import { type ArbitrarySigner } from "./signers.js";
/** How the host gets an authorized wallet execution on-chain. */
export interface WalletExecutor {
    /** The digest the signer must sign to authorize this wallet execution. */
    digestFor(walletCall: {
        to: Address;
        data: Hex;
    }): Promise<Hex>;
    /** Estimate gas for the authorized execution (signature may be a dummy). */
    estimate(walletCall: {
        to: Address;
        data: Hex;
    }, signature: Hex): Promise<bigint>;
    /** Submit the authorized execution; resolves to the on-chain tx hash. */
    submit(walletCall: {
        to: Address;
        data: Hex;
    }, signature: Hex): Promise<Hex>;
}
export interface SmartWalletDeps {
    /** The contract wallet (must implement ERC-1271). */
    wallet: Address;
    /** Arbitrary signer whose signatures the wallet accepts. */
    signer: ArbitrarySigner;
    executor: WalletExecutor;
    publicClient: ReadProvider;
    chainId: number;
}
/** ERC-7821 default batch mode (callType=batch 0x01, execType=default 0x00). */
export declare const ERC7821_BATCH_MODE: Hex;
/** ERC-7821 batch executionData = abi.encode(Execution[]). */
export declare function encodeBatch7821(calls: ContractCall[]): Hex;
/** The wallet call executing the batch via the wallet's own ERC-7821 loop. */
export declare function walletExecuteBatch(wallet: Address, calls: ContractCall[]): {
    to: Address;
    data: Hex;
};
/** The wallet call executing the batch by DELEGATING to Multicall3 (our
 *  wallets' pattern; msg.sender inside the batch is the wallet). */
export declare function walletDelegateMulticall3(wallet: Address, calls: ContractCall[]): {
    to: Address;
    data: Hex;
};
declare abstract class SmartWalletBase implements InteractionContext {
    abstract readonly kind: string;
    protected readonly deps: SmartWalletDeps;
    readonly chainId: number;
    constructor(deps: SmartWalletDeps);
    supports(calls: ContractCall[]): Promise<SupportReport>;
    protected abstract batches(calls: ContractCall[]): {
        to: Address;
        data: Hex;
    }[];
    quote(calls: ContractCall[]): Promise<ExecutionQuote>;
    execute(calls: ContractCall[], opts?: ExecuteOpts): AsyncGenerator<ExecutionEvent, ExecutionResult>;
}
/** Direct mode: one authorized wallet execution per call. */
export declare class SmartWalletDirectContext extends SmartWalletBase {
    readonly kind = "smart-wallet-direct";
    protected batches(calls: ContractCall[]): {
        to: Address;
        data: Hex;
    }[];
}
/** Multicall3 mode: the whole batch in ONE authorized wallet execution.
 *  `via: "delegate"` (default — our wallets) delegates to Multicall3;
 *  `"erc7821"` uses the wallet's own batch loop. */
export declare class SmartWalletMulticall3Context extends SmartWalletBase {
    readonly kind = "smart-wallet-multicall3";
    private readonly via;
    constructor(deps: SmartWalletDeps, via?: "delegate" | "erc7821");
    protected batches(calls: ContractCall[]): {
        to: Address;
        data: Hex;
    }[];
}
export {};
