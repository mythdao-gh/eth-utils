import type { Signer } from "ethers";
import type { Address, Hex, ReadProvider } from "./types.js";
import { type ArbitrarySigner } from "./signers.js";
/** The canonical on-chain kind identifier: `keccak256(name)`. */
export declare function kindId(name: string): Hex;
/**
 * Known encryption key kinds. These are *names only*: registering a verifier on
 * chain is what makes a kind's possession claims checkable. Storing/discovering
 * a key of a kind with no verifier is allowed on purpose (e.g. kinds whose
 * possession is not mechanically checkable).
 */
export declare const KNOWN_KEY_KINDS: {
    /** NIST ML-KEM-768 encapsulation key (hybrid PQ messaging). */
    readonly mlKem768: "ml-kem-768";
    /** Classical X25519 agreement key. */
    readonly x25519: "x25519";
    /** RFC 9180 HPKE recipient key (algorithm suite is the key's own concern). */
    readonly hpke: "hpke";
};
/** `bytes32(0)`: the account's default key scope. */
export declare const DEFAULT_SCOPE: Hex;
/** The registry's EIP-712 domain, as the contract constructs it. */
export declare function keyRegistryDomain(chainId: bigint | number, registry: Address): {
    name: string;
    version: string;
    chainId: number | bigint;
    verifyingContract: `0x${string}`;
};
export declare const PUBLISH_KEY_TYPES: {
    PublishKey: {
        name: string;
        type: string;
    }[];
};
export declare const REVOKE_KEY_TYPES: {
    RevokeKey: {
        name: string;
        type: string;
    }[];
};
/** `bytes32`-encode an address the way the registry stores accounts. */
export declare function accountKey(account: Address): Hex;
/** The identity of a key: `keccak256(abi.encode(kind, pubkey))`. */
export declare function keyHashOf(kind: Hex, pubkey: Hex): Hex;
/** An encryption key as the registry stores it. */
export interface RegistryKey {
    keyHash: Hex;
    account: Address;
    kind: Hex;
    pubkey: Hex;
    scope: Hex;
    supersedes: Hex;
    publishedAt: number;
    revoked: boolean;
}
export interface PublishKeyArgs {
    account: Address;
    /** Canonical kind name, e.g. `KNOWN_KEY_KINDS.mlKem768`. */
    kindName: string;
    pubkey: Hex;
    /** Traffic this key serves; omit for the account default. */
    scope?: Hex;
    /** A keyHash to retire atomically (rotation). */
    supersedes?: Hex;
    /** Authorization window; defaults to "now → +1h". */
    validAfter?: bigint;
    validBefore?: bigint;
}
export interface KeyRegistryClientOptions {
    registry: Address;
    chainId: number;
    provider: ReadProvider;
    /** Submit an account-authorized call; must return the confirmed tx hash. */
    executeAsAccount(call: {
        to: Address;
        data: Hex;
        value: 0n;
    }): Promise<Hex>;
}
export declare function keyRegistryClient(opts: KeyRegistryClientOptions): {
    /**
     * Publish an encryption key. The key's private half usually lives on
     * another device, so the account only authorizes the publication; it does
     * not prove possession (that is the kind verifier's optional job).
     */
    publish(signer: ArbitrarySigner | Signer, args: PublishKeyArgs, provider?: ReadProvider): Promise<{
        keyHash: Hex;
        txHash: Hex;
    }>;
    /** Revoke one of the account's keys (account-authorized; no key needed). */
    revoke(signer: ArbitrarySigner | Signer, account: Address, keyHash: Hex, provider?: ReadProvider): Promise<`0x${string}`>;
    /** Stop accepting new keys of this kind for the calling account. */
    disableKeyKind(kindName: string): Promise<Hex>;
    /** Whether the account currently vouches for this key. */
    isActive(account: Address, keyHash: Hex): Promise<boolean>;
    /**
     * Where to encrypt to this account, newest first. Revoked and superseded
     * keys are excluded, so `keys[0]` is always safe to use.
     *
     * Pass a `scope` to select one traffic class (e.g. a conversation, or an
     * inbox); omit it for every scope.
     */
    recipientKeys(account: Address, scope?: Hex): Promise<RegistryKey[]>;
    /** The account's whole key history (revoked included), for audits. */
    allKeys(account: Address): Promise<RegistryKey[]>;
    readKey: (account: Address, keyHash: Hex) => Promise<RegistryKey>;
};
