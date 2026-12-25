"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RelayAdaptVersionedSmartContracts = void 0;
const contract_store_1 = require("../contract-store");
const poi_types_1 = require("../../models/poi-types");
const relay_adapt_v2_1 = require("./V2/relay-adapt-v2");
const relay_adapt_7702_1 = require("./V2/relay-adapt-7702");
const relay_adapt_v3_1 = require("./V3/relay-adapt-v3");
class RelayAdaptVersionedSmartContracts {
    static getRelayAdaptContract(txidVersion, chain, isRelayAdapt7702 = false) {
        switch (txidVersion) {
            case poi_types_1.TXIDVersion.V2_PoseidonMerkle: {
                if (isRelayAdapt7702) {
                    return contract_store_1.ContractStore.relayAdapt7702Contracts.getOrThrow(null, chain);
                }
                return contract_store_1.ContractStore.relayAdaptV2Contracts.getOrThrow(null, chain);
            }
            case poi_types_1.TXIDVersion.V3_PoseidonMerkle: {
                return contract_store_1.ContractStore.relayAdaptV3Contracts.getOrThrow(null, chain);
            }
        }
        throw new Error('Unsupported txidVersion');
    }
    static populateShieldBaseToken(txidVersion, chain, shieldRequest, isRelayAdapt7702 = false, authorization, signature, random31Bytes, ephemeralAddress, executeNonce) {
        if (isRelayAdapt7702) {
            const contract7702 = contract_store_1.ContractStore.relayAdapt7702Contracts.getOrThrow(null, chain);
            return contract7702.populateShieldBaseToken(shieldRequest, authorization, signature, random31Bytes, ephemeralAddress, executeNonce);
        }
        return this.getRelayAdaptContract(txidVersion, chain, isRelayAdapt7702).populateShieldBaseToken(shieldRequest);
    }
    static populateUnshieldBaseToken(txidVersion, chain, transactions, unshieldAddress, random31Bytes, useDummyProof, sendWithPublicWallet, isRelayAdapt7702 = false, authorization, signature, ephemeralAddress, executeNonce) {
        switch (txidVersion) {
            case poi_types_1.TXIDVersion.V2_PoseidonMerkle: {
                if (isRelayAdapt7702) {
                    const contract7702 = contract_store_1.ContractStore.relayAdapt7702Contracts.getOrThrow(null, chain);
                    return contract7702.populateUnshieldBaseToken(transactions, unshieldAddress, random31Bytes, useDummyProof, sendWithPublicWallet, authorization, signature, ephemeralAddress, executeNonce);
                }
                const contractV2 = contract_store_1.ContractStore.relayAdaptV2Contracts.getOrThrow(null, chain);
                return contractV2.populateUnshieldBaseToken(transactions, unshieldAddress, random31Bytes, useDummyProof, sendWithPublicWallet);
            }
            case poi_types_1.TXIDVersion.V3_PoseidonMerkle: {
                const contractV3 = contract_store_1.ContractStore.relayAdaptV3Contracts.getOrThrow(null, chain);
                return contractV3.populateUnshieldBaseToken(transactions, unshieldAddress, random31Bytes);
            }
        }
        throw new Error('Unsupported txidVersion');
    }
    static populateCrossContractCalls(txidVersion, chain, unshieldTransactions, crossContractCalls, relayShieldRequests, random31Bytes, isGasEstimate, isBroadcasterTransaction, minGasLimit, isRelayAdapt7702 = false, authorization, signature, ephemeralAddress, executeNonce) {
        switch (txidVersion) {
            case poi_types_1.TXIDVersion.V2_PoseidonMerkle: {
                if (isRelayAdapt7702) {
                    const contract7702 = contract_store_1.ContractStore.relayAdapt7702Contracts.getOrThrow(null, chain);
                    return contract7702.populateCrossContractCalls(unshieldTransactions, crossContractCalls, relayShieldRequests, random31Bytes, isGasEstimate, isBroadcasterTransaction, minGasLimit, authorization, signature, ephemeralAddress, executeNonce);
                }
                const contractV2 = contract_store_1.ContractStore.relayAdaptV2Contracts.getOrThrow(null, chain);
                return contractV2.populateCrossContractCalls(unshieldTransactions, crossContractCalls, relayShieldRequests, random31Bytes, isGasEstimate, isBroadcasterTransaction, minGasLimit);
            }
            case poi_types_1.TXIDVersion.V3_PoseidonMerkle: {
                const contractV3 = contract_store_1.ContractStore.relayAdaptV3Contracts.getOrThrow(null, chain);
                return contractV3.populateCrossContractCalls(unshieldTransactions, crossContractCalls, relayShieldRequests, random31Bytes, isGasEstimate, isBroadcasterTransaction, minGasLimit);
            }
        }
        throw new Error('Unsupported txidVersion');
    }
    static getRelayAdaptParamsUnshieldBaseToken(txidVersion, chain, dummyUnshieldTransactions, unshieldAddress, random31Bytes, sendWithPublicWallet, isRelayAdapt7702 = false, ephemeralAddress) {
        switch (txidVersion) {
            case poi_types_1.TXIDVersion.V2_PoseidonMerkle: {
                if (isRelayAdapt7702) {
                    const contract7702 = contract_store_1.ContractStore.relayAdapt7702Contracts.getOrThrow(null, chain);
                    return contract7702.getRelayAdaptParamsUnshieldBaseToken(dummyUnshieldTransactions, unshieldAddress, random31Bytes, sendWithPublicWallet, ephemeralAddress);
                }
                const contractV2 = contract_store_1.ContractStore.relayAdaptV2Contracts.getOrThrow(null, chain);
                return contractV2.getRelayAdaptParamsUnshieldBaseToken(dummyUnshieldTransactions, unshieldAddress, random31Bytes, sendWithPublicWallet);
            }
            case poi_types_1.TXIDVersion.V3_PoseidonMerkle: {
                const contractV3 = contract_store_1.ContractStore.relayAdaptV3Contracts.getOrThrow(null, chain);
                return contractV3.getRelayAdaptParamsUnshieldBaseToken(dummyUnshieldTransactions, unshieldAddress, random31Bytes);
            }
        }
        throw new Error('Unsupported txidVersion');
    }
    static getRelayAdaptParamsCrossContractCalls(txidVersion, chain, dummyUnshieldTransactions, crossContractCalls, relayShieldRequests, random, isBroadcasterTransaction, minGasLimit, isRelayAdapt7702 = false, ephemeralAddress) {
        switch (txidVersion) {
            case poi_types_1.TXIDVersion.V2_PoseidonMerkle: {
                if (isRelayAdapt7702) {
                    const contract7702 = contract_store_1.ContractStore.relayAdapt7702Contracts.getOrThrow(null, chain);
                    return contract7702.getRelayAdaptParamsCrossContractCalls(dummyUnshieldTransactions, crossContractCalls, relayShieldRequests, random, isBroadcasterTransaction, minGasLimit, ephemeralAddress);
                }
                const contractV2 = contract_store_1.ContractStore.relayAdaptV2Contracts.getOrThrow(null, chain);
                return contractV2.getRelayAdaptParamsCrossContractCalls(dummyUnshieldTransactions, crossContractCalls, relayShieldRequests, random, isBroadcasterTransaction, minGasLimit);
            }
            case poi_types_1.TXIDVersion.V3_PoseidonMerkle: {
                const contractV3 = contract_store_1.ContractStore.relayAdaptV3Contracts.getOrThrow(null, chain);
                return contractV3.getRelayAdaptParamsCrossContractCalls(dummyUnshieldTransactions, crossContractCalls, relayShieldRequests, random, isBroadcasterTransaction, minGasLimit);
            }
        }
        throw new Error('Unsupported txidVersion');
    }
    static estimateGasWithErrorHandler(txidVersion, provider, transaction, isRelayAdapt7702 = false) {
        switch (txidVersion) {
            case poi_types_1.TXIDVersion.V2_PoseidonMerkle: {
                if (isRelayAdapt7702) {
                    return relay_adapt_7702_1.RelayAdapt7702Contract.estimateGasWithErrorHandler(provider, transaction);
                }
                return relay_adapt_v2_1.RelayAdaptV2Contract.estimateGasWithErrorHandler(provider, transaction);
            }
            case poi_types_1.TXIDVersion.V3_PoseidonMerkle: {
                return relay_adapt_v3_1.RelayAdaptV3Contract.estimateGasWithErrorHandler(provider, transaction);
            }
        }
        throw new Error('Unsupported txidVersion');
    }
    static getRelayAdaptCallError(txidVersion, receiptLogs, isRelayAdapt7702 = false) {
        switch (txidVersion) {
            case poi_types_1.TXIDVersion.V2_PoseidonMerkle: {
                if (isRelayAdapt7702) {
                    return relay_adapt_7702_1.RelayAdapt7702Contract.getRelayAdaptCallError(receiptLogs);
                }
                return relay_adapt_v2_1.RelayAdaptV2Contract.getRelayAdaptCallError(receiptLogs);
            }
            case poi_types_1.TXIDVersion.V3_PoseidonMerkle: {
                return relay_adapt_v3_1.RelayAdaptV3Contract.getRelayAdaptCallError(receiptLogs);
            }
        }
        throw new Error('Unsupported txidVersion');
    }
    static parseRelayAdaptReturnValue(txidVersion, data, isRelayAdapt7702 = false) {
        switch (txidVersion) {
            case poi_types_1.TXIDVersion.V2_PoseidonMerkle: {
                if (isRelayAdapt7702) {
                    return relay_adapt_7702_1.RelayAdapt7702Contract.parseRelayAdaptReturnValue(data);
                }
                return relay_adapt_v2_1.RelayAdaptV2Contract.parseRelayAdaptReturnValue(data);
            }
            case poi_types_1.TXIDVersion.V3_PoseidonMerkle: {
                return relay_adapt_v3_1.RelayAdaptV3Contract.parseRelayAdaptReturnValue(data);
            }
        }
        throw new Error('Unsupported txidVersion');
    }
}
exports.RelayAdaptVersionedSmartContracts = RelayAdaptVersionedSmartContracts;
//# sourceMappingURL=relay-adapt-versioned-smart-contracts.js.map