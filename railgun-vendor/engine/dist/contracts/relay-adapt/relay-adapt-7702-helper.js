"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RelayAdapt7702Helper = void 0;
const bytes_1 = require("../../utils/bytes");
const shield_note_erc20_1 = require("../../note/erc20/shield-note-erc20");
const key_derivation_1 = require("../../key-derivation");
const formatted_types_1 = require("../../models/formatted-types");
const shield_note_nft_1 = require("../../note/nft/shield-note-nft");
const note_util_1 = require("../../note/note-util");
const eip7702_1 = require("../../transaction/eip7702");
const relay_adapt_7702_signature_1 = require("../../transaction/relay-adapt-7702-signature");
class RelayAdapt7702Helper {
    /**
     * Signs an EIP-7702 Authorization using ethers native methods.
     * @param signer - The ephemeral key signer
     * @param contractAddress - The address to delegate to (RelayAdapt7702)
     * @param chainId - Chain ID
     * @param nonce - Nonce (typically 0 for ephemeral keys)
     * @returns Authorization tuple
     */
    static async signEIP7702Authorization(signer, contractAddress, chainId, nonce) {
        return (0, eip7702_1.signEIP7702Authorization)(signer, contractAddress, chainId, nonce);
    }
    static async signExecutionAuthorization(signer, transactions, actionData, chainId, executionDetails) {
        return (0, relay_adapt_7702_signature_1.signExecutionAuthorization)(signer, transactions, actionData, chainId, executionDetails);
    }
    static getExecutePayloadHash(transactions, actionData, executionDetails) {
        return (0, relay_adapt_7702_signature_1.getExecutePayloadHash)(transactions, actionData, executionDetails);
    }
    static encodeExecute(relayAdapt7702Interface, transactions, actionData, signature, executionDetails) {
        if (executionDetails.executionType === relay_adapt_7702_signature_1.RelayAdapt7702ExecutionType.LegacyPreExecuteNonce) {
            return relayAdapt7702Interface.encodeFunctionData('execute', [
                transactions,
                actionData,
                signature,
            ]);
        }
        if (executionDetails.executeNonce == null) {
            throw new Error('RelayAdapt7702 execute nonce required for nonce-aware execute.');
        }
        return relayAdapt7702Interface.encodeFunctionData('execute', [
            transactions,
            actionData,
            executionDetails.executeNonce,
            signature,
        ]);
    }
    static getZeroAdaptParams() {
        return relay_adapt_7702_signature_1.ZERO_7702_ADAPT_PARAMS;
    }
    static async generateRelayShieldRequests(random, shieldERC20Recipients, shieldNFTRecipients) {
        return Promise.all([
            ...(await RelayAdapt7702Helper.createRelayShieldRequestsERC20s(random, shieldERC20Recipients)),
            ...(await RelayAdapt7702Helper.createRelayShieldRequestsNFTs(random, shieldNFTRecipients)),
        ]);
    }
    static async createRelayShieldRequestsERC20s(random, shieldERC20Recipients) {
        return Promise.all(shieldERC20Recipients.map(({ tokenAddress, recipientAddress }) => {
            const addressData = (0, key_derivation_1.decodeAddress)(recipientAddress);
            const shieldERC20 = new shield_note_erc20_1.ShieldNoteERC20(addressData.masterPublicKey, random, 0n, // 0n will automatically shield entire balance.
            tokenAddress);
            // Random private key for Relay Adapt shield.
            const shieldPrivateKey = bytes_1.ByteUtils.hexToBytes(bytes_1.ByteUtils.randomHex(32));
            return shieldERC20.serialize(shieldPrivateKey, addressData.viewingPublicKey);
        }));
    }
    static async createRelayShieldRequestsNFTs(random, shieldNFTRecipients) {
        return Promise.all(shieldNFTRecipients.map(({ nftTokenData, recipientAddress }) => {
            const value = RelayAdapt7702Helper.valueForNFTShield(nftTokenData);
            const addressData = (0, key_derivation_1.decodeAddress)(recipientAddress);
            const shieldNFT = new shield_note_nft_1.ShieldNoteNFT(addressData.masterPublicKey, random, value, nftTokenData);
            // Random private key for Relay Adapt shield.
            const shieldPrivateKey = bytes_1.ByteUtils.hexToBytes(bytes_1.ByteUtils.randomHex(32));
            return shieldNFT.serialize(shieldPrivateKey, addressData.viewingPublicKey);
        }));
    }
    static valueForNFTShield(nftTokenData) {
        switch (nftTokenData.tokenType) {
            case formatted_types_1.TokenType.ERC721:
                return note_util_1.ERC721_NOTE_VALUE;
            case formatted_types_1.TokenType.ERC1155:
                return 0n; // 0n will automatically shield entire balance.
        }
        throw new Error('Unhandled NFT token type.');
    }
    /**
     * Format action data field for relay call.
     */
    static getActionData(requireSuccess, calls, minGasLimit) {
        return {
            requireSuccess,
            minGasLimit,
            calls: RelayAdapt7702Helper.formatCalls(calls),
        };
    }
    /**
     * Strips all unnecessary fields from populated transactions
     *
     * @param {object[]} calls - calls list
     * @returns {object[]} formatted calls
     */
    static formatCalls(calls) {
        return calls.map((call) => ({
            to: call.to || '',
            data: call.data || '',
            value: call.value ?? 0n,
        }));
    }
}
exports.RelayAdapt7702Helper = RelayAdapt7702Helper;
//# sourceMappingURL=relay-adapt-7702-helper.js.map