import type { Signer } from "ethers";
import type { Address, Hex, ReadProvider } from "./types.js";
import { type ArbitrarySigner } from "./signers.js";
/** The canonical on-chain kind identifier: `keccak256(name)`. */
export declare function kindId(name: string): Hex;
/**
 * Well-known encryption key kinds, named by the convention. These are
 * documentation and convenience only — any string is a valid kind, which is
 * what makes newly autoresearched schemes usable without a registry entry.
 */
export declare const KNOWN_KEY_KINDS: {
    /** NIST ML-KEM-768 encapsulation key (hybrid PQ messaging). */
    readonly mlKem768: "ml-kem-768.std.nist.fips.203";
    /** Classical X25519 agreement key. */
    readonly x25519: "x25519.std.rfc.7748";
    /** RFC 9180 HPKE recipient key. */
    readonly hpke: "hpke.std.rfc.9180";
};
/**
 * Build a convention-compliant kind name. Use it instead of hand-writing names
 * so the pin can never be forgotten:
 *
 * ```ts
 * kindName.ar("cell-kem", "0x41ab…")        // autoresearch at a commit
 * kindName.pub("my-scheme", "0x9f2c…")      // a published paper
 * kindName.std("ml-kem-768", "nist.fips.203")
 * ```
 */
export declare const kindName: {
    /** `<scheme>.std.<pin>` — the pin names the exact standard revision. */
    readonly std: (scheme: string, pin: string) => string;
    /** `<scheme>.pub.<hash>` — the hash names the published paper. */
    readonly pub: (scheme: string, hash: string) => string;
    /** `<scheme>-ar.<commit>` — the commit names the autoresearched revision. */
    readonly ar: (scheme: string, commit: string) => string;
};
/** `bytes32(0)`: the account's default key scope. */
export declare const DEFAULT_SCOPE: Hex;
/** The registry's EIP-712 domain, as AuthCore constructs it. */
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
/** The identity of a key: `keccak256(abi.encode(kindId, pubkey))`. */
export declare function keyHashOf(kind: Hex, pubkey: Hex): Hex;
/** An encryption key as the registry stores it. */
export interface RegistryKey {
    keyHash: Hex;
    account: Address;
    kindId: Hex;
    pubkey: Hex;
    scope: Hex;
    supersedes: Hex;
    publishedAt: number;
    revoked: boolean;
}
export interface PublishKeyArgs {
    /** Canonical kind name (use `kindName.std/pub/ar`), e.g. `KNOWN_KEY_KINDS.mlKem768`. */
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
     * Publish an encryption key for the signer's own account.
     *
     * The key's private half usually lives somewhere else (another device, or a
     * peer), so the account only authorizes the publication — it does not and
     * cannot prove possession.
     */
    publish(signer: ArbitrarySigner | Signer, args: PublishKeyArgs, provider?: ReadProvider): Promise<{
        keyHash: Hex;
        txHash: Hex;
    }>;
    /** Revoke one of the signer's keys (account-authorized; no key material needed). */
    revoke(signer: ArbitrarySigner | Signer, keyHash: Hex, provider?: ReadProvider): Promise<Hex>;
    /** Whether the account currently vouches for this key. */
    isActive(account: Address, keyHash: Hex): Promise<boolean>;
    /**
     * Where to encrypt to this account, newest first. Revoked and superseded
     * keys are excluded, so `keys[0]` is always safe to use.
     *
     * Pass a `scope` to select one traffic class (a conversation, an inbox);
     * omit it for every scope.
     */
    recipientKeys(account: Address, scope?: Hex): Promise<RegistryKey[]>;
    /** The account's whole key history (revoked included), for audits. */
    allKeys(account: Address): Promise<RegistryKey[]>;
    readKey: (account: Address, keyHash: Hex) => Promise<RegistryKey>;
};
