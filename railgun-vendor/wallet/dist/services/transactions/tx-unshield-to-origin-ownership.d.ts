import { NetworkName, RailgunERC20AmountRecipient, RailgunNFTAmountRecipient } from '@railgun-community/shared-models';
import { FallbackProvider } from 'ethers';
/**
 * Shield notes whose funds came from accounts the user has not proven are theirs. Each of
 * `addresses` has to sign the unshield-to-origin ownership message
 * (`getUnshieldToOriginOwnershipTypedData`), passed back in `ownershipProofs`: an externally owned
 * or 7702 account signs with its key, and a smart account answers ERC-1271 `isValidSignature`. A
 * service, a gas sponsor, a broadcaster or anyone else's account cannot, so their funds are never
 * returned. The wallet's own RelayAdapt7702 ephemerals derived from its mnemonic need no proof
 * when the app passes the wallet's encryption key.
 */
export declare class UnshieldToOriginOwnershipError extends Error {
    readonly addresses: string[];
    constructor(message: string, addresses: string[]);
}
/** A signature by `address` over its unshield-to-origin ownership message. */
export type UnshieldToOriginOwnershipProof = {
    address: string;
    signature: string;
};
/**
 * `txid` as the 32-byte transaction hash every unshield-to-origin message, key and RPC call uses:
 * `0x`-prefixed, lowercase. Anything else is refused here, rather than failing later as a cache
 * mismatch or a proof that does not verify.
 */
export declare const normalizeShieldTxid: (txid: string) => string;
/**
 * The EIP-712 message an account signs to prove it belongs to the user, so that unshield-to-origin
 * may return the wallet's notes from `originalShieldTxid` to it. It binds the wallet's 0zk
 * address, the shield transaction, the chain (and its Railgun contract) and the recipient, so a
 * proof cannot be replayed for another wallet, shield, chain or account. Sign it with
 * `signTypedData(domain, types, message)`.
 */
export declare const getUnshieldToOriginOwnershipTypedData: (networkName: NetworkName, railgunWalletID: string, originalShieldTxid: string, recipient: string) => {
    domain: {
        name: string;
        version: string;
        chainId: number;
        verifyingContract: string;
    };
    types: {
        UnshieldToOriginOwnership: {
            name: string;
            type: string;
        }[];
    };
    message: {
        railgunAddress: string;
        shieldTxid: string;
        recipient: string;
    };
};
/**
 * Whether `signature` proves `account` belongs to the user. An externally owned or 7702 account
 * must have signed its ownership message with its key. A smart account's ERC-1271
 * `isValidSignature` must accept the signature for that message, and only for that message.
 */
export declare function verifyOwnershipProof(provider: FallbackProvider, networkName: NetworkName, railgunWalletID: string, originalShieldTxid: string, account: string, signature: string): Promise<boolean>;
/**
 * How `account` is one of the wallet's own RelayAdapt7702 ephemerals, if it is:
 * - `derived`: derived from the wallet's mnemonic, at any index up to the one it has used on this
 *   chain and `EPHEMERAL_INDEX_LOOKAHEAD` beyond, with the engine's own signer provider;
 * - `custom`: the wallet's current ephemeral when it is pinned, or comes from a custom signer
 *   provider. That is whatever signer the app set, so nothing shows the user controls it.
 */
export declare function walletEphemeralKind(railgunWalletID: string, networkName: NetworkName, account: string, encryptionKey: string, mnemonicPassword: Optional<string>): Promise<Optional<'derived' | 'custom'>>;
/** Freezes the recipients the resolver returns and records the wallet and shield they are for. */
export declare const markResolvedRecipients: (networkName: NetworkName, railgunWalletID: string, originalShieldTxid: string, erc20AmountRecipients: RailgunERC20AmountRecipient[], nftAmountRecipients: RailgunNFTAmountRecipient[]) => void;
/**
 * Refuses recipients the resolver did not return for this wallet and shield, so an unshield-to-origin
 * proof can only pay where the route of the funds leads.
 */
export declare const assertResolvedRecipients: (networkName: NetworkName, railgunWalletID: string, originalShieldTxid: string, erc20AmountRecipients: RailgunERC20AmountRecipient[], nftAmountRecipients: RailgunNFTAmountRecipient[]) => void;
