"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.encodeRelayAdapt7702Execute = exports.getRelayAdapt7702ExecutionDetails = exports.getRelayAdapt7702ExecuteNonce = exports.getRelayAdapt7702ExecutionTypeForNetwork = void 0;
const shared_models_1 = require("@railgun-community/shared-models");
const engine_1 = require("@railgun-community/engine");
const ethers_1 = require("ethers");
const getRelayAdapt7702ExecutionTypeForNetwork = (networkName) => {
    const network = shared_models_1.NETWORK_CONFIG[networkName];
    return network.relayAdapt7702SupportsExecuteNonce
        ? engine_1.RelayAdapt7702ExecutionType.ExecuteWithNonce
        : engine_1.RelayAdapt7702ExecutionType.LegacyPreExecuteNonce;
};
exports.getRelayAdapt7702ExecutionTypeForNetwork = getRelayAdapt7702ExecutionTypeForNetwork;
const isEmptyNonceReadError = (err) => {
    if (!(err instanceof Error)) {
        return false;
    }
    const maybeCode = err.code;
    if (maybeCode === 'BAD_DATA') {
        return true;
    }
    return err.message.includes('could not decode result data')
        && err.message.includes('nonce()')
        && err.message.includes('0x');
};
const getRelayAdapt7702ExecuteNonce = async (provider, ephemeralAddress, executionType) => {
    if (executionType === engine_1.RelayAdapt7702ExecutionType.LegacyPreExecuteNonce) {
        return undefined;
    }
    const code = await provider.getCode(ephemeralAddress);
    if (code === '0x') {
        return 0n;
    }
    const nonceContract = new ethers_1.Contract(ephemeralAddress, engine_1.ABIRelayAdapt7702, provider);
    try {
        return await nonceContract.nonce();
    }
    catch (err) {
        if (isEmptyNonceReadError(err)) {
            return 0n;
        }
        throw err;
    }
};
exports.getRelayAdapt7702ExecuteNonce = getRelayAdapt7702ExecuteNonce;
const getRelayAdapt7702ExecutionDetails = async (provider, networkName, ephemeralAddress) => {
    const executionType = (0, exports.getRelayAdapt7702ExecutionTypeForNetwork)(networkName);
    const executeNonce = await (0, exports.getRelayAdapt7702ExecuteNonce)(provider, ephemeralAddress, executionType);
    return {
        executionType,
        executeNonce,
    };
};
exports.getRelayAdapt7702ExecutionDetails = getRelayAdapt7702ExecutionDetails;
const encodeRelayAdapt7702Execute = (transactions, actionData, signature, executionDetails) => {
    const abi = executionDetails.executionType === engine_1.RelayAdapt7702ExecutionType.LegacyPreExecuteNonce
        ? engine_1.ABIRelayAdapt7702_Legacy_PreExecuteNonce
        : engine_1.ABIRelayAdapt7702;
    const iface = new ethers_1.Interface(abi);
    return engine_1.RelayAdapt7702Helper.encodeExecute(iface, transactions, actionData, signature, executionDetails);
};
exports.encodeRelayAdapt7702Execute = encodeRelayAdapt7702Execute;
//# sourceMappingURL=relay-adapt-7702-execution.js.map