import type { Address, ReadProvider, WriteSigner } from "../core/types.js";
import type { ContractCall, ExecutionResult, PipelineEvent, PipelineResult } from "../core/types.js";
import type { PopulatedRailgunTransaction } from "./types.js";
/**
 * Anything that can privately fund an ephemeral deployer and build a shield
 * transaction for the sweep. RailgunContext satisfies this; tests substitute
 * mocks.
 */
export interface FundingSource {
    fund(to: Address, amount: bigint, opts?: {
        onProgress?: (progress: number) => void;
    }): AsyncGenerator<import("../core/types.js").ExecutionEvent, ExecutionResult>;
    buildNativeShield(amount: bigint, fromWalletAddress: Address): Promise<PopulatedRailgunTransaction>;
}
export interface PrivateDeployDeps {
    /** Funding source: unshields native gas to the ephemeral deployer. */
    funding: FundingSource;
    /** Narrow read provider (an ethers Provider satisfies it directly). */
    publicClient: ReadProvider & {
        getBalance(address: string): Promise<bigint>;
    };
    /** A freshly generated, never-before-used account's write signer. */
    ephemeralWalletClient: WriteSigner;
    ephemeralAccount: Address;
    /** The chain id. */
    chain: {
        id: number;
    };
    /** Native amount to unshield into the ephemeral deployer. */
    fundAmount: bigint;
    /** The deployment calls, built once the deployer address is known. */
    buildDeployCalls: (deployer: Address) => Promise<ContractCall[]>;
    /**
     * Shield leftover gas back into the private balance, keeping `reserve` for
     * the sweep transaction's own gas. `false` leaves the dust (documented).
     * Default: sweep with a 0.001 native reserve.
     */
    sweep?: {
        reserve: bigint;
    } | false;
}
/**
 * The private-deployment pipeline (plan, section 3): RAILGUN funds an
 * ephemeral EOA (unlinkable via Broadcaster submission), the unchanged
 * direct/deployment flow runs from it, and leftover gas is shielded back.
 * Deployment semantics — salts, canonical addresses, gas profile — are
 * untouched; only the funding link is broken.
 */
export declare function runPrivateDeploy(deps: PrivateDeployDeps): AsyncGenerator<PipelineEvent, PipelineResult>;
