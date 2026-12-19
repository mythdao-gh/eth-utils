/**
 * KeyRegistry client: publish, discover, and revoke an account's *encryption*
 * public keys (the on-chain half of an addressable PKI).
 *
 * The registry is **permissionless**: no admin, no verifier registry, no kind
 * allowlist. Only the account itself may publish for itself or revoke its own
 * keys, and authorization reuses the stack's existing contract-signature path
 * (AuthCore: ecrecover for EOAs, ERC-1271 for smart accounts) — so an EOA, a
 * Sphinc SLH-DSA wallet, and a Safe all authorize identically.
 *
 * Key kinds are **convention, not registration**. The on-chain id is
 * `keccak256(name)`, and the name carries its provenance plus an exact pin:
 *
 * | Origin            | Suffix        | Example                        |
 * | ----------------- | ------------- | ------------------------------ |
 * | a standard        | `.std.<hash>` | `ml-kem-768.std.nist.fips.203` |
 * | a published paper | `.pub.<hash>` | `my-scheme.pub.0x9f2c…`        |
 * | autoresearch      | `.ar.<commit>`| `cell-kem-ar.0x41ab…`          |
 *
 * Because the pin is part of the name, two tools that follow the convention
 * derive the same id without sharing a registry. The registry itself never
 * parses the name — a consumer that cares verifies the pin.
 */
import { AbiCoder, Interface, TypedDataEncoder, hexlify, keccak256, randomBytes, toUtf8Bytes } from "ethers";
import { signAndVerify } from "./signers.js";
/** The canonical on-chain kind identifier: `keccak256(name)`. */
export function kindId(name) {
    return keccak256(toUtf8Bytes(name));
}
/**
 * Well-known encryption key kinds, named by the convention. These are
 * documentation and convenience only — any string is a valid kind, which is
 * what makes newly autoresearched schemes usable without a registry entry.
 */
export const KNOWN_KEY_KINDS = {
    /** NIST ML-KEM-768 encapsulation key (hybrid PQ messaging). */
    mlKem768: "ml-kem-768.std.nist.fips.203",
    /** Classical X25519 agreement key. */
    x25519: "x25519.std.rfc.7748",
    /** RFC 9180 HPKE recipient key. */
    hpke: "hpke.std.rfc.9180",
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
export const kindName = {
    /** `<scheme>.std.<pin>` — the pin names the exact standard revision. */
    std: (scheme, pin) => `${scheme}.std.${pin}`,
    /** `<scheme>.pub.<hash>` — the hash names the published paper. */
    pub: (scheme, hash) => `${scheme}.pub.${hash}`,
    /** `<scheme>-ar.<commit>` — the commit names the autoresearched revision. */
    ar: (scheme, commit) => `${scheme}-ar.${commit}`,
};
/** `bytes32(0)`: the account's default key scope. */
export const DEFAULT_SCOPE = `0x${"00".repeat(32)}`;
const ZERO32 = `0x${"00".repeat(32)}`;
const REGISTRY_ABI = new Interface([
    "function publishKey(bytes32 kindId,bytes pubkey,bytes32 scope,bytes32 supersedes,uint256 validAfter,uint256 validBefore,bytes32 nonce,bytes sig) returns (bytes32)",
    "function revokeKey(bytes32 keyHash,uint256 validAfter,uint256 validBefore,bytes32 nonce,bytes sig)",
    "function keyIdOf(bytes32 kindId,bytes pubkey) view returns (bytes32)",
    "function kindIdOf(string name) pure returns (bytes32)",
    "function keyOf(address account,bytes32 keyHash) view returns ((bytes pubkey,bytes32 kindId,bytes32 scope,bytes32 supersedes,uint64 publishedAt,bool revoked))",
    "function keysOf(address account) view returns (bytes32[])",
    "function isActiveKey(address account,bytes32 keyHash) view returns (bool)",
    "function recipientKeys(address account,bytes32 scope) view returns (bytes32[])",
    "function domainSeparator() view returns (bytes32)",
    "event KeyPublished(bytes32 indexed account,bytes32 indexed kindId,bytes32 indexed keyHash,bytes32 scope,bytes32 supersedes)",
    "event KeyRevoked(bytes32 indexed account,bytes32 indexed kindId,bytes32 indexed keyHash)",
]);
/** The registry's EIP-712 domain, as AuthCore constructs it. */
export function keyRegistryDomain(chainId, registry) {
    return { name: "KeyRegistry", version: "1", chainId, verifyingContract: registry };
}
export const PUBLISH_KEY_TYPES = {
    PublishKey: [
        { name: "account", type: "bytes32" },
        { name: "keyHash", type: "bytes32" },
        { name: "kindId", type: "bytes32" },
        { name: "scope", type: "bytes32" },
        { name: "supersedes", type: "bytes32" },
        { name: "validAfter", type: "uint256" },
        { name: "validBefore", type: "uint256" },
        { name: "nonce", type: "bytes32" },
    ],
};
export const REVOKE_KEY_TYPES = {
    RevokeKey: [
        { name: "account", type: "bytes32" },
        { name: "keyHash", type: "bytes32" },
        { name: "validAfter", type: "uint256" },
        { name: "validBefore", type: "uint256" },
        { name: "nonce", type: "bytes32" },
    ],
};
/** `bytes32`-encode an address the way the registry stores accounts. */
export function accountKey(account) {
    return `0x${"00".repeat(12)}${account.slice(2).toLowerCase()}`;
}
/** The identity of a key: `keccak256(abi.encode(kindId, pubkey))`. */
export function keyHashOf(kind, pubkey) {
    return keccak256(AbiCoder.defaultAbiCoder().encode(["bytes32", "bytes"], [kind, pubkey]));
}
/** The account a signer speaks for: `address` (contract wallet) or `getAddress()` (EOA). */
async function signerAddress(signer) {
    const a = signer;
    if (typeof a.address === "string")
        return a.address;
    return (await signer.getAddress());
}
function randomNonce() {
    return hexlify(randomBytes(32));
}
function digest(domain, types, value) {
    return TypedDataEncoder.hash(domain, types, value);
}
/**
 * Sign an EIP-712 authorization. EOAs sign typed data; contract wallets
 * (ArbitrarySigner) sign the digest and are preflighted against ERC-1271.
 */
async function authorize(signer, domain, types, value, provider) {
    const s = signer;
    if (typeof s.signTypedData === "function") {
        return (await s.signTypedData(domain, types, value));
    }
    const d = digest(domain, types, value);
    if (provider)
        return signAndVerify(signer, d, provider);
    return signer.sign(d);
}
export function keyRegistryClient(opts) {
    const domain = keyRegistryDomain(opts.chainId, opts.registry);
    async function call(name, args) {
        return REGISTRY_ABI.decodeFunctionResult(name, await opts.provider.call({
            to: opts.registry,
            data: REGISTRY_ABI.encodeFunctionData(name, args),
        }));
    }
    async function readKey(account, keyHash) {
        const [k] = (await call("keyOf", [account, keyHash]));
        return {
            keyHash,
            account,
            kindId: k.kindId,
            pubkey: k.pubkey,
            scope: k.scope,
            supersedes: k.supersedes,
            publishedAt: Number(k.publishedAt),
            revoked: k.revoked,
        };
    }
    return {
        /**
         * Publish an encryption key for the signer's own account.
         *
         * The key's private half usually lives somewhere else (another device, or a
         * peer), so the account only authorizes the publication — it does not and
         * cannot prove possession.
         */
        async publish(signer, args, provider) {
            const account = await signerAddress(signer);
            const kind = kindId(args.kindName);
            const scope = args.scope ?? DEFAULT_SCOPE;
            const supersedes = args.supersedes ?? ZERO32;
            const now = BigInt(Math.floor(Date.now() / 1000));
            const validAfter = args.validAfter ?? now - 60n;
            const validBefore = args.validBefore ?? now + 3600n;
            const nonce = randomNonce();
            const keyHash = keyHashOf(kind, args.pubkey);
            const sig = await authorize(signer, domain, PUBLISH_KEY_TYPES, { account: accountKey(account), keyHash, kindId: kind, scope, supersedes, validAfter, validBefore, nonce }, provider);
            const data = REGISTRY_ABI.encodeFunctionData("publishKey", [
                kind, args.pubkey, scope, supersedes, validAfter, validBefore, nonce, sig,
            ]);
            const txHash = await opts.executeAsAccount({ to: opts.registry, data, value: 0n });
            return { keyHash, txHash };
        },
        /** Revoke one of the signer's keys (account-authorized; no key material needed). */
        async revoke(signer, keyHash, provider) {
            const account = await signerAddress(signer);
            const now = BigInt(Math.floor(Date.now() / 1000));
            const validAfter = now - 60n;
            const validBefore = now + 3600n;
            const nonce = randomNonce();
            const sig = await authorize(signer, domain, REVOKE_KEY_TYPES, { account: accountKey(account), keyHash, validAfter, validBefore, nonce }, provider);
            const data = REGISTRY_ABI.encodeFunctionData("revokeKey", [keyHash, validAfter, validBefore, nonce, sig]);
            return opts.executeAsAccount({ to: opts.registry, data, value: 0n });
        },
        /** Whether the account currently vouches for this key. */
        async isActive(account, keyHash) {
            const [active] = await call("isActiveKey", [account, keyHash]);
            return Boolean(active);
        },
        /**
         * Where to encrypt to this account, newest first. Revoked and superseded
         * keys are excluded, so `keys[0]` is always safe to use.
         *
         * Pass a `scope` to select one traffic class (a conversation, an inbox);
         * omit it for every scope.
         */
        async recipientKeys(account, scope = DEFAULT_SCOPE) {
            const [hashes] = (await call("recipientKeys", [account, scope]));
            return Promise.all(hashes.map((h) => readKey(account, h)));
        },
        /** The account's whole key history (revoked included), for audits. */
        async allKeys(account) {
            const [hashes] = (await call("keysOf", [account]));
            return Promise.all(hashes.map((h) => readKey(account, h)));
        },
        readKey,
    };
}
