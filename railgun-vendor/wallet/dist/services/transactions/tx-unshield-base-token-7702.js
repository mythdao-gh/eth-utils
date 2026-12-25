"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createUnshieldBaseTokenTransaction7702 = exports.createUnshieldBaseTokenActionData7702 = exports.createRelayAdapt7702UnshieldBaseTokenERC20AmountRecipients = exports.supportsRelayAdapt7702UnshieldBaseToken = void 0;
const shared_models_1 = require("@railgun-community/shared-models");
const engine_1 = require("@railgun-community/engine");
const error_1 = require("../../utils/error");
const wallets_1 = require("../railgun/wallets/wallets");
const relay_adapt_7702_execution_1 = require("../railgun/wallets/relay-adapt-7702-execution");
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
/**
 * Whether the unshield base-token flow can take the RelayAdapt7702 path on this network and
 * TXID version. The same three conditions shield base-token gates itself on: a chain that
 * accepts EIP-7702 authorizations, a deployed RelayAdapt7702, and TXID V2.
 *
 * Where any of them is missing — TXID V3, or a live network such as Polygon Amoy with no
 * RelayAdapt7702 deployment — the caller falls back to the relay-adapt path instead of
 * throwing.
 */
const supportsRelayAdapt7702UnshieldBaseToken = (txidVersion, networkName) => {
    const { supports7702, relayAdapt7702Contract } = shared_models_1.NETWORK_CONFIG[networkName];
    return (txidVersion === shared_models_1.TXIDVersion.V2_PoseidonMerkle &&
        supports7702 === true &&
        typeof relayAdapt7702Contract === 'string' &&
        relayAdapt7702Contract.length > 0);
};
exports.supportsRelayAdapt7702UnshieldBaseToken = supportsRelayAdapt7702UnshieldBaseToken;
const createRelayAdapt7702UnshieldBaseTokenERC20AmountRecipients = (unshieldERC20Amounts, ephemeralAddress) => {
    return unshieldERC20Amounts.map(unshieldERC20Amount => ({
        ...unshieldERC20Amount,
        recipientAddress: ephemeralAddress,
    }));
};
exports.createRelayAdapt7702UnshieldBaseTokenERC20AmountRecipients = createRelayAdapt7702UnshieldBaseTokenERC20AmountRecipients;
const createUnshieldBaseTokenActionData7702 = async (txidVersion, networkName, unshieldAddress, ephemeralAddress, sendWithPublicWallet) => {
    try {
        if (txidVersion !== shared_models_1.TXIDVersion.V2_PoseidonMerkle) {
            throw new Error('7702 unshield base-token is only supported for TXID V2.');
        }
        const baseTokenData = (0, engine_1.getTokenDataERC20)(ZERO_ADDRESS);
        const relayAdaptInterface = engine_1.RelayAdapt__factory.createInterface();
        const calls = [
            {
                to: ephemeralAddress,
                data: relayAdaptInterface.encodeFunctionData('unwrapBase', [0n]),
                value: 0n,
            },
            {
                to: ephemeralAddress,
                data: relayAdaptInterface.encodeFunctionData('transfer', [[
                        {
                            token: baseTokenData,
                            to: unshieldAddress,
                            value: 0n,
                        },
                    ]]),
                value: 0n,
            },
        ];
        return engine_1.RelayAdapt7702Helper.getActionData(sendWithPublicWallet, calls, BigInt(0));
    }
    catch (err) {
        throw (0, error_1.reportAndSanitizeError)(exports.createUnshieldBaseTokenActionData7702.name, err);
    }
};
exports.createUnshieldBaseTokenActionData7702 = createUnshieldBaseTokenActionData7702;
const createUnshieldBaseTokenTransaction7702 = async (txidVersion, networkName, railgunWalletID, encryptionKey, transactions, actionData, ephemeralAddress, mnemonicPassword) => {
    try {
        if (txidVersion !== shared_models_1.TXIDVersion.V2_PoseidonMerkle) {
            throw new Error('7702 unshield base-token is only supported for TXID V2.');
        }
        const network = shared_models_1.NETWORK_CONFIG[networkName];
        const relayAdapt7702Contract = network.relayAdapt7702Contract;
        if (!relayAdapt7702Contract) {
            throw new Error(`Missing relayAdapt7702Contract for network ${networkName}.`);
        }
        const { authorization, signature, executionDetails } = await (0, wallets_1.sign7702Request)(railgunWalletID, encryptionKey, networkName, relayAdapt7702Contract, BigInt(network.chain.id), transactions, actionData, mnemonicPassword, ephemeralAddress);
        const data = (0, relay_adapt_7702_execution_1.encodeRelayAdapt7702Execute)(transactions, actionData, signature, executionDetails);
        return {
            to: ephemeralAddress,
            data,
            value: 0n,
            type: 4,
            authorizationList: [authorization],
        };
    }
    catch (err) {
        throw (0, error_1.reportAndSanitizeError)(exports.createUnshieldBaseTokenTransaction7702.name, err);
    }
};
exports.createUnshieldBaseTokenTransaction7702 = createUnshieldBaseTokenTransaction7702;
//# sourceMappingURL=tx-unshield-base-token-7702.js.map