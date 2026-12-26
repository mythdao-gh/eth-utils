"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.gasEstimateForShieldBaseToken = exports.populateShieldBaseToken = void 0;
const shared_models_1 = require("@railgun-community/shared-models");
const tx_gas_details_1 = require("./tx-gas-details");
const blocked_address_1 = require("../../utils/blocked-address");
const engine_1 = require("@railgun-community/engine");
const error_1 = require("../../utils/error");
const wallets_1 = require("../railgun/wallets/wallets");
const tx_shield_base_token_7702_1 = require("./tx-shield-base-token-7702");
const ephemeral_account_1 = require("../railgun/wallets/ephemeral-account");
const generateShieldBaseTokenTransaction = async (txidVersion, networkName, railgunAddress, shieldPrivateKey, wrappedERC20Amount, ephemeralAccount) => {
    try {
        const { masterPublicKey, viewingPublicKey } = engine_1.RailgunEngine.decodeAddress(railgunAddress);
        const random = engine_1.ByteUtils.randomHex(16);
        const { amount, tokenAddress } = wrappedERC20Amount;
        const shield = new engine_1.ShieldNoteERC20(masterPublicKey, random, amount, tokenAddress);
        const shieldRequest = await shield.serialize(engine_1.ByteUtils.hexToBytes(shieldPrivateKey), viewingPublicKey);
        const { chain, relayAdapt7702Contract } = shared_models_1.NETWORK_CONFIG[networkName];
        const has7702Support = txidVersion === shared_models_1.TXIDVersion.V2_PoseidonMerkle &&
            typeof relayAdapt7702Contract === 'string' &&
            relayAdapt7702Contract.length > 0;
        const hasEphemeralAccount = ephemeralAccount instanceof ephemeral_account_1.EphemeralAccount;
        const transaction = has7702Support && hasEphemeralAccount
            ? await (0, tx_shield_base_token_7702_1.createShieldBaseTokenTransaction7702)(txidVersion, networkName, shieldRequest, ephemeralAccount)
            : await engine_1.RelayAdaptVersionedSmartContracts.populateShieldBaseToken(txidVersion, chain, shieldRequest);
        return transaction;
    }
    catch (err) {
        throw (0, error_1.reportAndSanitizeError)(generateShieldBaseTokenTransaction.name, err);
    }
};
const populateShieldBaseToken = async (txidVersion, networkName, railgunAddress, shieldPrivateKey, wrappedERC20Amount, gasDetails, ephemeralAccount) => {
    try {
        (0, wallets_1.assertValidRailgunAddress)(railgunAddress);
        const transaction = await generateShieldBaseTokenTransaction(txidVersion, networkName, railgunAddress, shieldPrivateKey, wrappedERC20Amount, ephemeralAccount);
        if (gasDetails) {
            const sendWithPublicWallet = true;
            (0, tx_gas_details_1.setGasDetailsForTransaction)(networkName, transaction, gasDetails, sendWithPublicWallet);
        }
        return {
            transaction,
            preTransactionPOIsPerTxidLeafPerList: {},
        };
    }
    catch (err) {
        throw (0, error_1.reportAndSanitizeError)(exports.populateShieldBaseToken.name, err);
    }
};
exports.populateShieldBaseToken = populateShieldBaseToken;
const gasEstimateForShieldBaseToken = async (txidVersion, networkName, railgunAddress, shieldPrivateKey, wrappedERC20Amount, fromWalletAddress, ephemeralAccount) => {
    try {
        (0, wallets_1.assertValidRailgunAddress)(railgunAddress);
        (0, blocked_address_1.assertNotBlockedAddress)(fromWalletAddress);
        const transaction = await generateShieldBaseTokenTransaction(txidVersion, networkName, railgunAddress, shieldPrivateKey, wrappedERC20Amount, ephemeralAccount);
        const sendWithPublicWallet = true;
        const isGasEstimateWithDummyProof = false;
        return (0, tx_gas_details_1.gasEstimateResponse)(await (0, tx_gas_details_1.getGasEstimate)(txidVersion, networkName, transaction, fromWalletAddress, sendWithPublicWallet, false), undefined, // broadcasterFeeCommitment
        isGasEstimateWithDummyProof);
    }
    catch (err) {
        throw (0, error_1.reportAndSanitizeError)(exports.gasEstimateForShieldBaseToken.name, err);
    }
};
exports.gasEstimateForShieldBaseToken = gasEstimateForShieldBaseToken;
//# sourceMappingURL=tx-shield-base-token.js.map