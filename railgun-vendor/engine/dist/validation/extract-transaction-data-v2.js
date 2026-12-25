"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.extractERC20AmountFromTransactNote = exports.extractNPKFromCommitmentCiphertextV2 = exports.validateRelayAdapt7702ExecutionSignatureAdvisory = exports.extractRailgunTransactionDataFromTransactionRequestV2 = exports.extractFirstNoteERC20AmountMapFromTransactionRequestV2 = void 0;
const ethers_1 = require("ethers");
const abi_1 = require("../abi/abi");
const is_defined_1 = require("../utils/is-defined");
const debugger_1 = __importDefault(require("../debugger/debugger"));
const V2_events_1 = require("../contracts/railgun-smart-wallet/V2/V2-events");
const bytes_1 = require("../utils/bytes");
const formatted_types_1 = require("../models/formatted-types");
const ethers_2 = require("../utils/ethers");
const bound_params_1 = require("../transaction/bound-params");
const railgun_txid_1 = require("../transaction/railgun-txid");
const transact_note_1 = require("../note/transact-note");
const keys_utils_1 = require("../utils/keys-utils");
const poi_types_1 = require("../models/poi-types");
const relay_adapt_7702_signature_1 = require("../transaction/relay-adapt-7702-signature");
const relay_adapt_7702_validator_1 = require("./relay-adapt-7702-validator");
var TransactionName;
(function (TransactionName) {
    TransactionName["RailgunSmartWallet"] = "transact";
    TransactionName["RelayAdapt"] = "relay";
    TransactionName["RelayAdapt7702"] = "execute";
})(TransactionName || (TransactionName = {}));
const getABIsForTransaction = (transactionName, relayAdapt7702ExecutionType) => {
    switch (transactionName) {
        case TransactionName.RailgunSmartWallet:
            return [abi_1.ABIRailgunSmartWallet];
        case TransactionName.RelayAdapt:
            return [abi_1.ABIRelayAdapt];
        case TransactionName.RelayAdapt7702:
            if (relayAdapt7702ExecutionType === relay_adapt_7702_signature_1.RelayAdapt7702ExecutionType.LegacyPreExecuteNonce) {
                return [abi_1.ABIRelayAdapt7702_Legacy_PreExecuteNonce];
            }
            if (relayAdapt7702ExecutionType === relay_adapt_7702_signature_1.RelayAdapt7702ExecutionType.ExecuteWithNonce) {
                return [abi_1.ABIRelayAdapt7702];
            }
            return [abi_1.ABIRelayAdapt7702, abi_1.ABIRelayAdapt7702_Legacy_PreExecuteNonce];
    }
    throw new Error('Unsupported transactionName');
};
const getTransactionName = (useRelayAdapt, useRelayAdapt7702) => {
    if (useRelayAdapt7702) {
        return TransactionName.RelayAdapt7702;
    }
    if (useRelayAdapt) {
        return TransactionName.RelayAdapt;
    }
    return TransactionName.RailgunSmartWallet;
};
const extractFirstNoteERC20AmountMapFromTransactionRequestV2 = (chain, transactionRequest, useRelayAdapt, contractAddress, receivingViewingPrivateKey, receivingRailgunAddressData, tokenDataGetter, useRelayAdapt7702 = false, relayAdapt7702ExecutionType = undefined) => {
    const transactionName = getTransactionName(useRelayAdapt, useRelayAdapt7702);
    return extractFirstNoteERC20AmountMapV2(chain, transactionRequest, transactionName, contractAddress, receivingViewingPrivateKey, receivingRailgunAddressData, tokenDataGetter, relayAdapt7702ExecutionType);
};
exports.extractFirstNoteERC20AmountMapFromTransactionRequestV2 = extractFirstNoteERC20AmountMapFromTransactionRequestV2;
const extractRailgunTransactionDataFromTransactionRequestV2 = (chain, transactionRequest, useRelayAdapt, contractAddress, receivingViewingPrivateKey, receivingRailgunAddressData, tokenDataGetter, useRelayAdapt7702 = false, relayAdapt7702ExecutionType = undefined) => {
    const transactionName = getTransactionName(useRelayAdapt, useRelayAdapt7702);
    return extractRailgunTransactionDataV2(chain, transactionRequest, transactionName, contractAddress, receivingViewingPrivateKey, receivingRailgunAddressData, tokenDataGetter, relayAdapt7702ExecutionType);
};
exports.extractRailgunTransactionDataFromTransactionRequestV2 = extractRailgunTransactionDataFromTransactionRequestV2;
const parseTransactionWithABIs = (contractAddress, abis, transactionRequest) => {
    let lastError;
    for (const abi of abis) {
        try {
            const contract = new ethers_1.Contract(contractAddress, abi);
            const parsedTransaction = contract.interface.parseTransaction({
                data: transactionRequest.data ?? '',
                value: transactionRequest.value,
            });
            if (parsedTransaction) {
                return parsedTransaction;
            }
        }
        catch (cause) {
            if (cause instanceof Error) {
                lastError = cause;
            }
        }
    }
    if (lastError) {
        throw lastError;
    }
    throw new Error('No transaction parsable from request');
};
/**
 * Advisory check that the decoded RelayAdapt7702 execute calldata carries an execution
 * signature that recovers to the executing (ephemeral) account. For the 7702 path the
 * extractor's contractAddress is the ephemeral account (it is asserted to equal the tx
 * `to`), which is the EIP-712 verifyingContract, so it is the expected signer.
 *
 * This is intentionally NOT fail-closed: decoded calldata may not re-encode byte-identically
 * (e.g. commitmentCiphertext shape), so a mismatch is a diagnostic signal, not a gate.
 * Promote to fail-closed only after verifying re-encode fidelity end-to-end against the
 * deployed contract.
 */
const validateRelayAdapt7702ExecutionSignatureAdvisory = (chain, expectedSigner, 
// eslint-disable-next-line @typescript-eslint/no-explicit-any
args) => {
    try {
        const { _signature: signature } = args;
        if (!(0, is_defined_1.isDefined)(signature) || signature.length <= 2) {
            // No real signature present (e.g. gas estimate); nothing to validate.
            return;
        }
        const { _nonce: nonce, _transactions: transactions, _actionData: actionData } = args;
        const hasNonce = (0, is_defined_1.isDefined)(nonce);
        relay_adapt_7702_validator_1.RelayAdapt7702Validator.validateExecution(transactions, actionData, signature, BigInt(chain.id), expectedSigner, {
            executionType: hasNonce
                ? relay_adapt_7702_signature_1.RelayAdapt7702ExecutionType.ExecuteWithNonce
                : relay_adapt_7702_signature_1.RelayAdapt7702ExecutionType.LegacyPreExecuteNonce,
            executeNonce: hasNonce ? BigInt(nonce) : undefined,
        });
    }
    catch (cause) {
        debugger_1.default.error(new Error(`Advisory: RelayAdapt7702 execution signature did not validate for ${chain.type}:${chain.id}`, { cause: cause instanceof Error ? cause : undefined }), true);
    }
};
exports.validateRelayAdapt7702ExecutionSignatureAdvisory = validateRelayAdapt7702ExecutionSignatureAdvisory;
const getRailgunTransactionRequestsV2 = (chain, transactionRequest, transactionName, contractAddress, relayAdapt7702ExecutionType, runExecutionSignatureCheck = false) => {
    const abis = getABIsForTransaction(transactionName, relayAdapt7702ExecutionType);
    if (!transactionRequest.to ||
        transactionRequest.to.toLowerCase() !== contractAddress.toLowerCase()) {
        throw new Error(`Invalid contract address: got ${transactionRequest.to}, expected ${contractAddress} for network ${chain.type}:${chain.id}`);
    }
    const parsedTransaction = parseTransactionWithABIs(contractAddress, abis, transactionRequest);
    if (parsedTransaction.name !== transactionName) {
        throw new Error(`Contract method ${parsedTransaction.name} invalid: expected ${transactionName}`);
    }
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
    const args = (0, ethers_2.recursivelyDecodeResult)(parsedTransaction.args);
    if (transactionName === TransactionName.RelayAdapt7702 && runExecutionSignatureCheck) {
        // Advisory only: surface (do not reject on) a bad 7702 execution signature.
        // Run once (txid-extraction pass) to avoid double-logging on the fee pass.
        (0, exports.validateRelayAdapt7702ExecutionSignatureAdvisory)(chain, contractAddress, args);
    }
    // eslint-disable-next-line no-underscore-dangle
    const railgunTxs = args._transactions;
    for (const railgunTx of railgunTxs) {
        if (!('length' in railgunTx.boundParams.commitmentCiphertext)) {
            // 'commitmentCiphertext' is potentially parsed as an object.
            railgunTx.boundParams.commitmentCiphertext = [];
        }
    }
    return railgunTxs;
};
const extractFirstNoteERC20AmountMapV2 = async (chain, transactionRequest, transactionName, contractAddress, receivingViewingPrivateKey, receivingRailgunAddressData, tokenDataGetter, relayAdapt7702ExecutionType) => {
    const erc20PaymentAmounts = {};
    const railgunTxs = getRailgunTransactionRequestsV2(chain, transactionRequest, transactionName, contractAddress, relayAdapt7702ExecutionType);
    await Promise.all(railgunTxs.map(async (railgunTx) => {
        const { commitments, boundParams } = railgunTx;
        // Extract first commitment (index 0)
        const index = 0;
        const commitmentCiphertextStructOutput = boundParams.commitmentCiphertext[index];
        const commitmentHash = commitments[index];
        if (!(0, is_defined_1.isDefined)(commitmentCiphertextStructOutput)) {
            debugger_1.default.log('no ciphertext found for commitment at index 0');
            return;
        }
        const commitmentCiphertext = V2_events_1.V2Events.formatCommitmentCiphertext(commitmentCiphertextStructOutput);
        const decryptedReceiverNote = await decryptReceiverNoteSafeV2(chain, commitmentCiphertext, receivingViewingPrivateKey, receivingRailgunAddressData, tokenDataGetter);
        const erc20PaymentAmount = await (0, exports.extractERC20AmountFromTransactNote)(decryptedReceiverNote, commitmentHash, receivingRailgunAddressData);
        if (!(0, is_defined_1.isDefined)(erc20PaymentAmount)) {
            return;
        }
        const { tokenAddress, amount } = erc20PaymentAmount;
        erc20PaymentAmounts[tokenAddress] ??= 0n;
        erc20PaymentAmounts[tokenAddress] += amount;
    }));
    return erc20PaymentAmounts;
};
const extractRailgunTransactionDataV2 = async (chain, transactionRequest, transactionName, contractAddress, receivingViewingPrivateKey, receivingRailgunAddressData, tokenDataGetter, relayAdapt7702ExecutionType) => {
    const railgunTxs = getRailgunTransactionRequestsV2(chain, transactionRequest, transactionName, contractAddress, relayAdapt7702ExecutionType, true);
    const extractedRailgunTransactionData = await Promise.all(railgunTxs.map(async (railgunTx, railgunTxIndex) => {
        const { commitments, nullifiers, boundParams } = railgunTx;
        const boundParamsHash = bytes_1.ByteUtils.nToHex((0, bound_params_1.hashBoundParamsV2)(boundParams), bytes_1.ByteLength.UINT_256, true);
        const railgunTxid = (0, railgun_txid_1.getRailgunTransactionIDHex)({
            nullifiers,
            commitments,
            boundParamsHash,
        });
        if (railgunTxIndex > 0) {
            return {
                railgunTxid,
                utxoTreeIn: boundParams.treeNumber,
                firstCommitmentNotePublicKey: undefined,
                firstCommitment: commitments[0],
            };
        }
        // Extract first commitment (index 0)
        const index = 0;
        const commitmentCiphertextStructOutput = boundParams.commitmentCiphertext[index];
        if (!(0, is_defined_1.isDefined)(commitmentCiphertextStructOutput)) {
            throw new Error('No ciphertext found for commitment at index 0');
        }
        const commitmentCiphertext = V2_events_1.V2Events.formatCommitmentCiphertext(commitmentCiphertextStructOutput);
        // Get NPK for first note, if addressed to current wallet.
        const firstCommitmentNotePublicKey = await (0, exports.extractNPKFromCommitmentCiphertextV2)(chain, commitmentCiphertext, receivingViewingPrivateKey, receivingRailgunAddressData, tokenDataGetter);
        return {
            railgunTxid,
            utxoTreeIn: boundParams.treeNumber,
            firstCommitmentNotePublicKey,
            firstCommitment: commitments[0],
        };
    }));
    return extractedRailgunTransactionData;
};
const decryptReceiverNoteSafeV2 = async (chain, commitmentCiphertext, receivingViewingPrivateKey, receivingRailgunAddressData, tokenDataGetter) => {
    try {
        const blindedSenderViewingKey = bytes_1.ByteUtils.hexStringToBytes(commitmentCiphertext.blindedSenderViewingKey);
        const blindedReceiverViewingKey = bytes_1.ByteUtils.hexStringToBytes(commitmentCiphertext.blindedReceiverViewingKey);
        const sharedKey = await (0, keys_utils_1.getSharedSymmetricKey)(receivingViewingPrivateKey, blindedSenderViewingKey);
        if (!sharedKey) {
            debugger_1.default.log('invalid sharedKey');
            return undefined;
        }
        const note = await transact_note_1.TransactNote.decrypt(poi_types_1.TXIDVersion.V2_PoseidonMerkle, chain, receivingRailgunAddressData, commitmentCiphertext.ciphertext, sharedKey, commitmentCiphertext.memo, commitmentCiphertext.annotationData, blindedReceiverViewingKey, // blindedReceiverViewingKey
        blindedSenderViewingKey, // blindedSenderViewingKey
        undefined, // senderRandom - not used
        false, // isSentNote
        false, // isLegacyDecryption
        tokenDataGetter, undefined, // blockNumber - not used
        undefined);
        return note;
    }
    catch (cause) {
        const ignoreInTests = true;
        debugger_1.default.error(new Error('Failed to decrypt receiver note safe V2', { cause }), ignoreInTests);
        return undefined;
    }
};
const extractNPKFromCommitmentCiphertextV2 = async (chain, commitmentCiphertext, receivingViewingPrivateKey, receivingRailgunAddressData, tokenDataGetter) => {
    const decryptedReceiverNote = await decryptReceiverNoteSafeV2(chain, commitmentCiphertext, receivingViewingPrivateKey, receivingRailgunAddressData, tokenDataGetter);
    return decryptedReceiverNote?.notePublicKey;
};
exports.extractNPKFromCommitmentCiphertextV2 = extractNPKFromCommitmentCiphertextV2;
const extractERC20AmountFromTransactNote = async (decryptedReceiverNote, commitmentHash, receivingRailgunAddressData) => {
    if (!decryptedReceiverNote) {
        // Addressed to us, but different note than fee.
        debugger_1.default.log('invalid decryptedReceiverNote');
        return undefined;
    }
    if (decryptedReceiverNote.receiverAddressData.masterPublicKey !==
        receivingRailgunAddressData.masterPublicKey) {
        debugger_1.default.log('invalid masterPublicKey');
        return undefined;
    }
    const noteHash = bytes_1.ByteUtils.nToHex(decryptedReceiverNote.hash, bytes_1.ByteLength.UINT_256);
    const commitHash = bytes_1.ByteUtils.formatToByteLength(commitmentHash, bytes_1.ByteLength.UINT_256);
    if (noteHash !== commitHash) {
        debugger_1.default.log('invalid commitHash');
        return undefined;
    }
    const { tokenData } = decryptedReceiverNote;
    if (tokenData.tokenType !== formatted_types_1.TokenType.ERC20) {
        debugger_1.default.log('not an erc20');
        return undefined;
    }
    const tokenAddress = bytes_1.ByteUtils.formatToByteLength(tokenData.tokenAddress, bytes_1.ByteLength.Address, true).toLowerCase();
    const amount = decryptedReceiverNote.value;
    return {
        tokenAddress,
        amount,
    };
};
exports.extractERC20AmountFromTransactNote = extractERC20AmountFromTransactNote;
//# sourceMappingURL=extract-transaction-data-v2.js.map