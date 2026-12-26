"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TransactionBatch = exports.GAS_ESTIMATE_VARIANCE_DUMMY_TO_ACTUAL_TRANSACTION = void 0;
const bytes_1 = require("../utils/bytes");
const simple_solutions_1 = require("../solutions/simple-solutions");
const transaction_1 = require("./transaction");
const formatted_types_1 = require("../models/formatted-types");
const complex_solutions_1 = require("../solutions/complex-solutions");
const clear_sign_verify_1 = require("./clear-sign-verify");
const utxos_1 = require("../solutions/utxos");
const debugger_1 = __importDefault(require("../debugger/debugger"));
const spending_group_extractor_1 = require("../solutions/spending-group-extractor");
const stringify_1 = require("../utils/stringify");
const transact_note_1 = require("../note/transact-note");
const models_1 = require("../models");
const note_util_1 = require("../note/note-util");
const wallet_1 = require("../wallet");
const hardware_wallet_1 = require("../wallet/hardware-wallet");
const clear_sign_1 = require("../wallet/clear-sign");
const is_defined_1 = require("../utils/is-defined");
const poi_1 = require("../poi");
const memo_1 = require("../note/memo");
const wallet_info_1 = __importDefault(require("../wallet/wallet-info"));
const constants_1 = require("../utils/constants");
exports.GAS_ESTIMATE_VARIANCE_DUMMY_TO_ACTUAL_TRANSACTION = 9000;
class TransactionBatch {
    adaptID = {
        contract: '0x0000000000000000000000000000000000000000',
        parameters: bytes_1.HashZero,
    };
    chain;
    outputs = [];
    unshieldDataMap = {};
    overallBatchMinGasPrice;
    /**
     * Create TransactionBatch Object
     * @param chain - chain type/id of network
     */
    constructor(chain, overallBatchMinGasPrice = BigInt(0)) {
        this.chain = chain;
        this.overallBatchMinGasPrice = overallBatchMinGasPrice;
    }
    addOutput(output) {
        this.outputs.push(output);
    }
    resetOutputs() {
        this.outputs = [];
    }
    addUnshieldData(unshieldData) {
        const tokenHash = (0, note_util_1.getTokenDataHash)(unshieldData.tokenData);
        if ((0, is_defined_1.isDefined)(this.unshieldDataMap[tokenHash])) {
            throw new Error('You may only call .addUnshieldData once per token for a given TransactionBatch.');
        }
        if (unshieldData.value === 0n) {
            throw new Error('Unshield value must be greater than 0.');
        }
        this.unshieldDataMap[tokenHash] = unshieldData;
    }
    resetUnshieldData() {
        this.unshieldDataMap = {};
    }
    unshieldTotal(tokenHash) {
        return (0, is_defined_1.isDefined)(this.unshieldDataMap[tokenHash])
            ? this.unshieldDataMap[tokenHash].value
            : BigInt(0);
    }
    setAdaptID(adaptID) {
        this.adaptID = adaptID;
    }
    getOutputTokenDatas() {
        const tokenHashes = [];
        const tokenDatas = [];
        const outputTokenDatas = this.outputs.map((output) => output.tokenData);
        const unshieldTokenDatas = Object.values(this.unshieldDataMap).map((output) => output.tokenData);
        for (const tokenData of [...outputTokenDatas, ...unshieldTokenDatas]) {
            const tokenHash = (0, note_util_1.getTokenDataHash)(tokenData);
            if (!tokenHashes.includes(tokenHash)) {
                tokenHashes.push(tokenHash);
                tokenDatas.push(tokenData);
            }
        }
        return tokenDatas;
    }
    async generateValidSpendingSolutionGroupsAllOutputs(wallet, txidVersion, originShieldTxidForSpendabilityOverride, envelopeOverride) {
        const tokenDatas = this.getOutputTokenDatas();
        const spendingSolutionGroupsPerToken = await Promise.all(tokenDatas.map((tokenData) => this.generateValidSpendingSolutionGroups(wallet, txidVersion, tokenData, originShieldTxidForSpendabilityOverride, envelopeOverride)));
        return spendingSolutionGroupsPerToken.flat();
    }
    /**
     * Generates spending solution groups for outputs
     * @param wallet - wallet to spend from
     */
    async generateValidSpendingSolutionGroups(wallet, txidVersion, tokenData, originShieldTxidForSpendabilityOverride, envelopeOverride) {
        const tokenHash = (0, note_util_1.getTokenDataHash)(tokenData);
        const tokenOutputs = this.outputs.filter((output) => output.tokenHash === tokenHash);
        const outputTotal = transact_note_1.TransactNote.calculateTotalNoteValues(tokenOutputs);
        // Calculate total required to be supplied by UTXOs
        const totalRequired = outputTotal + this.unshieldTotal(tokenHash);
        const balanceBucketFilter = await poi_1.POI.getSpendableBalanceBuckets(this.chain);
        const treeSortedBalances = await wallet.balancesByTreeForToken(txidVersion, this.chain, tokenHash, balanceBucketFilter, originShieldTxidForSpendabilityOverride);
        const tokenBalance = wallet_1.AbstractWallet.tokenBalanceAcrossAllTrees(treeSortedBalances);
        // Check if wallet balance is enough to cover this transaction
        if (totalRequired > tokenBalance) {
            debugger_1.default.log(`Token balance too low: token hash ${tokenHash}`);
            debugger_1.default.log(`totalRequired: ${totalRequired}`);
            debugger_1.default.log(`tokenBalance: ${tokenBalance}`);
            switch (tokenData.tokenType) {
                case formatted_types_1.TokenType.ERC20: {
                    const broadcasterFeeOutput = tokenOutputs.find((output) => output.outputType === formatted_types_1.OutputType.BroadcasterFee);
                    const amountRequiredMessage = broadcasterFeeOutput
                        ? `${totalRequired.toString()} (includes ${broadcasterFeeOutput.value.toString()} Broadcaster Fee)`
                        : totalRequired.toString();
                    if ((0, is_defined_1.isDefined)(originShieldTxidForSpendabilityOverride)) {
                        throw new Error(`RAILGUN balance too low for ${tokenData.tokenAddress} from shield origin txid ${originShieldTxidForSpendabilityOverride}. Amount required: ${amountRequiredMessage}. Amount available: ${tokenBalance.toString()}. Only notes still waiting for their Private POI, or blocked by it, can be unshielded to origin.`);
                    }
                    throw new Error(`RAILGUN spendable private balance too low for ${tokenData.tokenAddress}. Amount required: ${amountRequiredMessage}. Balance: ${tokenBalance.toString()}.`);
                }
                case formatted_types_1.TokenType.ERC721:
                case formatted_types_1.TokenType.ERC1155:
                    throw new Error(`RAILGUN spendable private NFT balance too low.`);
            }
        }
        // Unshield-to-origin returns a shield's notes whole: only unshields, with no private outputs,
        // such as a transfer or a broadcaster fee, and no change.
        if ((0, is_defined_1.isDefined)(originShieldTxidForSpendabilityOverride)) {
            if (tokenOutputs.length > 0) {
                throw new Error(`Unshield-to-origin takes no private outputs, only unshields of the notes from shield origin txid ${originShieldTxidForSpendabilityOverride}.`);
            }
            if (totalRequired !== tokenBalance) {
                throw new Error(`Unshield-to-origin must unshield every note of ${tokenData.tokenAddress} from shield origin txid ${originShieldTxidForSpendabilityOverride} whole. Amount required: ${totalRequired.toString()}. Notes: ${tokenBalance.toString()}.`);
            }
        }
        // Bound solution generation to what this wallet's signer can actually sign. For a
        // clear-signing Ledger this is tighter than the circuit envelope, and discovering it
        // at sign time would mean rejecting a batch the user already approved.
        //
        // `envelopeOverride` is how the batch drives one attempt of the clear-then-blind
        // fallback: the resolver re-runs generation under each candidate envelope. Absent an
        // override the wallet's own preferred envelope stands, which keeps every caller that
        // does not care about signing mode behaving exactly as before.
        const signingEnvelope = envelopeOverride ?? wallet.signingEnvelope;
        // If single group possible, return it.
        const singleSpendingSolutionGroup = this.createSimpleSpendingSolutionGroupsIfPossible(tokenData, tokenHash, tokenOutputs, treeSortedBalances, totalRequired, signingEnvelope);
        if (singleSpendingSolutionGroup) {
            return [singleSpendingSolutionGroup];
        }
        // Single group not possible - need a more complex model.
        return this.createComplexSatisfyingSpendingSolutionGroups(tokenData, tokenOutputs, treeSortedBalances, signingEnvelope);
    }
    createSimpleSpendingSolutionGroupsIfPossible(tokenData, tokenHash, tokenOutputs, treeSortedBalances, totalRequired, signingEnvelope) {
        try {
            const { utxos, spendingTree, amount } = TransactionBatch.createSimpleSatisfyingUTXOGroup(treeSortedBalances, totalRequired, signingEnvelope);
            if (amount < totalRequired) {
                throw new Error('Could not find UTXOs to satisfy required amount.');
            }
            const unshieldValue = this.unshieldTotal(tokenHash);
            const spendingSolutionGroup = {
                utxos,
                spendingTree,
                unshieldValue,
                tokenOutputs,
                tokenData,
            };
            return spendingSolutionGroup;
        }
        catch (err) {
            return undefined;
        }
    }
    /**
     * Finds exact group of UTXOs above required amount.
     */
    static createSimpleSatisfyingUTXOGroup(treeSortedBalances, amountRequired, signingEnvelope) {
        let spendingTree;
        let utxos;
        // Find first tree with spending solutions.
        for (const [tree, treeBalance] of treeSortedBalances.entries()) {
            if (!(0, is_defined_1.isDefined)(treeBalance))
                continue;
            const solutions = (0, simple_solutions_1.findExactSolutionsOverTargetValue)(treeBalance, amountRequired, signingEnvelope);
            if (!(0, is_defined_1.isDefined)(solutions))
                continue;
            spendingTree = tree;
            utxos = solutions;
        }
        if (utxos == null || spendingTree == null) {
            throw new Error('No spending solutions found. Must use complex UTXO aggregator.');
        }
        return {
            utxos,
            spendingTree,
            amount: (0, utxos_1.calculateTotalSpend)(utxos),
        };
    }
    /**
     * Finds array of UTXOs groups that satisfies the required amount, excluding an already-used array of UTXO IDs.
     */
    createComplexSatisfyingSpendingSolutionGroups(tokenData, tokenOutputs, treeSortedBalances, signingEnvelope) {
        const spendingSolutionGroups = [];
        const excludedUTXOIDPositions = [];
        const remainingTokenOutputs = [...tokenOutputs];
        while (remainingTokenOutputs.length > 0) {
            const transactSpendingSolutionGroups = (0, complex_solutions_1.createSpendingSolutionsForValue)(treeSortedBalances, remainingTokenOutputs, excludedUTXOIDPositions, false, // isUnshield
            signingEnvelope);
            if (!transactSpendingSolutionGroups.length) {
                break;
            }
            spendingSolutionGroups.push(...transactSpendingSolutionGroups);
        }
        if (remainingTokenOutputs.length > 0) {
            throw new Error('Could not find enough UTXOs to satisfy transfer.');
        }
        const tokenHash = (0, note_util_1.getTokenDataHash)(tokenData);
        if ((0, is_defined_1.isDefined)(this.unshieldDataMap[tokenHash])) {
            const value = this.unshieldTotal(tokenHash);
            const nullUnshieldNote = transact_note_1.TransactNote.createNullUnshieldNote(tokenData, value);
            const unshieldTokenOutputs = [nullUnshieldNote];
            const unshieldSpendingSolutionGroups = (0, complex_solutions_1.createSpendingSolutionsForValue)(treeSortedBalances, unshieldTokenOutputs, excludedUTXOIDPositions, true, // isUnshield
            signingEnvelope);
            if (!unshieldSpendingSolutionGroups.length) {
                throw new Error('Could not find enough UTXOs to satisfy unshield.');
            }
            spendingSolutionGroups.push(...unshieldSpendingSolutionGroups);
        }
        return spendingSolutionGroups;
    }
    /** Outputs of the transaction built from a group: its notes, change if any, an unshield. */
    static outputCount(spendingSolutionGroup) {
        const { utxos, tokenOutputs, unshieldValue } = spendingSolutionGroup;
        const totalOut = transact_note_1.TransactNote.calculateTotalNoteValues(tokenOutputs) + unshieldValue;
        const hasChange = (0, utxos_1.calculateTotalSpend)(utxos) > totalOut;
        return tokenOutputs.length + (hasChange ? 1 : 0) + (unshieldValue > 0n ? 1 : 0);
    }
    static getChangeOutput(wallet, spendingSolutionGroup) {
        const totalIn = (0, utxos_1.calculateTotalSpend)(spendingSolutionGroup.utxos);
        const totalOutputNoteValues = transact_note_1.TransactNote.calculateTotalNoteValues(spendingSolutionGroup.tokenOutputs);
        const totalOut = totalOutputNoteValues + spendingSolutionGroup.unshieldValue;
        const change = totalIn - totalOut;
        if (change < 0n) {
            throw new Error('Negative change value - transaction not possible.');
        }
        const requiresChangeOutput = change > 0n;
        const changeOutput = requiresChangeOutput
            ? transact_note_1.TransactNote.createTransfer(wallet.addressKeys, // Receiver
            wallet.addressKeys, // Sender
            change, spendingSolutionGroup.tokenData, true, // showSenderAddressToRecipient
            formatted_types_1.OutputType.Change, undefined)
            : undefined;
        return changeOutput;
    }
    /**
     * Generate proofs and return serialized transactions
     * @param prover - prover to use
     * @param wallet - wallet to spend from
     * @param encryptionKey - encryption key for wallet
     * @returns serialized transaction
     */
    /**
     * Can this batch be clear-signed at all, independently of UTXO shape?
     *
     * Shape is the envelope's job. These are the properties that no choice of UTXOs can fix,
     * so they must disqualify clear-signing *before* solution generation runs — otherwise
     * `prefer` would select under the narrow envelope, succeed, and then throw at sign time
     * instead of falling back, which is precisely the downgrade the mode exists to make
     * automatic.
     */
    clearSignDisqualification(txidVersion) {
        if (txidVersion !== models_1.TXIDVersion.V2_PoseidonMerkle) {
            return `CLEAR_SIGN is only implemented for ${models_1.TXIDVersion.V2_PoseidonMerkle}`;
        }
        const memoOutput = this.outputs.find((output) => (0, is_defined_1.isDefined)(output.memoText) && output.memoText.length > 0);
        if ((0, is_defined_1.isDefined)(memoOutput)) {
            return 'CLEAR_SIGN does not support memo text on transact outputs';
        }
        return undefined;
    }
    /**
     * Pick the signing mode for this batch and produce the solution groups that go with it.
     *
     * Clear-signing is shape-limited; blind signing covers effectively every circuit. A
     * device that can do the former can always do the latter, so this walks the wallet's
     * attempts in preference order and keeps the first whose envelope can actually satisfy
     * the request. The chosen mode and the groups are returned together because they are one
     * decision: signing groups selected under a different envelope than the mode assumes is
     * the failure the envelope exists to prevent.
     *
     * All-or-nothing per batch, deliberately. A batch spanning several tokens could in
     * principle clear-sign one transaction and blind-sign another, but batch approval is a
     * single device interaction whose payload would then have to describe both kinds — a
     * device contract that cannot be validated without firmware. Mixed-mode batches are a
     * follow-up, not an accident to fall into here.
     */
    async resolveSigningAttempt(wallet, txidVersion, originShieldTxidForSpendabilityOverride) {
        const disqualification = this.clearSignDisqualification(txidVersion);
        const attempts = wallet.signingAttempts.filter((attempt) => !attempt.useClearSign || !(0, is_defined_1.isDefined)(disqualification));
        if (!attempts.length) {
            // Only reachable with mode 'require' on a batch that can never be clear-signed.
            // Failing loudly is the point of 'require'.
            throw new Error(`Clear-signing is required for this wallet but not possible for this batch: ${disqualification ?? 'no signing mode available'}.`);
        }
        let lastError;
        for (const attempt of attempts) {
            try {
                // eslint-disable-next-line no-await-in-loop
                const spendingSolutionGroups = await this.generateValidSpendingSolutionGroupsAllOutputs(wallet, txidVersion, originShieldTxidForSpendabilityOverride, attempt.envelope);
                if (attempt.useClearSign) {
                    // The envelope bounds only the input count during selection. The device also
                    // caps the outputs and inputs plus outputs, so check each transaction's whole
                    // shape here, where failing still lets the next attempt run.
                    for (const spendingSolutionGroup of spendingSolutionGroups) {
                        (0, clear_sign_1.assertClearSignShape)(spendingSolutionGroup.utxos.length, TransactionBatch.outputCount(spendingSolutionGroup));
                    }
                }
                if (attempt.maxTransactions !== undefined &&
                    spendingSolutionGroups.length > attempt.maxTransactions) {
                    // Satisfiable, but only by splitting into more transactions than this attempt
                    // accepts — and each one is a separate device approval.
                    throw new Error(`Signing mode needs ${spendingSolutionGroups.length} transactions, at most ${attempt.maxTransactions} accepted.`);
                }
                return { attempt, spendingSolutionGroups };
            }
            catch (err) {
                lastError = err instanceof Error ? err : new Error((0, stringify_1.stringifySafe)(err));
                debugger_1.default.log(`Signing mode ${attempt.useClearSign ? 'clear-sign' : 'blind-sign'} could not satisfy this batch: ${lastError.message}`);
            }
        }
        // Every attempt failed. Surface the last error, which is the widest envelope tried and
        // therefore the most informative about why the batch is unsatisfiable at all.
        throw lastError ?? new Error('No signing mode could satisfy this batch.');
    }
    async generateTransactions(prover, wallet, txidVersion, encryptionKey, progressCallback, shouldGeneratePreTransactionPOIs, originShieldTxidForSpendabilityOverride, mnemonicPassword) {
        const { attempt: signingAttempt, spendingSolutionGroups } = await this.resolveSigningAttempt(wallet, txidVersion, originShieldTxidForSpendabilityOverride);
        debugger_1.default.log('Actual spending solution groups:');
        debugger_1.default.log((0, stringify_1.stringifySafe)((0, spending_group_extractor_1.serializeExtractedSpendingSolutionGroupsData)((0, spending_group_extractor_1.extractSpendingSolutionGroupsData)(spendingSolutionGroups))));
        const provedTransactions = [];
        const preTransactionPOIsPerTxidLeafPerList = {};
        const activeListKeys = poi_1.POI.getActiveListKeys();
        const transactionDatas = spendingSolutionGroups.map((spendingSolutionGroup) => {
            const changeOutput = TransactionBatch.getChangeOutput(wallet, spendingSolutionGroup);
            if ((0, is_defined_1.isDefined)(originShieldTxidForSpendabilityOverride) && changeOutput) {
                throw new Error(`Unshield-to-origin produced a change output: every note of ${spendingSolutionGroup.tokenData.tokenAddress} from shield origin txid ${originShieldTxidForSpendabilityOverride} must be spent whole.`);
            }
            const transaction = this.generateTransactionForSpendingSolutionGroup(spendingSolutionGroup, changeOutput);
            const outputTypes = spendingSolutionGroup.tokenOutputs.map((output) => output.outputType);
            if (changeOutput) {
                outputTypes.push(formatted_types_1.OutputType.Change);
            }
            return {
                transaction,
                outputTypes,
                utxos: spendingSolutionGroup.utxos,
                hasUnshield: spendingSolutionGroup.unshieldValue > 0n,
            };
        });
        const { walletSource } = wallet_info_1.default;
        const orderedOutputTypes = transactionDatas.map(({ outputTypes }) => outputTypes).flat();
        const globalBoundParams = {
            minGasPrice: this.overallBatchMinGasPrice,
            chainID: this.chain.id,
            senderCiphertext: memo_1.Memo.createSenderAnnotationEncryptedV3(walletSource, orderedOutputTypes, wallet.viewingKeyPair.privateKey),
            to: constants_1.ZERO_ADDRESS, // TODO-V3: Add RelayAdapt contract address
            data: '0x', // TODO-V3: Add RelayAdapt encoded calldata
        };
        // Comes from the resolved attempt, not from the wallet flag: under `prefer` the batch
        // may have fallen back to the default envelope, and signing it clear would then hand
        // the device a shape it cannot take.
        const { useClearSign } = signingAttempt;
        // Only a HardwareWallet ever offers a clear-signing attempt, so this cannot fire from
        // the resolver alone. It is here because the alternative to an explicit throw is the
        // branch below silently falling through to a blind signature on a batch that was
        // selected, approved and displayed as clear-signed.
        const clearSignWallet = wallet instanceof wallet_1.HardwareWallet ? wallet : undefined;
        if (useClearSign && !(0, is_defined_1.isDefined)(clearSignWallet)) {
            throw new Error('Clear-signing was resolved for a wallet that cannot clear-sign.');
        }
        const generatedRequests = [];
        for (const { transaction, utxos, hasUnshield } of transactionDatas) {
            // Derive once and keep it. Under clear-sign the same merkle root and nullifiers are
            // shown to the device and reused when finalizing, so a commitment landing mid-flow
            // cannot shift the root out from under the proof.
            // eslint-disable-next-line no-await-in-loop
            const derived = await transaction.deriveTransactionInputs(wallet, txidVersion, encryptionKey, mnemonicPassword, useClearSign);
            // On the clear-sign path these are PROVISIONAL: host-encrypted with host randomness
            // the device is about to replace. They are still needed — the connector requires
            // publicInputs — and their merkleRoot/nullifiers are the real, device-independent
            // ones. They are discarded and rebuilt from the device response below.
            const { publicInputs, privateInputs, boundParams } = 
            // eslint-disable-next-line no-await-in-loop
            await transaction.finalizeTransactionRequest(derived, wallet, txidVersion, globalBoundParams);
            generatedRequests.push({
                transaction,
                utxos,
                hasUnshield,
                derived,
                publicInputs,
                privateInputs,
                boundParams,
            });
        }
        let subSession;
        if (wallet instanceof wallet_1.HardwareWallet) {
            // Build the approval payload explicitly rather than handing over the internal
            // struct. That struct carries `derived`, which holds the wallet's viewing private
            // key — passing it across the connector boundary would expose the wallet's entire
            // transaction history to third-party code.
            const approvalRequests = generatedRequests.map(({ derived, publicInputs }, requestIndex) => ({
                id: `${requestIndex}`,
                description: TransactionBatch.describeForApproval(derived),
                publicInputs,
                hash: (0, hardware_wallet_1.publicInputsHash)(publicInputs),
            }));
            subSession = await wallet.requestBatchApproval(approvalRequests);
        }
        for (let index = 0; index < generatedRequests.length; index += 1) {
            const { transaction, utxos, hasUnshield, derived } = generatedRequests[index];
            let { publicInputs, privateInputs, boundParams } = generatedRequests[index];
            let signature;
            if (useClearSign && (0, is_defined_1.isDefined)(clearSignWallet)) {
                const hardwareWallet = clearSignWallet;
                const { request, sourceIndices } = transaction.buildClearSignRequest(derived, globalBoundParams);
                // eslint-disable-next-line no-await-in-loop
                const clearSignResult = await hardwareWallet.clearSignTransact(txidVersion, publicInputs, request, subSession ?? '');
                // Every device value is untrusted until this returns: blinded keys recomputed,
                // ciphertext GCM-authenticated, plaintext compared to the approved notes.
                // eslint-disable-next-line no-await-in-loop
                const rebuilt = await (0, clear_sign_verify_1.verifyAndRebuildClearSignOutputs)(derived.onlyInternalOutputs, transaction.unshieldNoteForClearSign, sourceIndices, clearSignResult, derived.senderViewingKeys, wallet.addressKeys.masterPublicKey);
                // Rebuild boundParams/publicInputs FROM the device output, so boundParamsHash and
                // commitmentsOut are the ones that were actually signed.
                // eslint-disable-next-line no-await-in-loop
                const rebuiltRequest = await transaction.finalizeTransactionRequest(derived, wallet, txidVersion, globalBoundParams, rebuilt);
                ({ publicInputs, privateInputs, boundParams } = rebuiltRequest);
                // Fails here, cheaply and by name, rather than as an opaque witness-generation
                // error after a full proving run.
                (0, clear_sign_verify_1.assertDeviceSignature)(publicInputs, hardwareWallet.clearSignSpendingPublicKey, clearSignResult);
                signature = clearSignResult.signature;
            }
            else {
                // eslint-disable-next-line no-await-in-loop
                signature = await wallet.sign(publicInputs, wallet instanceof wallet_1.HardwareWallet ? (subSession ?? '') : encryptionKey, wallet instanceof wallet_1.HardwareWallet ? undefined : mnemonicPassword);
            }
            // Specific types per TXIDVersion
            let treeNumber;
            let unprovedTransactionInputs;
            switch (txidVersion) {
                case models_1.TXIDVersion.V2_PoseidonMerkle: {
                    const boundParamsVersioned = boundParams;
                    treeNumber = boundParamsVersioned.treeNumber;
                    unprovedTransactionInputs = {
                        txidVersion,
                        privateInputs,
                        publicInputs,
                        boundParams: boundParamsVersioned,
                        signature: [signature.R8[0], signature.R8[1], signature.S],
                    };
                    break;
                }
                case models_1.TXIDVersion.V3_PoseidonMerkle: {
                    const boundParamsVersioned = boundParams;
                    treeNumber = boundParamsVersioned.local.treeNumber;
                    unprovedTransactionInputs = {
                        txidVersion,
                        privateInputs,
                        publicInputs,
                        boundParams: boundParamsVersioned,
                        signature: [signature.R8[0], signature.R8[1], signature.S],
                    };
                    break;
                }
            }
            if (shouldGeneratePreTransactionPOIs) {
                for (let i = 0; i < activeListKeys.length; i += 1) {
                    const listKey = activeListKeys[i];
                    preTransactionPOIsPerTxidLeafPerList[listKey] ??= {};
                    const preTransactionProofProgressStatus = `Generating proof of spendability ${i + index * activeListKeys.length + 1}/${spendingSolutionGroups.length * activeListKeys.length}...`;
                    // eslint-disable-next-line no-await-in-loop
                    const { txidLeafHash, preTransactionPOI } = await wallet.generatePreTransactionPOI(txidVersion, this.chain, listKey, utxos, publicInputs, privateInputs, treeNumber, hasUnshield, (progress) => progressCallback(progress, preTransactionProofProgressStatus));
                    preTransactionPOIsPerTxidLeafPerList[listKey][txidLeafHash] = preTransactionPOI;
                }
            }
            // NOTE: For multisig, at this point the UnprovedTransactionInputs are
            // forwarded to the next participant, along with an array of signatures.
            const preTransactionProofProgressStatus = `Generating transaction proof ${index + 1}/${spendingSolutionGroups.length}...`;
            // eslint-disable-next-line no-await-in-loop
            const provedTransaction = await transaction.generateProvedTransaction(txidVersion, prover, unprovedTransactionInputs, (progress) => progressCallback(progress, preTransactionProofProgressStatus));
            provedTransactions.push(provedTransaction);
        }
        return { provedTransactions, preTransactionPOIsPerTxidLeafPerList };
    }
    /**
     * One-line summary of what the user is approving.
     *
     * Under clear-sign the accompanying `publicInputs` are provisional — the device replaces
     * the output randomness — so this description, built from the plaintext notes, is the
     * part that is actually meaningful to a human at approval time.
     */
    static describeForApproval(derived) {
        const outputSummaries = derived.allOutputs.map((output) => {
            if (!(output instanceof transact_note_1.TransactNote)) {
                return `unshield ${output.value.toString()}`;
            }
            switch (output.outputType) {
                case formatted_types_1.OutputType.BroadcasterFee:
                    return `broadcaster fee ${output.value.toString()}`;
                case formatted_types_1.OutputType.Change:
                    return `change ${output.value.toString()}`;
                default:
                    return `transfer ${output.value.toString()}`;
            }
        });
        const inputLabel = derived.nullifiers.length === 1 ? 'input' : 'inputs';
        return `${derived.nullifiers.length} ${inputLabel}, ${outputSummaries.join(', ')}`;
    }
    static logDummySpendingSolutionGroupsSummary(spendingSolutionGroups) {
        const spendingSolutionGroupsSummaries = spendingSolutionGroups.map((spendingSolutionGroup) => {
            const nullifiers = spendingSolutionGroup.utxos.length;
            const commitments = spendingSolutionGroup.tokenOutputs.length;
            return `${nullifiers}x${commitments}`;
        });
        debugger_1.default.log(`Dummy spending solution groups - circuits ${spendingSolutionGroupsSummaries.join(', ')} (excluding unshields)`);
        debugger_1.default.log((0, stringify_1.stringifySafe)((0, spending_group_extractor_1.serializeExtractedSpendingSolutionGroupsData)((0, spending_group_extractor_1.extractSpendingSolutionGroupsData)(spendingSolutionGroups))));
    }
    /**
     * Generate dummy proofs and return serialized transactions
     * @param wallet - wallet to spend from
     * @param encryptionKey - encryption key for wallet
     * @returns serialized transaction
     */
    async generateDummyTransactions(prover, wallet, txidVersion, encryptionKey, originShieldTxidForSpendabilityOverride, mnemonicPassword) {
        // Resolve the same way the real send will, so a gas estimate is never computed over a
        // different transaction count than the one the user ends up approving.
        const { spendingSolutionGroups } = await this.resolveSigningAttempt(wallet, txidVersion, originShieldTxidForSpendabilityOverride);
        TransactionBatch.logDummySpendingSolutionGroupsSummary(spendingSolutionGroups);
        const globalBoundParams = {
            minGasPrice: this.overallBatchMinGasPrice,
            chainID: this.chain.id,
            senderCiphertext: '0x',
            to: constants_1.ZERO_ADDRESS, // TODO-V3: Add RelayAdapt contract address
            data: '0x', // TODO-V3: Add RelayAdapt encoded calldata
        };
        const dummyProvedTransactions = [];
        for (const spendingSolutionGroup of spendingSolutionGroups) {
            const changeOutput = TransactionBatch.getChangeOutput(wallet, spendingSolutionGroup);
            if ((0, is_defined_1.isDefined)(originShieldTxidForSpendabilityOverride) && changeOutput) {
                throw new Error(`Unshield-to-origin produced a change output: every note of ${spendingSolutionGroup.tokenData.tokenAddress} from shield origin txid ${originShieldTxidForSpendabilityOverride} must be spent whole.`);
            }
            const transaction = this.generateTransactionForSpendingSolutionGroup(spendingSolutionGroup, changeOutput);
            // eslint-disable-next-line no-await-in-loop
            const transactionRequest = await transaction.generateTransactionRequest(wallet, txidVersion, encryptionKey, globalBoundParams, mnemonicPassword);
            // eslint-disable-next-line no-await-in-loop
            const dummyProvedTransaction = await transaction.generateDummyProvedTransaction(prover, transactionRequest);
            dummyProvedTransactions.push(dummyProvedTransaction);
        }
        return dummyProvedTransactions;
    }
    generateTransactionForSpendingSolutionGroup(spendingSolutionGroup, changeOutput) {
        const { spendingTree, utxos, tokenOutputs, unshieldValue, tokenData } = spendingSolutionGroup;
        const allOutputs = changeOutput ? [...tokenOutputs, changeOutput] : tokenOutputs;
        const transaction = new transaction_1.Transaction(this.chain, tokenData, spendingTree, utxos, allOutputs, this.adaptID);
        const tokenHash = (0, note_util_1.getTokenDataHash)(tokenData);
        if ((0, is_defined_1.isDefined)(this.unshieldDataMap[tokenHash]) && unshieldValue > 0) {
            transaction.addUnshieldData(this.unshieldDataMap[tokenHash], unshieldValue);
        }
        return transaction;
    }
}
exports.TransactionBatch = TransactionBatch;
//# sourceMappingURL=transaction-batch.js.map