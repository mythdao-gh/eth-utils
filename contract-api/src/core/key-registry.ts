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
import type { Signer, TypedDataField } from "ethers";
import type { Address, Hex, ReadProvider } from "./types.js";
import { signAndVerify, type ArbitrarySigner } from "./signers.js";

/** The canonical on-chain kind identifier: `keccak256(name)`. */
export function kindId(name: string): Hex {
  return keccak256(toUtf8Bytes(name)) as Hex;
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
} as const;

/** `bytes32(0)`: the account's default key scope. */
export const DEFAULT_SCOPE = `0x${"00".repeat(32)}` as Hex;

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
export function keyRegistryDomain(chainId: bigint | number, registry: Address) {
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
export function accountKey(account: Address): Hex {
  return `0x${"00".repeat(12)}${(getAddress(account) as string).slice(2).toLowerCase()}` as Hex;
}

/** The identity of a key: `keccak256(abi.encode(kind, pubkey))`. */
export function keyHashOf(kind: Hex, pubkey: Hex): Hex {
  // Exactly what KeyRegistry.keyIdOf computes: keccak256(abi.encode(kind, pubkey)).
  return keccak256(AbiCoder.defaultAbiCoder().encode(["bytes32", "bytes"], [kind, pubkey]) as Hex) as Hex;
}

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
  executeAsAccount(call: { to: Address; data: Hex; value: 0n }): Promise<Hex>;
}

function randomNonce(): Hex {
  return hexlify(randomBytes(32)) as Hex;
}

function digest(domain: ReturnType<typeof keyRegistryDomain>, types: Record<string, TypedDataField[]>, value: Record<string, unknown>): Hex {
  return TypedDataEncoder.hash(domain, types, value) as Hex;
}

/**
 * Sign an EIP-712 authorization. EOAs sign typed data; contract wallets
 * (ArbitrarySigner) sign the digest and are preflighted against ERC-1271.
 */
async function authorize(
  signer: ArbitrarySigner | Signer,
  domain: ReturnType<typeof keyRegistryDomain>,
  types: Record<string, TypedDataField[]>,
  value: Record<string, unknown>,
  provider?: ReadProvider,
): Promise<Hex> {
  const s = signer as Signer;
  if (typeof s.signTypedData === "function") {
    return (await s.signTypedData(domain, types, value)) as Hex;
  }
  const d = digest(domain, types, value);
  if (provider) return signAndVerify(signer as ArbitrarySigner, d, provider);
  return (signer as ArbitrarySigner).sign(d);
}

export function keyRegistryClient(opts: KeyRegistryClientOptions) {
  const domain = keyRegistryDomain(opts.chainId, opts.registry);

  async function readKey(account: Address, keyHash: Hex): Promise<RegistryKey> {
    const result = REGISTRY_ABI.decodeFunctionResult(
      "keyOf",
      await opts.provider.call({
        to: opts.registry,
        data: REGISTRY_ABI.encodeFunctionData("keyOf", [accountKey(account), keyHash]) as Hex,
      }),
    );
    const k = result[0];
    return {
      keyHash,
      account,
      kind: k.kind as Hex,
      pubkey: k.pubkey as Hex,
      scope: k.scope as Hex,
      supersedes: k.supersedes as Hex,
      publishedAt: Number(k.publishedAt),
      revoked: k.revoked as boolean,
    };
  }

  return {
    /**
     * Publish an encryption key. The key's private half usually lives on
     * another device, so the account only authorizes the publication; it does
     * not prove possession (that is the kind verifier's optional job).
     */
    async publish(
      signer: ArbitrarySigner | Signer,
      args: PublishKeyArgs,
      provider?: ReadProvider,
    ): Promise<{ keyHash: Hex; txHash: Hex }> {
      const account = getAddress(args.account) as Address;
      const kind = kindId(args.kindName);
      const scope = args.scope ?? DEFAULT_SCOPE;
      const supersedes = args.supersedes ?? (`0x${"00".repeat(32)}` as Hex);
      const now = BigInt(Math.floor(Date.now() / 1000));
      const validAfter = args.validAfter ?? now - 60n;
      const validBefore = args.validBefore ?? now + 3600n;
      const nonce = randomNonce();
      const keyHash = keyHashOf(kind, args.pubkey);

      const sig = await authorize(
        signer,
        domain,
        PUBLISH_KEY_TYPES,
        {
          account: accountKey(account),
          keyHash,
          kind,
          supersedes,
          validAfter,
          validBefore,
          nonce,
        },
        provider,
      );

      const data = REGISTRY_ABI.encodeFunctionData("publishKey", [
        account, kind, args.pubkey, scope, supersedes, validAfter, validBefore, nonce, sig,
      ]) as Hex;
      const txHash = await opts.executeAsAccount({ to: opts.registry, data, value: 0n });
      return { keyHash, txHash };
    },

    /** Revoke one of the account's keys (account-authorized; no key needed). */
    async revoke(signer: ArbitrarySigner | Signer, account: Address, keyHash: Hex, provider?: ReadProvider) {
      const now = BigInt(Math.floor(Date.now() / 1000));
      const validAfter = now - 60n;
      const validBefore = now + 3600n;
      const nonce = randomNonce();
      const sig = await authorize(
        signer,
        domain,
        REVOKE_KEY_TYPES,
        { account: accountKey(account), keyHash, validAfter, validBefore, nonce },
        provider,
      );
      const data = REGISTRY_ABI.encodeFunctionData("revokeKey", [
        account, keyHash, validAfter, validBefore, nonce, sig,
      ]) as Hex;
      return opts.executeAsAccount({ to: opts.registry, data, value: 0n });
    },

    /** Stop accepting new keys of this kind for the calling account. */
    async disableKeyKind(kindName: string): Promise<Hex> {
      const data = REGISTRY_ABI.encodeFunctionData("disableKeyKind", [kindId(kindName)]) as Hex;
      return opts.executeAsAccount({ to: opts.registry, data, value: 0n });
    },

    /** Whether the account currently vouches for this key. */
    async isActive(account: Address, keyHash: Hex): Promise<boolean> {
      const result = REGISTRY_ABI.decodeFunctionResult(
        "isActiveKey",
        await opts.provider.call({
          to: opts.registry,
          data: REGISTRY_ABI.encodeFunctionData("isActiveKey", [accountKey(account), keyHash]) as Hex,
        }),
      );
      return Boolean(result[0]);
    },

    /**
     * Where to encrypt to this account, newest first. Revoked and superseded
     * keys are excluded, so `keys[0]` is always safe to use.
     *
     * Pass a `scope` to select one traffic class (e.g. a conversation, or an
     * inbox); omit it for every scope.
     */
    async recipientKeys(account: Address, scope: Hex = DEFAULT_SCOPE): Promise<RegistryKey[]> {
      const result = REGISTRY_ABI.decodeFunctionResult(
        "recipientKeys",
        await opts.provider.call({
          to: opts.registry,
          data: REGISTRY_ABI.encodeFunctionData("recipientKeys", [accountKey(account), scope]) as Hex,
        }),
      );
      const hashes = result[0] as Hex[];
      return Promise.all(hashes.map((h) => readKey(account, h)));
    },

    /** The account's whole key history (revoked included), for audits. */
    async allKeys(account: Address): Promise<RegistryKey[]> {
      const result = REGISTRY_ABI.decodeFunctionResult(
        "keysOf",
        await opts.provider.call({
          to: opts.registry,
          data: REGISTRY_ABI.encodeFunctionData("keysOf", [accountKey(account)]) as Hex,
        }),
      );
      const hashes = result[0] as Hex[];
      return Promise.all(hashes.map((h) => readKey(account, h)));
    },

    readKey,
  };
}