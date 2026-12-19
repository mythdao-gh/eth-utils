/**
 * Shared RAILGUN plumbing for the deploy panels (master plan §6.5 / T-2.4):
 * a framework-free port of sc's railgun-session.ts + privacy.ts so the
 * refuje console and the sphinc-wallet/autolift panels all share one
 * implementation.
 *
 * The host seam is deliberately tiny — the connected wallet is represented by
 * a raw EIP-1193 provider (ethers wraps it for signing/calls), and the ephemeral
 * deployer is injected by the app (any ethers-compatible identity):
 *
 *   const funding = await bootstrapRailgunFunding({ chainId, rpcUrl, provider, account, feeTokenAddress });
 *   await deployPrivately(
 *     { funding, publicClient: createPublicClient(...) },
 *     { fundAmount: ..., ephemeral: { address, sendTransaction }, deploy: (deployer) => ... },
 *   );
 *
 * Heavy, Node-oriented modules (@railgun-community/wallet, engine, level-js,
 * localforage) load lazily and only when privacy mode actually runs.
 */
import { JsonRpcProvider } from "ethers";
import type { Address, Hex, WriteSigner } from "./core/types.js";
import type { RailgunReadProvider } from "./railgun/types.js";
/** Raw EIP-1193 request shape (what window.ethereum exposes). */
export interface EIP1193Provider {
    request(args: {
        method: string;
        params?: unknown[] | Record<string, unknown>;
    }): Promise<unknown>;
    /** Wallet event subscription (injected providers implement these). */
    on?(event: string, listener: (...args: any[]) => void): void;
    removeListener?(event: string, listener: (...args: any[]) => void): void;
}
import { createRailgunContext, createRailgunSdk, type BroadcasterSelection, type FundingSource } from "@mythdao/contract-api/railgun";
import type { ContractCall, ExecutionEvent, ExecutionQuote, ExecutionResult } from "@mythdao/contract-api";
/** Chains where private (RAILGUN) execution is offered (re-exported for UI gating). */
export { RAILGUN_CHAIN_IDS } from "@mythdao/contract-api/railgun";
export declare function isPrivacySupported(chainId: number | undefined): boolean;
/**
 * The railgun read provider over the host's RPC. An ethers `JsonRpcProvider`
 * satisfies `RailgunReadProvider` structurally (getFeeData returns the EIP-1559
 * FeeData fields, waitForTransaction returns hash/status/blockNumber,
 * getBalance) — no wrapper needed.
 */
export declare function railgunReadProviderFor(host: {
    rpcUrl: string;
    chainId: number;
}): RailgunReadProvider;
/** ethers read provider for the host's own calls. */
export declare function ethersReadProvider(host: {
    rpcUrl: string;
    chainId: number;
}): JsonRpcProvider;
/** ethers signer over the host's EIP-1193 provider (signMessage + sendTransaction). */
export declare function ethersHostSigner(host: RailgunHost): Promise<WriteSigner & {
    signMessage(message: string): Promise<string>;
}>;
/** Anything that can send a transaction from the ephemeral deployer identity. */
export interface EphemeralDeployer {
    address: Address;
    sendTransaction(tx: {
        to: Address;
        data: Hex;
        value?: bigint;
    }): Promise<Hex>;
}
export interface RailgunHost {
    chainId: number;
    /** The app's configured RPC URL for the chain (provider load + public calls). */
    rpcUrl: string;
    /** The connected wallet's raw EIP-1193 provider (signs derivation + self-submits). */
    provider: EIP1193Provider;
    /** The connected account. */
    account: Address;
    /** ERC-20 the broadcaster fee is paid in (the chain's wrapped base token);
     *  enables anonymous broadcaster-submitted funding. */
    feeTokenAddress?: Address;
    onStatus?: (message: string) => void;
}
export interface RailgunSession {
    sdk: ReturnType<typeof createRailgunSdk>;
    railgunAddress: string;
    /** Derived shield key (public shield transactions are signed by this key's
     *  owner — the host wallet). Needed for the ERC-20 shield on-ramp. */
    shieldPrivateKey: string;
    chainId: number;
    unshieldFeeBps: bigint;
    selfSubmit: (tx: {
        to: Address;
        data: Hex;
        value?: bigint;
    }) => Promise<Hex>;
    /** Build the execution context, optionally with a broadcaster selection. */
    contextWith: (broadcaster?: BroadcasterSelection) => ReturnType<typeof createRailgunContext>;
}
/**
 * The broadcaster fee for a transaction: the broadcaster's per-gas token rate
 * times the estimated gas, via the wallet SDK's fee calculator.
 */
export declare function calculateBroadcasterFee(opts: {
    feeTokenAddress: Address;
    feePerUnitGas: bigint;
    gasEstimate: bigint;
    /** The railgun read provider (an ethers Provider satisfies it directly). */
    publicClient: RailgunReadProvider;
}): Promise<bigint>;
/**
 * Funding-source view of the session (private-deploy pipeline).
 *
 * With a fee token configured, funding selects a Broadcaster and the unshield
 * is submitted over Waku — the connected wallet never signs, so the
 * wallet→ephemeral-deployer link disappears from the chain. Without one (or
 * when no broadcaster is available for the fee token), it falls back to a
 * self-signed submission and the submitter is visible on-chain.
 */
export declare function bootstrapRailgunFunding(host: RailgunHost): Promise<FundingSource>;
/** Bootstrap the engine + wallet session directly (runtime coin interactions
 *  that need the 0zk address / shield key, not just a funding context). */
export declare function bootstrapRailgunSession(host: RailgunHost): Promise<RailgunSession>;
export interface PrivateDeploymentOpts {
    /** Native gas to unshield into the ephemeral deployer. */
    fundAmount: bigint;
    /** The ephemeral deployer identity (app-provided; ethers-compatible). */
    ephemeral: EphemeralDeployer;
    /**
     * Runs the app's deployment flow with the ephemeral deployer installed as
     * the active signer. Must return once the deployment is complete.
     */
    deploy: (deployer: Address) => Promise<void>;
}
export interface PrivateDeploymentCtx {
    funding: FundingSource;
    /** The railgun read provider (an ethers Provider satisfies it directly). */
    publicClient: RailgunReadProvider;
}
/**
 * Private deployment: RAILGUN funds an ephemeral EOA, the app's unchanged
 * deployment flow runs from it, leftover gas is shielded back. Deployment
 * semantics (salts, canonical addresses) are untouched — only the funding
 * link is broken.
 */
export declare function deployPrivately(ctx: PrivateDeploymentCtx, opts: PrivateDeploymentOpts, onStage?: (stage: string, phase: string) => void): Promise<void>;
/** e2e hook: apps call resolveRailgunFunding, which defers to this when set. */
export type RailgunFundingHook = () => Promise<FundingSource>;
declare global {
    interface Window {
        /** Test hook: e2e injects a funding stand-in here. */
        __contractApiFunding?: RailgunFundingHook;
    }
}
/**
 * Resolve the RAILGUN funding source for a private deployment: the e2e mock
 * hook wins when present, otherwise the real engine bootstrap (lazy — the zk
 * stack only loads on first use).
 */
export declare function resolveRailgunFunding(host: RailgunHost): Promise<FundingSource>;
/**
 * The full runtime context for coin interactions (quote + execute), e2e
 * hookable the same way. FundingSource is the narrow deploy-time surface; this
 * is the full one.
 */
export type RailgunRuntimeContext = FundingSource & {
    quote: (calls: ContractCall[]) => Promise<ExecutionQuote>;
    execute: (calls: ContractCall[], opts?: {
        onProgress?: (progress: number) => void;
    }) => AsyncGenerator<ExecutionEvent, ExecutionResult>;
};
export declare function resolveRailgunContext(host: RailgunHost): Promise<RailgunRuntimeContext>;
