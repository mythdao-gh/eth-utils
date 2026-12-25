"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.assertResolvedRecipients = exports.markResolvedRecipients = exports.walletEphemeralKind = exports.verifyOwnershipProof = exports.getUnshieldToOriginOwnershipTypedData = exports.normalizeShieldTxid = exports.UnshieldToOriginOwnershipError = void 0;
const shared_models_1 = require("@railgun-community/shared-models");
const ethers_1 = require("ethers");
const wallets_1 = require("../railgun/wallets/wallets");
/**
 * Shield notes whose funds came from accounts the user has not proven are theirs. Each of
 * `addresses` has to sign the unshield-to-origin ownership message
 * (`getUnshieldToOriginOwnershipTypedData`), passed back in `ownershipProofs`: an externally owned
 * or 7702 account signs with its key, and a smart account answers ERC-1271 `isValidSignature`. A
 * service, a gas sponsor, a broadcaster or anyone else's account cannot, so their funds are never
 * returned. The wallet's own RelayAdapt7702 ephemerals derived from its mnemonic need no proof
 * when the app passes the wallet's encryption key.
 */
class UnshieldToOriginOwnershipError extends Error {
    addresses;
    constructor(message, addresses) {
        super(message);
        this.name = 'UnshieldToOriginOwnershipError';
        this.addresses = addresses;
    }
}
exports.UnshieldToOriginOwnershipError = UnshieldToOriginOwnershipError;
/**
 * `txid` as the 32-byte transaction hash every unshield-to-origin message, key and RPC call uses:
 * `0x`-prefixed, lowercase. Anything else is refused here, rather than failing later as a cache
 * mismatch or a proof that does not verify.
 */
const normalizeShieldTxid = (txid) => {
    const hex = txid.toLowerCase();
    if (!/^(0x)?[0-9a-f]{64}$/.test(hex)) {
        throw new Error(`Shield transaction hash ${txid} is not a 32-byte hex transaction hash.`);
    }
    return hex.startsWith('0x') ? hex : `0x${hex}`;
};
exports.normalizeShieldTxid = normalizeShieldTxid;
const OWNERSHIP_TYPES = {
    UnshieldToOriginOwnership: [
        { name: 'railgunAddress', type: 'string' },
        { name: 'shieldTxid', type: 'bytes32' },
        { name: 'recipient', type: 'address' },
    ],
};
/**
 * The EIP-712 message an account signs to prove it belongs to the user, so that unshield-to-origin
 * may return the wallet's notes from `originalShieldTxid` to it. It binds the wallet's 0zk
 * address, the shield transaction, the chain (and its Railgun contract) and the recipient, so a
 * proof cannot be replayed for another wallet, shield, chain or account. Sign it with
 * `signTypedData(domain, types, message)`.
 */
const getUnshieldToOriginOwnershipTypedData = (networkName, railgunWalletID, originalShieldTxid, recipient) => {
    const network = shared_models_1.NETWORK_CONFIG[networkName];
    return {
        domain: {
            name: 'RAILGUN Unshield To Origin',
            version: '1',
            chainId: network.chain.id,
            verifyingContract: network.proxyContract,
        },
        types: OWNERSHIP_TYPES,
        message: {
            railgunAddress: (0, wallets_1.walletForID)(railgunWalletID).getAddress(),
            shieldTxid: (0, exports.normalizeShieldTxid)(originalShieldTxid),
            recipient: (0, ethers_1.getAddress)(recipient),
        },
    };
};
exports.getUnshieldToOriginOwnershipTypedData = getUnshieldToOriginOwnershipTypedData;
const ERC1271_MAGIC_VALUE = '0x1626ba7e';
const ERC1271_INTERFACE = new ethers_1.Interface([
    'function isValidSignature(bytes32 hash, bytes signature) view returns (bytes4)',
]);
/**
 * Whether `signature` proves `account` belongs to the user. An externally owned or 7702 account
 * must have signed its ownership message with its key. A smart account's ERC-1271
 * `isValidSignature` must accept the signature for that message, and only for that message.
 */
async function verifyOwnershipProof(provider, networkName, railgunWalletID, originalShieldTxid, account, signature) {
    const { domain, types, message } = (0, exports.getUnshieldToOriginOwnershipTypedData)(networkName, railgunWalletID, originalShieldTxid, account);
    const code = await provider.getCode(account);
    if (code === '0x' || code.startsWith('0xef0100')) {
        try {
            return (0, ethers_1.verifyTypedData)(domain, types, message, signature).toLowerCase() === account;
        }
        catch {
            return false;
        }
    }
    const approves = async (signedMessage) => {
        try {
            const result = await provider.call({
                to: account,
                data: ERC1271_INTERFACE.encodeFunctionData('isValidSignature', [
                    ethers_1.TypedDataEncoder.hash(domain, types, signedMessage),
                    signature,
                ]),
            });
            const [magicValue] = ERC1271_INTERFACE.decodeFunctionResult('isValidSignature', result);
            return String(magicValue).toLowerCase() === ERC1271_MAGIC_VALUE;
        }
        catch {
            return false;
        }
    };
    // A contract answers for itself. One that also accepts the signature for a message nobody
    // signed, here the same one naming no recipient, accepts anything, so its answer proves nothing.
    return ((await approves(message)) &&
        !(await approves({ ...message, recipient: ethers_1.ZeroAddress })));
}
exports.verifyOwnershipProof = verifyOwnershipProof;
/**
 * How many ephemeral indices past the one this device has used are derived when looking for an
 * account. A wallet restored from its mnemonic starts at index 0 again, while another device may
 * have shielded from a later ephemeral.
 */
const EPHEMERAL_INDEX_LOOKAHEAD = 10;
/**
 * How `account` is one of the wallet's own RelayAdapt7702 ephemerals, if it is:
 * - `derived`: derived from the wallet's mnemonic, at any index up to the one it has used on this
 *   chain and `EPHEMERAL_INDEX_LOOKAHEAD` beyond, with the engine's own signer provider;
 * - `custom`: the wallet's current ephemeral when it is pinned, or comes from a custom signer
 *   provider. That is whatever signer the app set, so nothing shows the user controls it.
 */
async function walletEphemeralKind(railgunWalletID, networkName, account, encryptionKey, mnemonicPassword) {
    const wallet = (0, wallets_1.fullWalletForID)(railgunWalletID);
    const chainId = BigInt(shared_models_1.NETWORK_CONFIG[networkName].chain.id);
    if (wallet.isCanonicalEphemeralProvider()) {
        const knownIndex = await wallet.getEphemeralKeyIndex(chainId);
        // The indices this device has used, newest first, then the look-ahead.
        const indices = [
            ...Array.from({ length: knownIndex + 1 }, (_, i) => knownIndex - i),
            ...Array.from({ length: EPHEMERAL_INDEX_LOOKAHEAD }, (_, i) => knownIndex + 1 + i),
        ];
        for (const index of indices) {
            // eslint-disable-next-line no-await-in-loop
            const ephemeral = await wallet.getEphemeralWallet(encryptionKey, chainId, index, mnemonicPassword);
            if (ephemeral.address.toLowerCase() === account) {
                return 'derived';
            }
        }
    }
    const current = await wallet.getCurrentEphemeralAddress(encryptionKey, chainId, mnemonicPassword);
    return current.toLowerCase() === account ? 'custom' : undefined;
}
exports.walletEphemeralKind = walletEphemeralKind;
// The recipients the resolver returned, frozen, with the wallet and shield they are for. Only these
// can be unshielded to origin: the proof generator refuses any others.
const resolvedRecipients = new WeakMap();
const resolvedRecipientsKey = (networkName, railgunWalletID, originalShieldTxid) => `${networkName}:${railgunWalletID}:${(0, exports.normalizeShieldTxid)(originalShieldTxid)}`;
/** Freezes the recipients the resolver returns and records the wallet and shield they are for. */
const markResolvedRecipients = (networkName, railgunWalletID, originalShieldTxid, erc20AmountRecipients, nftAmountRecipients) => {
    const key = resolvedRecipientsKey(networkName, railgunWalletID, originalShieldTxid);
    [...erc20AmountRecipients, ...nftAmountRecipients].forEach(recipient => Object.freeze(recipient));
    resolvedRecipients.set(Object.freeze(erc20AmountRecipients), key);
    resolvedRecipients.set(Object.freeze(nftAmountRecipients), key);
};
exports.markResolvedRecipients = markResolvedRecipients;
/**
 * Refuses recipients the resolver did not return for this wallet and shield, so an unshield-to-origin
 * proof can only pay where the route of the funds leads.
 */
const assertResolvedRecipients = (networkName, railgunWalletID, originalShieldTxid, erc20AmountRecipients, nftAmountRecipients) => {
    const key = resolvedRecipientsKey(networkName, railgunWalletID, originalShieldTxid);
    if (resolvedRecipients.get(erc20AmountRecipients) !== key ||
        resolvedRecipients.get(nftAmountRecipients) !== key) {
        throw new Error(`Unshield-to-origin pays only the recipients the SDK resolves for this wallet and shield ${originalShieldTxid}. Use generateUnshieldToOriginProof, gasEstimateForUnprovenUnshieldToOrigin and populateProvedUnshieldToOrigin, which resolve them.`);
    }
};
exports.assertResolvedRecipients = assertResolvedRecipients;
//# sourceMappingURL=tx-unshield-to-origin-ownership.js.map