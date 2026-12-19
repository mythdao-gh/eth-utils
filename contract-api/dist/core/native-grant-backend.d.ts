import { type Provider } from "ethers";
import type { Address, Hex } from "./types.js";
import type { NativeGrantBackend } from "./delegation.js";
export interface NativeManagerOptions {
    account: Address;
    chainId: Hex;
    manager: Address;
    /** Review and pin this deployment, including implementation, account binding, and module enablement if applicable. */
    verifyDeployment(): Promise<boolean>;
    /** Existing owner-authorized wallet execution. Return the confirmed chain tx hash. */
    executeAsAccount(call: {
        to: Address;
        data: Hex;
        value: 0n;
    }): Promise<Hex>;
    provider: Pick<Provider, "getNetwork" | "getBlock" | "call" | "waitForTransaction">;
}
/** Adapter for the shared Sphinc and Safe native-transfer manager ABI. */
export declare function nativeManagerBackend(opts: NativeManagerOptions): NativeGrantBackend;
