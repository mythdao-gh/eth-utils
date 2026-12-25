"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RelayAdapt7702Contract = exports.RETURN_DATA_STRING_PREFIX = exports.RETURN_DATA_RELAY_ADAPT_STRING_PREFIX = void 0;
const ethers_1 = require("ethers");
const relay_adapt_helper_1 = require("../relay-adapt-helper");
const abi_1 = require("../../../abi/abi");
const note_util_1 = require("../../../note/note-util");
const constants_1 = require("../../../utils/constants");
const relay_adapt_7702_helper_1 = require("../relay-adapt-7702-helper");
const debugger_1 = __importDefault(require("../../../debugger/debugger"));
const constants_2 = require("../constants");
const relay_adapt_7702_signature_1 = require("../../../transaction/relay-adapt-7702-signature");
var RelayAdaptEvent;
(function (RelayAdaptEvent) {
    RelayAdaptEvent["CallError"] = "CallError";
})(RelayAdaptEvent || (RelayAdaptEvent = {}));
exports.RETURN_DATA_RELAY_ADAPT_STRING_PREFIX = '0x5c0dee5d';
exports.RETURN_DATA_STRING_PREFIX = '0x08c379a0';
class RelayAdapt7702Contract {
    contract;
    provider;
    relayAdapt7702Interface;
    executionType;
    address;
    /**
     * Connect to Railgun instance on network
     * @param relayAdaptV2ContractAddress - address of Railgun relay adapt contract
     * @param provider - Network provider
     */
    constructor(relayAdaptV2ContractAddress, provider, executionType = relay_adapt_7702_signature_1.DEFAULT_RELAY_ADAPT_7702_EXECUTION_TYPE) {
        this.address = relayAdaptV2ContractAddress;
        this.provider = provider;
        this.executionType = executionType;
        const relayAdapt7702ABI = executionType === relay_adapt_7702_signature_1.RelayAdapt7702ExecutionType.LegacyPreExecuteNonce
            ? abi_1.ABIRelayAdapt7702_Legacy_PreExecuteNonce
            : abi_1.ABIRelayAdapt7702;
        this.relayAdapt7702Interface = new ethers_1.Interface(relayAdapt7702ABI);
        this.contract = new ethers_1.Contract(relayAdaptV2ContractAddress, relayAdapt7702ABI, provider);
    }
    async populateShieldBaseToken(shieldRequest, authorization, signature, random31Bytes, ephemeralAddress, executeNonce) {
        void random31Bytes;
        const orderedCalls = await this.getOrderedCallsForShieldBaseToken(shieldRequest, ephemeralAddress);
        return this.populateRelayMulticall(orderedCalls, {
            value: shieldRequest.preimage.value,
        }, authorization, signature, ephemeralAddress, executeNonce);
    }
    async getOrderedCallsForShieldBaseToken(shieldRequest, ephemeralAddress) {
        const calls = await Promise.all([
            this.contract.wrapBase.populateTransaction(shieldRequest.preimage.value),
            this.populateRelayShields([shieldRequest]),
        ]);
        if (ephemeralAddress) {
            calls.forEach((call) => {
                if (call.to === this.address) {
                    // eslint-disable-next-line no-param-reassign
                    call.to = ephemeralAddress;
                }
            });
        }
        return calls;
    }
    async populateMulticall(calls, shieldRequests) {
        const orderedCalls = await this.getOrderedCallsForCrossContractCalls(calls, shieldRequests);
        return this.populateRelayMulticall(orderedCalls, {});
    }
    /**
     * @returns Populated transaction
     */
    populateRelayShields(shieldRequests) {
        return this.contract.shield.populateTransaction(shieldRequests);
    }
    async getOrderedCallsForUnshieldBaseToken(unshieldAddress, ephemeralAddress) {
        // Use 0x00 address ERC20 to represent base token.
        const baseTokenData = (0, note_util_1.getTokenDataERC20)(constants_1.ZERO_ADDRESS);
        // Automatically unwraps and unshields all tokens.
        const value = 0n;
        const baseTokenTransfer = {
            token: baseTokenData,
            to: unshieldAddress,
            value,
        };
        const calls = await Promise.all([
            this.contract.unwrapBase.populateTransaction(value),
            this.populateRelayTransfers([baseTokenTransfer]),
        ]);
        if (ephemeralAddress) {
            calls.forEach((call) => {
                if (call.to === this.address) {
                    // eslint-disable-next-line no-param-reassign
                    call.to = ephemeralAddress;
                }
            });
        }
        return calls;
    }
    async getRelayAdaptParamsUnshieldBaseToken(dummyTransactions, unshieldAddress, random, sendWithPublicWallet, ephemeralAddress) {
        void dummyTransactions;
        void unshieldAddress;
        void random;
        void sendWithPublicWallet;
        void ephemeralAddress;
        // 7702 binds execution via signature rather than proof adapt params.
        return relay_adapt_7702_helper_1.RelayAdapt7702Helper.getZeroAdaptParams();
    }
    async populateUnshieldBaseToken(transactions, unshieldAddress, random31Bytes, _useDummyProof, sendWithPublicWallet, authorization, signature, ephemeralAddress, executeNonce) {
        const orderedCalls = await this.getOrderedCallsForUnshieldBaseToken(unshieldAddress, ephemeralAddress);
        void random31Bytes;
        const requireSuccess = sendWithPublicWallet;
        return this.populateRelay(transactions, requireSuccess, orderedCalls, {}, BigInt(0), authorization, signature, ephemeralAddress, executeNonce);
    }
    /**
     * @returns Populated transaction
     */
    populateRelayTransfers(transfersData) {
        return this.contract.transfer.populateTransaction(transfersData);
    }
    async getOrderedCallsForCrossContractCalls(crossContractCalls, relayShieldRequests) {
        const orderedCallPromises = [...crossContractCalls];
        if (relayShieldRequests.length) {
            orderedCallPromises.push(await this.populateRelayShields(relayShieldRequests));
        }
        return orderedCallPromises;
    }
    static shouldRequireSuccessForCrossContractCalls(isGasEstimate, isBroadcasterTransaction) {
        // If the cross contract calls (multicalls) fail, the Broadcaster Fee and Shields should continue to process.
        // We should only !requireSuccess for production broadcaster transactions (not gas estimates).
        const continueAfterMulticallFailure = isBroadcasterTransaction && !isGasEstimate;
        return !continueAfterMulticallFailure;
    }
    async getRelayAdaptParamsCrossContractCalls(dummyUnshieldTransactions, crossContractCalls, relayShieldRequests, random, isBroadcasterTransaction, minGasLimit, ephemeralAddress) {
        void dummyUnshieldTransactions;
        void crossContractCalls;
        void relayShieldRequests;
        void random;
        void isBroadcasterTransaction;
        void minGasLimit;
        void ephemeralAddress;
        // 7702 binds execution via signature rather than proof adapt params.
        return relay_adapt_7702_helper_1.RelayAdapt7702Helper.getZeroAdaptParams();
    }
    async populateCrossContractCalls(unshieldTransactions, crossContractCalls, relayShieldRequests, random31Bytes, isGasEstimate, isBroadcasterTransaction, minGasLimit, authorization, signature, ephemeralAddress, executeNonce) {
        const orderedCalls = await this.getOrderedCallsForCrossContractCalls(crossContractCalls, relayShieldRequests);
        void random31Bytes;
        if (ephemeralAddress) {
            orderedCalls.forEach((call) => {
                if (call.to === this.address) {
                    // eslint-disable-next-line no-param-reassign
                    call.to = ephemeralAddress;
                }
            });
        }
        const requireSuccess = RelayAdapt7702Contract.shouldRequireSuccessForCrossContractCalls(isGasEstimate, isBroadcasterTransaction);
        const minimumGasLimit = minGasLimit ?? constants_2.MINIMUM_RELAY_ADAPT_CROSS_CONTRACT_CALLS_GAS_LIMIT_V2;
        const minGasLimitForContract = RelayAdapt7702Contract.getMinimumGasLimitForContract(minimumGasLimit);
        const populatedTransaction = await this.populateRelay(unshieldTransactions, requireSuccess, orderedCalls, {}, minGasLimitForContract, authorization, signature, ephemeralAddress, executeNonce);
        // Set default gas limit for cross-contract calls.
        populatedTransaction.gasLimit = minimumGasLimit;
        return populatedTransaction;
    }
    static getMinimumGasLimitForContract(minimumGasLimit) {
        // Contract call needs ~50,000-150,000 less gas than the gasLimit setting.
        // This can be more if there are complex UTXO sets for the unshield.
        return minimumGasLimit - 150000n;
    }
    static async estimateGasWithErrorHandler(provider, transaction) {
        try {
            const gasEstimate = await provider.estimateGas(transaction);
            return gasEstimate;
        }
        catch (cause) {
            if (!(cause instanceof Error)) {
                throw new Error('Non-error thrown from estimateGas', { cause });
            }
            const { callFailedIndexString, errorMessage } = RelayAdapt7702Contract.extractGasEstimateCallFailedIndexAndErrorText(cause);
            throw new Error(`RelayAdapt multicall failed at index ${callFailedIndexString}.`, {
                cause: new Error(errorMessage),
            });
        }
    }
    static extractGasEstimateCallFailedIndexAndErrorText(caught) {
        // Prefer the revert bytes the provider actually returned. The message scrape below
        // is keyed to `action="estimateGas"`, so it silently yields UNKNOWN for a revert
        // raised by any other action - `eth_call` most of all.
        const revertData = (0, relay_adapt_helper_1.revertDataFromProviderError)(caught);
        if (revertData != null) {
            try {
                const parsed = this.parseRelayAdaptReturnValue(revertData);
                if (parsed != null) {
                    return {
                        callFailedIndexString: parsed.callIndex?.toString() ?? 'UNKNOWN',
                        errorMessage: parsed.error,
                    };
                }
            }
            catch {
                // A truncated or otherwise malformed RelayAdapt payload makes the ABI decode throw.
                // This extractor must stay total: it runs inside estimateGas' catch block, so a throw
                // here escapes as a bare decode error instead of the multicall diagnostic. Fall through
                // to the message scrape below.
            }
        }
        const errorMessage = typeof caught === 'string' ? caught : caught.message;
        try {
            // Sample error text from ethers v6.4.0: 'execution reverted (unknown custom error) (action="estimateGas", data="0x5c0dee5d000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000400000000000000000000000000000000000000000000000000000000000000000", reason=null, transaction={ "data": "0x28223a77000000000000000000000000000000000000000000000000000000000000004000000000000000000000000000000000000000000000000000000000000007a00000000000000000000000000000000000000000000000000…00000000004640cd6086ade3e984b011b4e8c7cab9369b90499ab88222e673ec1ae4d2c3bf78ae96e95f9171653e5b1410273269edd64a0ab792a5d355093caa9cb92406125c7803a48028503783f2ab5e84f0ea270ce770860e436b77c942ed904a5d577d021cf0fd936183e0298175679d63d73902e116484e10c7b558d4dc84e113380500000000000000000000000000000000000000000000000000000000", "from": "0x000000000000000000000000000000000000dEaD", "to": "0x0355B7B8cb128fA5692729Ab3AAa199C1753f726" }, invocation=null, revert=null, code=CALL_EXCEPTION, version=6.4.0)'
            const prefixSplit = ` (action="estimateGas", data="`;
            const splitResult = errorMessage.split(prefixSplit);
            const callFailedMessage = splitResult[0]; // execution reverted (unknown custom error)
            const dataMessage = splitResult[1].split(`"`)[0]; // 0x5c0dee5d000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000400000000000000000000000000000000000000000000000000000000000000000
            const parsedDataMessage = this.parseRelayAdaptReturnValue(dataMessage);
            const callFailedIndexString = parsedDataMessage?.callIndex?.toString() ?? 'UNKNOWN';
            return {
                callFailedIndexString,
                errorMessage: `'${callFailedMessage}': ${parsedDataMessage?.error ?? dataMessage}`,
            };
        }
        catch (err) {
            return {
                callFailedIndexString: 'UNKNOWN',
                errorMessage,
            };
        }
    }
    /**
     * Generates Relay multicall given a list of ordered calls.
     * @returns populated transaction
     */
    async populateRelayMulticall(calls, overrides, authorization, signature, ephemeralAddress, executeNonce) {
        // Always requireSuccess when there is no Broadcaster payment.
        const requireSuccess = true;
        // Use empty transactions for pure multicall
        const transactions = [];
        return this.populateRelay(transactions, requireSuccess, calls, overrides, BigInt(0), authorization, signature, ephemeralAddress, executeNonce);
    }
    /**
     * Generates Relay multicall given a list of transactions and ordered calls.
     * @returns populated transaction
     */
    async populateRelay(transactions, requireSuccess, calls, overrides, minimumGasLimit = BigInt(0), authorization, signature, ephemeralAddress, executeNonceOverride) {
        const actionData = relay_adapt_7702_helper_1.RelayAdapt7702Helper.getActionData(requireSuccess, calls, minimumGasLimit);
        const sig = signature ?? '0x';
        const executeNonce = this.executionType === relay_adapt_7702_signature_1.RelayAdapt7702ExecutionType.ExecuteWithNonce
            ? executeNonceOverride ?? (await this.getExecuteNonce(ephemeralAddress))
            : undefined;
        const data = relay_adapt_7702_helper_1.RelayAdapt7702Helper.encodeExecute(this.relayAdapt7702Interface, transactions, actionData, sig, {
            executionType: this.executionType,
            executeNonce,
        });
        const populatedTransaction = {
            to: this.address,
            data,
            ...overrides,
        };
        if (ephemeralAddress) {
            populatedTransaction.to = ephemeralAddress;
        }
        if (authorization) {
            populatedTransaction.authorizationList = [authorization];
        }
        return populatedTransaction;
    }
    /**
     * Reads the RelayAdapt7702 execute nonce for the executing account. Callers
     * MUST read this once and pass the same value to both the execution signature
     * (RelayAdapt7702Helper.signExecutionAuthorization, via executionDetails.executeNonce)
     * and populateCrossContractCalls (executeNonce). Otherwise the signed nonce and
     * the encoded nonce diverge for any nonce > 0 and on-chain execution reverts.
     */
    async getExecuteNonce(ephemeralAddress) {
        const nonceContractAddress = ephemeralAddress ?? this.address;
        const nonceContract = new ethers_1.Contract(nonceContractAddress, abi_1.ABIRelayAdapt7702, this.provider);
        return nonceContract.nonce();
    }
    static getCallErrorTopic() {
        const iface = new ethers_1.Interface(abi_1.ABIRelayAdapt);
        return iface.encodeFilterTopics(RelayAdaptEvent.CallError, [])[0];
    }
    static getRelayAdaptCallError(receiptLogs) {
        const topic = this.getCallErrorTopic();
        try {
            for (const log of receiptLogs) {
                if (log.topics[0] === topic) {
                    const parsed = this.customRelayAdaptErrorParse(log.data);
                    if (parsed) {
                        return parsed.error;
                    }
                }
            }
        }
        catch (cause) {
            if (!(cause instanceof Error)) {
                throw new Error('Non-error thrown from getRelayAdaptCallError.', { cause });
            }
            const err = new Error('Relay Adapt log parsing error', { cause });
            debugger_1.default.error(err);
            throw err;
        }
        return undefined;
    }
    static parseRelayAdaptReturnValue(returnValue) {
        if (returnValue.match(exports.RETURN_DATA_RELAY_ADAPT_STRING_PREFIX)) {
            const strippedReturnValue = returnValue.replace(exports.RETURN_DATA_RELAY_ADAPT_STRING_PREFIX, '0x');
            return this.customRelayAdaptErrorParse(strippedReturnValue);
        }
        if (returnValue.match(exports.RETURN_DATA_STRING_PREFIX)) {
            return { error: this.parseRelayAdaptStringError(returnValue) };
        }
        return {
            error: `Not a RelayAdapt return value: must be prefixed with ${exports.RETURN_DATA_RELAY_ADAPT_STRING_PREFIX} or ${exports.RETURN_DATA_STRING_PREFIX}`,
        };
    }
    static customRelayAdaptErrorParse(data) {
        // Force parse as bytes
        const decoded = ethers_1.AbiCoder.defaultAbiCoder().decode(['uint256 callIndex', 'bytes revertReason'], data);
        const callIndex = Number(decoded[0]);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access
        const revertReasonBytes = decoded[1];
        // Map function to try parsing bytes as string
        const error = this.parseRelayAdaptStringError(revertReasonBytes);
        return { callIndex, error };
    }
    static parseRelayAdaptStringError(revertReason) {
        if (revertReason.match(exports.RETURN_DATA_STRING_PREFIX)) {
            const strippedReturnValue = revertReason.replace(exports.RETURN_DATA_STRING_PREFIX, '0x');
            const result = ethers_1.AbiCoder.defaultAbiCoder().decode(['string'], strippedReturnValue);
            return result[0];
        }
        try {
            const utf8 = (0, ethers_1.toUtf8String)(revertReason);
            if (utf8.length === 0) {
                throw new Error('No utf8 string parsed from revert reason.');
            }
            return utf8;
        }
        catch (err) {
            // eslint-disable-next-line @typescript-eslint/restrict-template-expressions
            return `Unknown Relay Adapt error: ${err?.message ?? err}`;
        }
    }
}
exports.RelayAdapt7702Contract = RelayAdapt7702Contract;
//# sourceMappingURL=relay-adapt-7702.js.map