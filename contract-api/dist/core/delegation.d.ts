import type { Address, Hex } from "./types.js";
export declare const NATIVE_TRANSFER_PERMISSION = "gkgo-native-transfer-v1";
export declare const MAX_NATIVE_GRANT_LIFETIME: number;
export declare const SINGLE_CALL_MODE: Hex;
export declare const ATOMIC_BATCH_MODE: Hex;
export interface DelegatedCall {
    target: Address;
    value: bigint;
    data: Hex;
}
export interface Redemption {
    context: Hex;
    calls: readonly DelegatedCall[];
}
/** Encode ERC-7710 redemption without selecting a signer or submission path. */
export declare function encodeRedemption(items: readonly Redemption[]): Hex;
export interface NativeTransferGrant {
    chainId: Hex;
    from: Address;
    to: Address;
    permission: {
        type: typeof NATIVE_TRANSFER_PERMISSION;
        isAdjustmentAllowed: boolean;
        data: {
            recipient: Address;
            allowance: Hex;
        };
    };
    rules: [{
        type: "expiry";
        data: {
            timestamp: number;
        };
    }];
}
export type GrantedNativeTransfer = NativeTransferGrant & {
    context: Hex;
    delegationManager: Address;
    dependencies: {
        factory: Address;
        factoryData: Hex;
    }[];
};
export interface NativeGrantBackend {
    readonly account: Address;
    readonly chainId: Hex;
    /** Latest chain timestamp, not a caller-controlled clock. */
    now(): Promise<number>;
    /** Verify the configured deployment and supported account implementation. */
    available(): Promise<boolean>;
    /** Resolve only after confirmation; this profile supports deployed grantors only. */
    issue(grant: Readonly<NativeTransferGrant>): Promise<{
        context: Hex;
        delegationManager: Address;
    }>;
    revoke(grant: GrantedNativeTransfer): Promise<void>;
    /** Confirm that this context has not been revoked, including an epoch revoke. */
    notRevoked(grant: GrantedNativeTransfer): Promise<boolean>;
}
export interface GrantStore {
    list(origin: string): Promise<readonly GrantedNativeTransfer[]>;
    put(origin: string, grant: GrantedNativeTransfer): Promise<void>;
    remove(origin: string, grant: GrantedNativeTransfer): Promise<void>;
}
export interface NativeGrantUi {
    /** Render the canonical request. Omit overrides to leave it unchanged. */
    approve(origin: string, grant: Readonly<NativeTransferGrant>): Promise<false | {
        allowance?: Hex;
        expiry?: number;
    }>;
    /** Confirm precisely what will be issued if it differs from the first displayed grant. */
    confirmAdjustment(origin: string, grant: Readonly<NativeTransferGrant>): Promise<boolean>;
    confirmRevocation(origin: string, grant: Readonly<GrantedNativeTransfer>): Promise<boolean>;
}
/** A connected provider session. Derive the origin from the trusted transport, not RPC params. */
export declare function nativeGrantProvider(origin: string, backend: NativeGrantBackend, ui: NativeGrantUi, store: GrantStore): ({ method, params }: {
    method: string;
    params?: unknown[];
}) => Promise<unknown>;
