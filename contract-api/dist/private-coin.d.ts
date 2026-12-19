/**
 * Runtime coin interactions over RAILGUN (the generalization of
 * private-deploy.ts's deploy-time funding): unshield exact spends into Relay
 * Adapt, run the dApp's calls atomically, re-shield every declared output — one
 * transaction, submitted via a broadcaster (unlinkable) or self-signed.
 *
 * Every dApp (markets, refuje, autolift, …) routes runtime coin movements
 * through this module so privacy is a per-interaction choice, not a per-app
 * feature:
 *
 *   await runCoinsPrivately(host, [
 *     { to: token, data: approveCall, spends: [] },
 *     { to: event, data: depositCall,
 *       spends: [{ token: underlying, amount }], receives: [outcomeToken] },
 *   ]);
 *
 * `spends`/`receives` declarations are mandatory — they drive the exact
 * unshield and the complete re-shield (undeclared flows are refused by the
 * context as a funds-safety measure). Calls execute with Relay Adapt as
 * msg.sender: tokens a call produces land in Relay Adapt and are re-shielded,
 * so positions obtained this way live in the user's shielded balance, not on
 * their public address.
 */
import type { Address, Hex } from "./core/types.js";
import type { ExecutionQuote, ExecutionResult } from "@mythdao/contract-api";
import { isPrivacySupported, type RailgunHost } from "./host-railgun.js";
export { isPrivacySupported };
export interface CoinCall {
    to: Address;
    data: Hex;
    /** ERC-20s this call pulls out of Relay Adapt (must be unshielded exactly). */
    spends?: {
        token: Address;
        amount: bigint;
    }[];
    /** Every ERC-20 this call can leave in Relay Adapt (re-shielded afterwards). */
    receives?: Address[];
}
/**
 * Quote a private execution (gas + RAILGUN context fees) without proving.
 * Throws when privacy is unsupported on the chain or a call is undeclared.
 */
export declare function quoteCoinsPrivately(host: RailgunHost, calls: CoinCall[]): Promise<ExecutionQuote>;
/**
 * Run coin interactions privately: one atomic RAILGUN transaction executing
 * the calls in order, outputs re-shielded to the user's 0zk address. Returns
 * the execution result (tx hashes); progress phases stream to onStatus.
 */
export declare function runCoinsPrivately(host: RailgunHost, calls: CoinCall[], onStatus?: (message: string) => void): Promise<ExecutionResult>;
/**
 * Shield ERC-20 into the user's RAILGUN balance (the on-ramp for private
 * interactions). Shielding is a public transaction by construction — privacy
 * starts inside the shielded pool — so the connected wallet signs directly.
 */
export declare function shieldErc20(host: RailgunHost & {
    railgunAddress: string;
    shieldPrivateKey: string;
}, token: Address, amount: bigint): Promise<{
    to: Address;
    data: Hex;
}>;
