"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.signExecutionAuthorization = exports.getExecutePayloadHash = exports.ZERO_7702_ADAPT_PARAMS = exports.ACTION_DATA_STRUCT_ABI = exports.TRANSACTION_STRUCT_ABI = exports.DEFAULT_RELAY_ADAPT_7702_EXECUTION_TYPE = exports.RelayAdapt7702ExecutionType = void 0;
const ethers_1 = require("ethers");
const RelayAdapt7702__factory_1 = require("../abi/typechain/factories/RelayAdapt7702__factory");
const is_defined_1 = require("../utils/is-defined");
var RelayAdapt7702ExecutionType;
(function (RelayAdapt7702ExecutionType) {
    RelayAdapt7702ExecutionType["ExecuteWithNonce"] = "ExecuteWithNonce";
    RelayAdapt7702ExecutionType["LegacyPreExecuteNonce"] = "LegacyPreExecuteNonce";
})(RelayAdapt7702ExecutionType || (exports.RelayAdapt7702ExecutionType = RelayAdapt7702ExecutionType = {}));
exports.DEFAULT_RELAY_ADAPT_7702_EXECUTION_TYPE = RelayAdapt7702ExecutionType.ExecuteWithNonce;
const iface = RelayAdapt7702__factory_1.RelayAdapt7702__factory.createInterface();
const executeFunc = iface.getFunction('execute');
if (!(0, is_defined_1.isDefined)(executeFunc)) {
    throw new Error('RelayAdapt7702: execute function not found in ABI');
}
// inputs[0] is Transaction[]
const transactionArrayType = executeFunc.inputs[0];
if (transactionArrayType.type !== 'tuple[]' || !transactionArrayType.arrayChildren) {
    throw new Error('RelayAdapt7702: execute input[0] is not Transaction[]');
}
exports.TRANSACTION_STRUCT_ABI = transactionArrayType.arrayChildren.format('full');
// inputs[1] is ActionData
const actionDataType = executeFunc.inputs[1];
if (actionDataType.type !== 'tuple') {
    throw new Error('RelayAdapt7702: execute input[1] is not ActionData');
}
exports.ACTION_DATA_STRUCT_ABI = actionDataType.format('full');
exports.ZERO_7702_ADAPT_PARAMS = '0x0000000000000000000000000000000000000000000000000000000000000000';
const getExecutePayloadHash = (transactions, actionData, executionDetails = {
    executionType: exports.DEFAULT_RELAY_ADAPT_7702_EXECUTION_TYPE,
    executeNonce: 0n,
}) => {
    const abiCoder = ethers_1.AbiCoder.defaultAbiCoder();
    const { executionType, executeNonce } = executionDetails;
    if (executionType === RelayAdapt7702ExecutionType.LegacyPreExecuteNonce) {
        const encodedLegacy = abiCoder.encode([`${exports.TRANSACTION_STRUCT_ABI}[]`, exports.ACTION_DATA_STRUCT_ABI], [transactions, actionData]);
        return (0, ethers_1.keccak256)(encodedLegacy);
    }
    if (executeNonce == null) {
        throw new Error('RelayAdapt7702 execute nonce required for nonce-aware execute.');
    }
    const encoded = abiCoder.encode([`${exports.TRANSACTION_STRUCT_ABI}[]`, exports.ACTION_DATA_STRUCT_ABI, 'uint256'], [transactions, actionData, executeNonce]);
    return (0, ethers_1.keccak256)(encoded);
};
exports.getExecutePayloadHash = getExecutePayloadHash;
/**
 * Signs the execution payload for RelayAdapt7702.
 * Payload: keccak256(abi.encode(transactions, actionData))
 * Signed as EIP-712 typed data using the ephemeral address as verifyingContract.
 * @param signer - The ephemeral key signer
 * @param transactions - Railgun transactions
 * @param actionData - Action data
 * @param chainId - Chain ID
 * @returns Signature string
 */
const signExecutionAuthorization = async (signer, transactions, actionData, chainId, executionDetails = {
    executionType: exports.DEFAULT_RELAY_ADAPT_7702_EXECUTION_TYPE,
    executeNonce: 0n,
}) => {
    const domain = {
        name: 'RelayAdapt7702',
        version: '1',
        chainId,
        verifyingContract: signer.address,
    };
    const types = {
        Execute: [{ name: 'payloadHash', type: 'bytes32' }],
    };
    return signer.signTypedData(domain, types, {
        payloadHash: (0, exports.getExecutePayloadHash)(transactions, actionData, executionDetails),
    });
};
exports.signExecutionAuthorization = signExecutionAuthorization;
//# sourceMappingURL=relay-adapt-7702-signature.js.map