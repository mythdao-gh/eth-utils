"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createShieldBaseTokenTransaction7702 = exports.createShieldBaseTokenActionData7702 = void 0;
const shared_models_1 = require("@railgun-community/shared-models");
const engine_1 = require("@railgun-community/engine");
const error_1 = require("../../utils/error");
const ephemeral_account_1 = require("../railgun/wallets/ephemeral-account");
const providers_1 = require("../railgun/core/providers");
const relay_adapt_7702_execution_1 = require("../railgun/wallets/relay-adapt-7702-execution");
const createShieldBaseTokenActionData7702 = (txidVersion, shieldRequest, ephemeralAddress) => {
    if (txidVersion !== shared_models_1.TXIDVersion.V2_PoseidonMerkle) {
        throw new Error('7702 shield base-token is only supported for TXID V2.');
    }
    const relayAdaptInterface = engine_1.RelayAdapt__factory.createInterface();
    const calls = [
        {
            to: ephemeralAddress,
            data: relayAdaptInterface.encodeFunctionData('wrapBase', [
                shieldRequest.preimage.value,
            ]),
            value: 0n,
        },
        {
            to: ephemeralAddress,
            data: relayAdaptInterface.encodeFunctionData('shield', [[shieldRequest]]),
            value: 0n,
        },
    ];
    return engine_1.RelayAdapt7702Helper.getActionData(true, calls, BigInt(0));
};
exports.createShieldBaseTokenActionData7702 = createShieldBaseTokenActionData7702;
const createShieldBaseTokenTransaction7702 = async (txidVersion, networkName, shieldRequest, ephemeralAccount) => {
    try {
        if (txidVersion !== shared_models_1.TXIDVersion.V2_PoseidonMerkle) {
            throw new Error('7702 shield base-token is only supported for TXID V2.');
        }
        const network = shared_models_1.NETWORK_CONFIG[networkName];
        const relayAdapt7702Contract = network.relayAdapt7702Contract;
        if (!relayAdapt7702Contract) {
            throw new Error(`Missing relayAdapt7702Contract for network ${networkName}.`);
        }
        if (!(ephemeralAccount instanceof ephemeral_account_1.EphemeralAccount)) {
            throw new Error('Shield 7702 requires an EphemeralAccount signer.');
        }
        const ephemeralAddress = ephemeralAccount.address;
        const actionData = (0, exports.createShieldBaseTokenActionData7702)(txidVersion, shieldRequest, ephemeralAddress);
        const transactions = [];
        const provider = ephemeralAccount.signer.provider ?? (0, providers_1.getFallbackProviderForNetwork)(networkName);
        // The EIP-7702 authorization nonce must equal the ephemeral EOA's current account nonce
        // (it increments each time an authorization for this account is applied). A literal 0 is
        // correct only for a never-delegated account; a reused ephemeral account has a non-zero
        // nonce, so 0 would be stale and the authorization silently skipped on-chain. Read it live,
        // matching the cross-contract and unshield paths (getNonce('latest')).
        const authorizationNonce = await provider.getTransactionCount(ephemeralAddress, 'latest');
        const authorization = await engine_1.RelayAdapt7702Helper.signEIP7702Authorization(ephemeralAccount.signer, relayAdapt7702Contract, BigInt(network.chain.id), authorizationNonce);
        const executionDetails = await (0, relay_adapt_7702_execution_1.getRelayAdapt7702ExecutionDetails)(provider, networkName, ephemeralAddress);
        const signature = await engine_1.RelayAdapt7702Helper.signExecutionAuthorization(ephemeralAccount.signer, transactions, actionData, BigInt(network.chain.id), executionDetails);
        const data = (0, relay_adapt_7702_execution_1.encodeRelayAdapt7702Execute)(transactions, actionData, signature, executionDetails);
        return {
            to: ephemeralAddress,
            data,
            value: BigInt(shieldRequest.preimage.value.toString()),
            type: 4,
            authorizationList: [authorization],
        };
    }
    catch (err) {
        throw (0, error_1.reportAndSanitizeError)(exports.createShieldBaseTokenTransaction7702.name, err);
    }
};
exports.createShieldBaseTokenTransaction7702 = createShieldBaseTokenTransaction7702;
//# sourceMappingURL=tx-shield-base-token-7702.js.map