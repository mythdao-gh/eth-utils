/**
 * PrivateRail: the privacy abstraction. Implementations (RAILGUN today;
 * future private systems later) expose shield/unshield/execute as GKE1
 * COMPOSABLE pieces — privacy operations become flow steps, so the
 * interpreter, display, inflated envelope, and deflators all apply
 * unchanged. A private action is never opaque bytecode in a review.
 *
 * The RAILGUN binding wraps private-coin.ts (the existing, proven path).
 */
import type { Address } from "./core/types.js";
import { type CoinCall } from "../private-coin.js";
import type { RailgunHost } from "../host-railgun.js";
/** A private execution capability over a chain. */
export interface PrivateRail {
    /** Human/system name ("RAILGUN"). */
    readonly name: string;
    /** Whether the rail is live on this chain. */
    supported(chainId: number): boolean;
    /**
     * Shield ERC-20 into the rail (the on-ramp; a PUBLIC transaction by
     * construction — privacy starts inside the pool). Returns the call.
     */
    shield(token: Address, amount: bigint): Promise<{
        to: Address;
        data: `0x${string}`;
    }>;
    /**
     * Execute calls privately (one atomic rail transaction; outputs
     * re-shielded). spends/receives declarations are mandatory (funds-safety).
     */
    execute(calls: CoinCall[], onStatus?: (message: string) => void): Promise<unknown>;
    /** Quote a private execution (gas + rail fees) without proving. */
    quote(calls: CoinCall[]): Promise<unknown>;
}
/** The RAILGUN binding over the existing private-coin machinery. */
export declare class RailgunRail implements PrivateRail {
    private host;
    readonly name = "RAILGUN";
    constructor(host: RailgunHost & {
        railgunAddress?: string;
        shieldPrivateKey?: string;
    });
    supported(chainId: number): boolean;
    shield(token: Address, amount: bigint): Promise<{
        to: import("./types.js").Address;
        data: import("./types.js").Hex;
    }>;
    execute(calls: CoinCall[], onStatus?: (message: string) => void): Promise<import("./types.js").ExecutionResult>;
    quote(calls: CoinCall[]): Promise<import("./types.js").ExecutionQuote>;
}
/** Registry: the rail for a chain, when any exists. */
export declare function railForChain(host: RailgunHost & {
    railgunAddress?: string;
    shieldPrivateKey?: string;
}): PrivateRail | null;
