/**
 * KeyRegistry client: publish, discover, and revoke an account's *encryption*
 * public keys (the on-chain half of an addressable PKI).
 *
 * Authorization reuses the stack's existing contract-signature path: publishing
 * is an AuthCore authorization, so an EOA, a Sphinc SLH-DSA wallet, and a Safe
 * all authorize identically (ecrecover vs ERC-1271) with no per-key-type
 * signature handling here.
 *
 * Key kinds are pluggable and identified by `keccak256(kind)`. A kind's bytes
 * are opaque to this client — only the kind's on-chain verifier interprets them.
 */
import { AbiCoder, Interface, TypedDataEncoder, getAddress, hexlify, keccak256, randomBytes, toUtf8Bytes } from "ethers";
import { signAndVerify } from "./signers.js";
/** The canonical on-chain kind identifier: `keccak256(name)`. */
export function kindId(name) {
    return keccak256(toUtf8Bytes(name));
}
/**
 * Known encryption key kinds. These are *names only*: registering a verifier on
 * chain is what makes a kind's possession claims checkable. Storing/discovering
 * a key of a kind with no verifier is allowed on purpose (e.g. kinds whose
 * possession is not mechanically checkable).
 */
export const KNOWN_KEY_KINDS = {
    /** NIST ML-KEM-768 encapsulation key (hybrid PQ messaging). */
    mlKem768: "ml-kem-768",
    /** Classical X25519 agreement key. */
    x25519: "x25519",
    /** RFC 9180 HPKE recipient key (algorithm suite is the key's own concern). */
    hpke: "hpke",
};
/** `bytes32(0)`: the account's default key scope. */
export const DEFAULT_SCOPE = `0x${"00".repeat(32)}`;
const REGISTRY_ABI = new Interface([
    "function publishKey(address account,bytes32 kind,bytes pubkey,bytes32 scope,bytes32 supersedes,uint256 validAfter,uint256 validBefore,bytes32 nonce,bytes sig) returns (bytes32)",
    "function revokeKey(address account,bytes32 keyHash,uint256 validAfter,uint256 validBefore,bytes32 nonce,bytes sig)",
    "function disableKeyKind(bytes32 kind)",
    "function keyIdOf(bytes32 kind,bytes pubkey) view returns (bytes32)",
    "function keyOf(address account,bytes32 keyHash) view returns ((bytes pubkey,bytes32 kind,bytes32 scope,bytes32 supersedes,uint64 publishedAt,bool revoked))",
    "function keysOf(address account) view returns (bytes32[])",
    "function isActiveKey(address account,bytes32 keyHash) view returns (bool)",
    "function recipientKeys(address account,bytes32 scope) view returns (bytes32[])",
    "function kindId(string name) pure returns (bytes32)",
    "function domainSeparator() view returns (bytes32)",
    "event KeyPublished(bytes32 indexed account,bytes32 indexed kind,bytes32 indexed keyHash,bytes32 scope,bytes32 supersedes)",
    "event KeyRevoked(bytes32 indexed account,bytes32 indexed kind,bytes32 indexed keyHash)",
]);
/** The registry's EIP-712 domain, as the contract constructs it. */
export function keyRegistryDomain(chainId, registry) {
    return { name: "KeyRegistry", version: "1", chainId, verifyingContract: registry };
}
export const PUBLISH_KEY_TYPES = {
    PublishKey: [
        { name: "account", type: "bytes32" },
        { name: "keyHash", type: "bytes32" },
        { name: "kind", type: "bytes32" },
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
    return `0x${"00".repeat(12)}${getAddress(account).slice(2).toLowerCase()}`;
}
/** The identity of a key: `keccak256(abi.encode(kind, pubkey))`. */
export function keyHashOf(kind, pubkey) {
    // Exactly what KeyRegistry.keyIdOf computes: keccak256(abi.encode(kind, pubkey)).
    return keccak256(AbiCoder.defaultAbiCoder().encode(["bytes32", "bytes"], [kind, pubkey]));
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
    async function readKey(account, keyHash) {
        const result = REGISTRY_ABI.decodeFunctionResult("keyOf", await opts.provider.call({
            to: opts.registry,
            data: REGISTRY_ABI.encodeFunctionData("keyOf", [accountKey(account), keyHash]),
        }));
        const k = result[0];
        return {
            keyHash,
            account,
            kind: k.kind,
            pubkey: k.pubkey,
            scope: k.scope,
            supersedes: k.supersedes,
            publishedAt: Number(k.publishedAt),
            revoked: k.revoked,
        };
    }
    return {
        /**
         * Publish an encryption key. The key's private half usually lives on
         * another device, so the account only authorizes the publication; it does
         * not prove possession (that is the kind verifier's optional job).
         */
        async publish(signer, args, provider) {
            const account = getAddress(args.account);
            const kind = kindId(args.kindName);
            const scope = args.scope ?? DEFAULT_SCOPE;
            const supersedes = args.supersedes ?? `0x${"00".repeat(32)}`;
            const now = BigInt(Math.floor(Date.now() / 1000));
            const validAfter = args.validAfter ?? now - 60n;
            const validBefore = args.validBefore ?? now + 3600n;
            const nonce = randomNonce();
            const keyHash = keyHashOf(kind, args.pubkey);
            const sig = await authorize(signer, domain, PUBLISH_KEY_TYPES, {
                account: accountKey(account),
                keyHash,
                kind,
                supersedes,
                validAfter,
                validBefore,
                nonce,
            }, provider);
            const data = REGISTRY_ABI.encodeFunctionData("publishKey", [
                account, kind, args.pubkey, scope, supersedes, validAfter, validBefore, nonce, sig,
            ]);
            const txHash = await opts.executeAsAccount({ to: opts.registry, data, value: 0n });
            return { keyHash, txHash };
        },
        /** Revoke one of the account's keys (account-authorized; no key needed). */
        async revoke(signer, account, keyHash, provider) {
            const now = BigInt(Math.floor(Date.now() / 1000));
            const validAfter = now - 60n;
            const validBefore = now + 3600n;
            const nonce = randomNonce();
            const sig = await authorize(signer, domain, REVOKE_KEY_TYPES, { account: accountKey(account), keyHash, validAfter, validBefore, nonce }, provider);
            const data = REGISTRY_ABI.encodeFunctionData("revokeKey", [
                account, keyHash, validAfter, validBefore, nonce, sig,
            ]);
            return opts.executeAsAccount({ to: opts.registry, data, value: 0n });
        },
        /** Stop accepting new keys of this kind for the calling account. */
        async disableKeyKind(kindName) {
            const data = REGISTRY_ABI.encodeFunctionData("disableKeyKind", [kindId(kindName)]);
            return opts.executeAsAccount({ to: opts.registry, data, value: 0n });
        },
        /** Whether the account currently vouches for this key. */
        async isActive(account, keyHash) {
            const result = REGISTRY_ABI.decodeFunctionResult("isActiveKey", await opts.provider.call({
                to: opts.registry,
                data: REGISTRY_ABI.encodeFunctionData("isActiveKey", [accountKey(account), keyHash]),
            }));
            return Boolean(result[0]);
        },
        /**
         * Where to encrypt to this account, newest first. Revoked and superseded
         * keys are excluded, so `keys[0]` is always safe to use.
         *
         * Pass a `scope` to select one traffic class (e.g. a conversation, or an
         * inbox); omit it for every scope.
         */
        async recipientKeys(account, scope = DEFAULT_SCOPE) {
            const result = REGISTRY_ABI.decodeFunctionResult("recipientKeys", await opts.provider.call({
                to: opts.registry,
                data: REGISTRY_ABI.encodeFunctionData("recipientKeys", [accountKey(account), scope]),
            }));
            const hashes = result[0];
            return Promise.all(hashes.map((h) => readKey(account, h)));
        },
        /** The account's whole key history (revoked included), for audits. */
        async allKeys(account) {
            const result = REGISTRY_ABI.decodeFunctionResult("keysOf", await opts.provider.call({
                to: opts.registry,
                data: REGISTRY_ABI.encodeFunctionData("keysOf", [accountKey(account)]),
            }));
            const hashes = result[0];
            return Promise.all(hashes.map((h) => readKey(account, h)));
        },
        readKey,
    };
}
