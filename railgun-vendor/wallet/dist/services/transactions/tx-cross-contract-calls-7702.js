"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateCrossContractCallsProof7702 = exports.gasEstimateForUnprovenCrossContractCalls7702 = exports.createRelayAdapt7702UnshieldNFTAmountRecipients = exports.createRelayAdapt7702UnshieldERC20AmountRecipients = void 0;
const shared_models_1 = require("@railgun-community/shared-models");
const tx_generator_1 = require("./tx-generator");
const proof_cache_1 = require("./proof-cache");
const engine_1 = require("@railgun-community/engine");
const blocked_address_1 = require("../../utils/blocked-address");
const tx_gas_broadcaster_fee_estimator_1 = require("./tx-gas-broadcaster-fee-estimator");
const error_1 = require("../../utils/error");
const tx_cross_contract_calls_shared_1 = require("./tx-cross-contract-calls-shared");
const wallets_1 = require("../railgun/wallets/wallets");
const relay_adapt_7702_execution_1 = require("../railgun/wallets/relay-adapt-7702-execution");
const providers_1 = require("../railgun/core/providers");
const logger_1 = require("../../utils/logger");
const createActionData = async (validCrossContractCalls, relayShieldRequests, ephemeralAddress, requireSuccess, minGasLimit) => {
    const calls = [];
    // Add Cross Contract Calls
    for (const call of validCrossContractCalls) {
        calls.push({
            to: call.to,
            data: call.data,
            value: call.value ?? 0n,
        });
    }
    // Add Shield Call
    if (relayShieldRequests.length > 0) {
        const relayAdaptInterface = engine_1.RelayAdapt__factory.createInterface();
        const shieldData = relayAdaptInterface.encodeFunctionData('shield', [relayShieldRequests]);
        calls.push({
            to: ephemeralAddress,
            data: shieldData,
            value: 0n,
        });
    }
    return engine_1.RelayAdapt7702Helper.getActionData(requireSuccess, calls, minGasLimit);
};
// 7702 refactor for cross-contract calls
// todo maybe import this from the og cross-contract call.
// NOTE: empty crossContractCalls is allowed — a 7702 relay-adapt batch may do
// only a shield (no unshield, no calls), e.g. shielding an ephemeral EOA's
// already-received assets. The "batch must do something" invariant is enforced
// by assertRelayAdapt7702BatchDoesSomething (calls OR shields OR unshields),
// which is the correct check; requiring a call here was too strict.
const createValidCrossContractCalls = (crossContractCalls) => {
    try {
        return crossContractCalls.map(transactionRequest => {
            if (!transactionRequest.to || !transactionRequest.data) {
                throw new Error(`Cross-contract calls require to and data fields (7702).`);
            }
            const transaction = {
                to: transactionRequest.to,
                value: transactionRequest.value,
                data: engine_1.ByteUtils.hexlify(transactionRequest.data, true),
            };
            (0, blocked_address_1.assertNotBlockedAddress)(transaction.to);
            return transaction;
        });
    }
    catch (cause) {
        if (!(cause instanceof Error)) {
            throw new Error('Non-error thrown from createValidCrossContractCalls', {
                cause,
            });
        }
        throw (0, error_1.reportAndSanitizeError)(createValidCrossContractCalls.name, cause);
    }
};
// A relay-adapt 7702 batch must do something beyond paying the broadcaster:
// at least one unshield, shield, or cross-contract call. Replaces the old
// "must have >=1 cross-contract call" rule so a no-unshield shield-only batch
// (shield an ephemeral EOA's already-received assets) is permitted.
const assertRelayAdapt7702BatchDoesSomething = (relayAdaptUnshieldERC20Amounts, relayAdaptUnshieldNFTAmounts, relayAdaptShieldERC20Recipients, relayAdaptShieldNFTRecipients, crossContractCalls) => {
    if (!relayAdaptUnshieldERC20Amounts.length &&
        !relayAdaptUnshieldNFTAmounts.length &&
        !relayAdaptShieldERC20Recipients.length &&
        !relayAdaptShieldNFTRecipients.length &&
        !crossContractCalls.length) {
        throw new Error('Relay-adapt 7702 batch must include at least one unshield, shield, or cross-contract call.');
    }
};
const createRelayAdapt7702UnshieldERC20AmountRecipients = (unshieldERC20Amounts, ephemeralAddress) => {
    return unshieldERC20Amounts.map(unshieldERC20Amount => ({
        ...unshieldERC20Amount,
        recipientAddress: ephemeralAddress,
    }));
};
exports.createRelayAdapt7702UnshieldERC20AmountRecipients = createRelayAdapt7702UnshieldERC20AmountRecipients;
const createRelayAdapt7702UnshieldNFTAmountRecipients = (unshieldNFTAmounts, ephemeralAddress) => {
    return unshieldNFTAmounts.map(unshieldNFTAmount => ({
        ...unshieldNFTAmount,
        recipientAddress: ephemeralAddress,
    }));
};
exports.createRelayAdapt7702UnshieldNFTAmountRecipients = createRelayAdapt7702UnshieldNFTAmountRecipients;
/** `CallFailed(uint256 callIndex, bytes revertReason)` — the RelayAdapt7702 custom error. */
const CALL_FAILED_SELECTOR = '0x5c0dee5d';
/**
 * Revert data off an ethers `CALL_EXCEPTION`, read structurally.
 *
 * The engine's `extractGasEstimateCallFailedIndexAndErrorText` scrapes the formatted error
 * message for `(action="estimateGas", data="`. That is exact: an `eth_call` reverts with
 * `action="call"`, so scraping would miss it and report UNKNOWN. `err.data` carries the same
 * bytes and does not depend on the message format.
 */
const revertDataFromError = (err) => {
    const direct = err?.data;
    if (typeof direct === 'string' && direct.startsWith('0x')) {
        return direct;
    }
    // Some providers only surface it on the wrapped RPC error.
    const nested = err?.info?.error?.data;
    if (typeof nested === 'string' && nested.startsWith('0x')) {
        return nested;
    }
    return undefined;
};
/**
 * Gas multiples tried above the estimate when the estimate itself proves too small. Geometric
 * rather than a bisection: this only has to tell "the estimate is undersized" from "this batch
 * cannot succeed at any gas", and each step costs one `eth_call`.
 */
const PROBE_ESCALATION_FACTORS = [2n, 4n, 8n];
/**
 * Ceiling for an escalated probe. It is a bound on how much gas the probe is willing to ask a
 * node to simulate, not a block limit: mainnet blocks already allow more than this, so a batch
 * that only succeeds above it is treated the same as one that never succeeds — reported, with
 * the estimate left alone.
 */
const PROBE_MAX_GAS = 30000000n;
/**
 * A `RelayAdapt7702` view used to check that the node actually applied the `authorizationList`
 * on `eth_call`. A code-less account returns empty data for any call, so a non-empty return is
 * the only proof that the delegated code ran.
 */
const DELEGATION_PROBE_CALLDATA = engine_1.RelayAdapt7702__factory.createInterface().encodeFunctionData('adaptImplementation');
/** `ok | raised xN | cannot-succeed | inconclusive:<reason>` */
const describeProbeOutcome = (outcome) => {
    switch (outcome.kind) {
        case 'raised':
            return `raised ${outcome.step}`;
        case 'inconclusive':
            return `inconclusive:${outcome.reason}`;
        default:
            return outcome.kind;
    }
};
const errorText = (err) => err instanceof Error ? err.message : String(err);
/**
 * Validate — and if necessary repair — a 7702 gas estimate, without changing what gets signed
 * or sent.
 *
 * `requireSuccess = false` on the wire is deliberate: a failed sub-call must not revert the
 * batch, or the broadcaster burns gas for a fee that never processes — and broadcasters reject
 * `requireSuccess = true` outright. The cost of that design is that `eth_estimateGas`
 * binary-searches the cheapest gas at which the OUTER call succeeds. A sub-call that runs out
 * of gas is caught, emitted as a `CallError` log, and the batch mines `status 1` having
 * shielded nothing. `gasUsed` then measures "did not revert", not "worked".
 *
 * So the estimate is checked rather than the design changed: replay the same batch as a local
 * `eth_call` with `requireSuccess = true`, which turns a swallowed sub-call failure into a
 * decodable `CallFailed(callIndex, reason)`. Nothing here is submitted — the transaction the
 * caller gets still carries `requireSuccess = false`.
 *
 * The two failure causes are told apart rather than conflated:
 *
 * - **fails at the estimate, succeeds higher** — the estimate is undersized. Return the
 *   working figure so the caller sends enough gas. This is the bug worth fixing.
 * - **fails at every gas** — the batch cannot fully succeed. That is the case
 *   `requireSuccess = false` exists to tolerate, so it is reported and the estimate is left
 *   alone. Refusing here would delete the tolerance the broadcaster path depends on.
 *
 * A probe that cannot reach a verdict — an RPC that ignores `authorizationList` on `eth_call`, a
 * revert that is not `CallFailed`, a probe that could not be built — is reported as
 * `inconclusive` rather than silently as a pass. That distinction matters: against a node that
 * ignores `authorizationList`, the batch is simulated against a code-less EOA, every `eth_call`
 * returns empty without reverting, and a pass here would mean nothing at all. So an apparent
 * success is confirmed with one extra `eth_call` of a `RelayAdapt7702` view through the same
 * `authorizationList`; if the account still behaves as code-less, the run is inconclusive. A
 * decoded `CallFailed` needs no such check — only the delegated code can produce it.
 *
 * Nothing here throws, and nothing submitted changes.
 */
const validate7702GasEstimate = async (txidVersion, networkName, railgunWalletID, encryptionKey, ephemeralAddress, validCrossContractCalls, relayShieldRequests, minimumGasLimit, transactions, gasEstimate, mnemonicPassword) => {
    let probeTransaction;
    try {
        const probeActionData = await createActionData(validCrossContractCalls, relayShieldRequests, ephemeralAddress, true, // requireSuccess — probe only; never submitted
        minimumGasLimit);
        const { relayAdapt7702Contract } = shared_models_1.NETWORK_CONFIG[networkName];
        const chainId = shared_models_1.NETWORK_CONFIG[networkName].chain.id;
        const { authorization, signature, executionDetails } = await (0, wallets_1.sign7702Request)(railgunWalletID, encryptionKey, networkName, relayAdapt7702Contract, BigInt(chainId), transactions, probeActionData, mnemonicPassword, ephemeralAddress);
        probeTransaction = {
            to: ephemeralAddress,
            data: (0, relay_adapt_7702_execution_1.encodeRelayAdapt7702Execute)(transactions, probeActionData, signature, executionDetails),
            value: 0n,
            type: 4,
            authorizationList: [authorization],
        };
    }
    catch (err) {
        // Could not build the probe at all. Never block an estimate on that.
        (0, logger_1.sendErrorMessage)(`7702 gas-estimate probe could not be built; estimate returned unvalidated: ${errorText(err)}`);
        return { kind: 'inconclusive', reason: `probe-not-built: ${errorText(err)}` };
    }
    const provider = (0, providers_1.getFallbackProviderForNetwork)(networkName);
    /**
     * True only if the node applied the `authorizationList` on `eth_call`. A node that ignores it
     * simulates against a code-less EOA, which returns empty data instead of the view's result.
     */
    const delegationApplied = async () => {
        const returnData = await provider.call({
            to: probeTransaction.to,
            data: DELEGATION_PROBE_CALLDATA,
            value: 0n,
            type: probeTransaction.type,
            authorizationList: probeTransaction.authorizationList,
            from: tx_generator_1.DUMMY_FROM_ADDRESS,
        });
        return typeof returnData === 'string' && returnData.length > 2;
    };
    /** undefined = every sub-call succeeded; otherwise the decoded CallFailed. */
    const probeAt = async (gasLimit) => {
        try {
            await provider.call({
                ...probeTransaction,
                from: tx_generator_1.DUMMY_FROM_ADDRESS,
                gasLimit,
            });
            return undefined;
        }
        catch (err) {
            const data = revertDataFromError(err);
            if (data == null || !data.toLowerCase().startsWith(CALL_FAILED_SELECTOR)) {
                // Not a sub-call failure — an unsupported eth_call, a node quirk, anything else.
                // Treat as inconclusive by rethrowing to the caller's fail-open handler.
                throw err;
            }
            const parsed = engine_1.RelayAdaptVersionedSmartContracts.parseRelayAdaptReturnValue(txidVersion, data, true);
            return { callIndex: parsed?.callIndex, error: parsed?.error ?? data };
        }
    };
    try {
        const failure = await probeAt(gasEstimate);
        if (failure == null) {
            // Every sub-call appeared to succeed — but an RPC that ignores `authorizationList` produces
            // exactly the same empty, non-reverting answer, so confirm the delegation ran at all.
            if (!(await delegationApplied())) {
                (0, logger_1.sendErrorMessage)('7702 gas-estimate probe ran against a code-less account: this RPC ignores authorizationList on eth_call, so the estimate could not be validated.');
                return { kind: 'inconclusive', reason: 'delegation-not-applied' };
            }
            return { kind: 'ok' };
        }
        const escalations = PROBE_ESCALATION_FACTORS.map(factor => ({
            step: `x${factor.toString()}`,
            gasLimit: gasEstimate * factor,
        }));
        // A geometric ladder off a small estimate can top out below the gas the SDK would have
        // sent anyway: 2/4/8 x 200_000 never reaches 3_200_000. Without this rung such a batch
        // reports `cannot-succeed` — the one outcome that leaves the estimate alone — while it
        // is in fact merely undersized, which is the loss this whole check exists to prevent.
        // Every appended rung is above all the geometric ones, so the ladder stays ascending.
        if (gasEstimate < engine_1.MINIMUM_RELAY_ADAPT_CROSS_CONTRACT_CALLS_GAS_LIMIT_V2 &&
            !escalations.some(({ gasLimit }) => gasLimit >= engine_1.MINIMUM_RELAY_ADAPT_CROSS_CONTRACT_CALLS_GAS_LIMIT_V2)) {
            escalations.push({
                step: 'to the SDK default',
                gasLimit: engine_1.MINIMUM_RELAY_ADAPT_CROSS_CONTRACT_CALLS_GAS_LIMIT_V2,
            });
        }
        for (const { step, gasLimit } of escalations) {
            if (gasLimit > PROBE_MAX_GAS) {
                break;
            }
            // eslint-disable-next-line no-await-in-loop
            if ((await probeAt(gasLimit)) == null) {
                (0, logger_1.sendErrorMessage)(`7702 gas estimate ${gasEstimate.toString()} was too low: call ${failure.callIndex ?? 'UNKNOWN'} ran out of gas and would have been swallowed, mining with status 1 and shielding nothing. Raised to ${gasLimit.toString()}.`);
                return { kind: 'raised', step, gasEstimate: gasLimit };
            }
        }
        // Fails at every gas tried, so this is not an estimate problem. Report it and leave the
        // estimate alone: tolerating a failing sub-call is what requireSuccess = false is for.
        (0, logger_1.sendErrorMessage)(`7702 batch call ${failure.callIndex ?? 'UNKNOWN'} fails at every gas limit tried, so it is not undersized gas. Under requireSuccess = false the batch will still mine, with that call skipped. Reason: ${failure.error}`);
        return {
            kind: 'cannot-succeed',
            callIndex: failure.callIndex,
            error: failure.error,
        };
    }
    catch (err) {
        (0, logger_1.sendErrorMessage)(`7702 gas-estimate probe inconclusive; estimate returned unvalidated: ${errorText(err)}`);
        return { kind: 'inconclusive', reason: `probe-failed: ${errorText(err)}` };
    }
};
const gasEstimateForUnprovenCrossContractCalls7702 = async (txidVersion, networkName, railgunWalletID, encryptionKey, relayAdaptUnshieldERC20Amounts, relayAdaptUnshieldNFTAmounts, relayAdaptShieldERC20Recipients, relayAdaptShieldNFTRecipients, crossContractCalls, originalGasDetails, feeTokenDetails, sendWithPublicWallet, minGasLimit, mnemonicPassword) => {
    try {
        (0, proof_cache_1.setCachedProvedTransaction)(undefined);
        assertRelayAdapt7702BatchDoesSomething(relayAdaptUnshieldERC20Amounts, relayAdaptUnshieldNFTAmounts, relayAdaptShieldERC20Recipients, relayAdaptShieldNFTRecipients, crossContractCalls);
        // Broadcaster fee estimation for 7702 must use Type4 fee semantics (maxFeePerGas).
        // Coerce legacy inputs (eg. Type1 + gasPrice) to Type4 where possible.
        const originalGasDetailsType4 = coerceGasDetailsToType4(originalGasDetails);
        const overallBatchMinGasPrice = 0n;
        const validCrossContractCalls = createValidCrossContractCalls(crossContractCalls);
        const ephemeralAddress = await (0, wallets_1.getCurrentEphemeralAddress)(railgunWalletID, encryptionKey, networkName, mnemonicPassword);
        const relayAdaptUnshieldERC20AmountRecipients = (0, exports.createRelayAdapt7702UnshieldERC20AmountRecipients)(relayAdaptUnshieldERC20Amounts, ephemeralAddress);
        const relayAdaptUnshieldNFTAmountRecipients = (0, exports.createRelayAdapt7702UnshieldNFTAmountRecipients)(relayAdaptUnshieldNFTAmounts, ephemeralAddress);
        const shieldRandom = engine_1.ByteUtils.randomHex(16);
        const relayShieldRequests = await engine_1.RelayAdaptHelper.generateRelayShieldRequests(shieldRandom, relayAdaptShieldERC20Recipients, (0, tx_cross_contract_calls_shared_1.createRelayAdaptShieldNFTRecipients)(relayAdaptShieldNFTRecipients));
        const minimumGasLimit = minGasLimit ?? engine_1.MINIMUM_RELAY_ADAPT_CROSS_CONTRACT_CALLS_GAS_LIMIT_V2;
        let probeTransactions;
        const response = await (0, tx_gas_broadcaster_fee_estimator_1.gasEstimateResponseDummyProofIterativeBroadcasterFee)((broadcasterFeeERC20Amount) => (0, tx_generator_1.generateDummyProofTransactions)(shared_models_1.ProofType.CrossContractCalls, networkName, railgunWalletID, txidVersion, encryptionKey, false, // showSenderAddressToRecipient
        undefined, // memoText
        relayAdaptUnshieldERC20AmountRecipients, relayAdaptUnshieldNFTAmountRecipients, broadcasterFeeERC20Amount, sendWithPublicWallet, overallBatchMinGasPrice, undefined, // originShieldTxidForSpendabilityOverride
        mnemonicPassword), async (txs) => {
            // Held for the post-estimate probe below. The iterative estimator may call this more
            // than once while it converges the broadcaster fee; the last call is the one the
            // returned gas estimate belongs to.
            probeTransactions = txs;
            const actionData = await createActionData(validCrossContractCalls, relayShieldRequests, ephemeralAddress, false, // requireSuccess
            minimumGasLimit);
            const chainId = shared_models_1.NETWORK_CONFIG[networkName].chain.id;
            const { relayAdapt7702Contract } = shared_models_1.NETWORK_CONFIG[networkName];
            const transactions = txs;
            const { authorization, signature, executionDetails } = await (0, wallets_1.sign7702Request)(railgunWalletID, encryptionKey, networkName, relayAdapt7702Contract, BigInt(chainId), transactions, actionData, mnemonicPassword, ephemeralAddress);
            const data = (0, relay_adapt_7702_execution_1.encodeRelayAdapt7702Execute)(transactions, actionData, signature, executionDetails);
            const transaction = {
                to: ephemeralAddress,
                data,
                value: 0n,
                type: 4,
                authorizationList: [authorization],
            };
            return transaction;
        }, txidVersion, networkName, railgunWalletID, relayAdaptUnshieldERC20AmountRecipients, originalGasDetailsType4, feeTokenDetails, sendWithPublicWallet, true);
        if (response.gasEstimate) {
            if (response.gasEstimate < minimumGasLimit) {
                response.gasEstimate = minimumGasLimit;
            }
            // Validate the number we are about to hand back. Runs after the floor is applied, so it
            // probes the gas the caller will actually use.
            if (probeTransactions) {
                const outcome = await validate7702GasEstimate(txidVersion, networkName, railgunWalletID, encryptionKey, ephemeralAddress, validCrossContractCalls, relayShieldRequests, minimumGasLimit, probeTransactions, response.gasEstimate, mnemonicPassword);
                if (outcome.kind === 'raised') {
                    response.gasEstimate = outcome.gasEstimate;
                }
                else if (outcome.kind === 'inconclusive' &&
                    response.gasEstimate <
                        engine_1.MINIMUM_RELAY_ADAPT_CROSS_CONTRACT_CALLS_GAS_LIMIT_V2) {
                    // Nothing was learned about this estimate, so a caller-supplied floor below the SDK
                    // default is not something to rely on: an undersized batch mines with status 1 and
                    // shields nothing. Fall back to the default, which only ever raises the limit.
                    response.gasEstimate =
                        engine_1.MINIMUM_RELAY_ADAPT_CROSS_CONTRACT_CALLS_GAS_LIMIT_V2;
                }
                (0, logger_1.sendMessage)(`7702 gas-estimate validation: ${describeProbeOutcome(outcome)} (estimate ${response.gasEstimate.toString()})`);
            }
        }
        return response;
    }
    catch (err) {
        throw (0, error_1.reportAndSanitizeError)(exports.gasEstimateForUnprovenCrossContractCalls7702.name, err);
    }
};
exports.gasEstimateForUnprovenCrossContractCalls7702 = gasEstimateForUnprovenCrossContractCalls7702;
function coerceGasDetailsToType4(gasDetails) {
    if (gasDetails.evmGasType === shared_models_1.EVMGasType.Type4) {
        return gasDetails;
    }
    if (gasDetails.evmGasType === shared_models_1.EVMGasType.Type2) {
        return {
            ...gasDetails,
            evmGasType: shared_models_1.EVMGasType.Type4,
        };
    }
    if ('gasPrice' in gasDetails && gasDetails.gasPrice != null) {
        return {
            evmGasType: shared_models_1.EVMGasType.Type4,
            gasEstimate: gasDetails.gasEstimate,
            maxFeePerGas: gasDetails.gasPrice,
            maxPriorityFeePerGas: 0n,
        };
    }
    throw new Error('7702 cross-contract call requires Type4 gas details (maxFeePerGas/maxPriorityFeePerGas).');
}
const generateCrossContractCallsProof7702 = async (txidVersion, networkName, railgunWalletID, encryptionKey, relayAdaptUnshieldERC20Amounts, relayAdaptUnshieldNFTAmounts, relayAdaptShieldERC20Recipients, relayAdaptShieldNFTRecipients, crossContractCalls, broadcasterFeeERC20AmountRecipient, sendWithPublicWallet, overallBatchMinGasPrice, minGasLimit, progressCallback, mnemonicPassword) => {
    try {
        (0, proof_cache_1.setCachedProvedTransaction)(undefined);
        assertRelayAdapt7702BatchDoesSomething(relayAdaptUnshieldERC20Amounts, relayAdaptUnshieldNFTAmounts, relayAdaptShieldERC20Recipients, relayAdaptShieldNFTRecipients, crossContractCalls);
        const validCrossContractCalls = createValidCrossContractCalls(crossContractCalls);
        const ephemeralAddress = await (0, wallets_1.getCurrentEphemeralAddress)(railgunWalletID, encryptionKey, networkName, mnemonicPassword);
        const relayAdaptUnshieldERC20AmountRecipients = (0, exports.createRelayAdapt7702UnshieldERC20AmountRecipients)(relayAdaptUnshieldERC20Amounts, ephemeralAddress);
        const relayAdaptUnshieldNFTAmountRecipients = (0, exports.createRelayAdapt7702UnshieldNFTAmountRecipients)(relayAdaptUnshieldNFTAmounts, ephemeralAddress);
        // Generate dummy txs for relay adapt params.
        const dummyUnshieldTxs = await (0, tx_generator_1.generateDummyProofTransactions)(shared_models_1.ProofType.CrossContractCalls, networkName, railgunWalletID, txidVersion, encryptionKey, false, // showSenderAddressToRecipient
        undefined, // memoText
        relayAdaptUnshieldERC20AmountRecipients, relayAdaptUnshieldNFTAmountRecipients, broadcasterFeeERC20AmountRecipient, sendWithPublicWallet, overallBatchMinGasPrice, undefined, // originShieldTxidForSpendabilityOverride
        mnemonicPassword);
        // Generate relay adapt params from dummy transactions.
        const shieldRandom = engine_1.ByteUtils.randomHex(16);
        const relayShieldRequests = await engine_1.RelayAdaptHelper.generateRelayShieldRequests(shieldRandom, relayAdaptShieldERC20Recipients, (0, tx_cross_contract_calls_shared_1.createRelayAdaptShieldNFTRecipients)(relayAdaptShieldNFTRecipients));
        const minimumGasLimit = minGasLimit ?? engine_1.MINIMUM_RELAY_ADAPT_CROSS_CONTRACT_CALLS_GAS_LIMIT_V2;
        const actionData = await createActionData(validCrossContractCalls, relayShieldRequests, ephemeralAddress, false, // requireSuccess
        minimumGasLimit);
        const relayAdaptID = {
            contract: ephemeralAddress,
            parameters: engine_1.RelayAdapt7702Helper.getZeroAdaptParams(),
        };
        // Create real transactions with relay adapt params.
        const { provedTransactions, preTransactionPOIsPerTxidLeafPerList } = await (0, tx_generator_1.generateProofTransactions)(shared_models_1.ProofType.CrossContractCalls, networkName, railgunWalletID, txidVersion, encryptionKey, false, // showSenderAddressToRecipient
        undefined, // memoText
        relayAdaptUnshieldERC20AmountRecipients, relayAdaptUnshieldNFTAmountRecipients, broadcasterFeeERC20AmountRecipient, sendWithPublicWallet, relayAdaptID, false, // useDummyProof
        overallBatchMinGasPrice, progressCallback, undefined, // originShieldTxidForSpendabilityOverride
        mnemonicPassword);
        // Signatures
        const chainId = shared_models_1.NETWORK_CONFIG[networkName].chain.id;
        const { relayAdapt7702Contract } = shared_models_1.NETWORK_CONFIG[networkName];
        const transactions = provedTransactions;
        const { authorization, signature: executionSignature, executionDetails, } = await (0, wallets_1.sign7702Request)(railgunWalletID, encryptionKey, networkName, relayAdapt7702Contract, BigInt(chainId), transactions, actionData, mnemonicPassword, ephemeralAddress);
        // Construct the transaction data
        const data = (0, relay_adapt_7702_execution_1.encodeRelayAdapt7702Execute)(transactions, actionData, executionSignature, executionDetails);
        const transaction = {
            to: ephemeralAddress,
            data,
            value: 0n,
            type: 4,
            authorizationList: [authorization],
        };
        (0, proof_cache_1.setCachedProvedTransaction)({
            proofType: shared_models_1.ProofType.CrossContractCalls,
            txidVersion,
            railgunWalletID,
            showSenderAddressToRecipient: false,
            memoText: undefined,
            erc20AmountRecipients: [],
            nftAmountRecipients: [],
            relayAdaptUnshieldERC20Amounts,
            relayAdaptUnshieldNFTAmounts,
            relayAdaptShieldERC20Recipients,
            relayAdaptShieldNFTRecipients,
            crossContractCalls: validCrossContractCalls,
            broadcasterFeeERC20AmountRecipient,
            sendWithPublicWallet,
            transaction,
            preTransactionPOIsPerTxidLeafPerList,
            overallBatchMinGasPrice,
            nullifiers: (0, tx_generator_1.nullifiersForTransactions)(provedTransactions),
        });
        return {
            transactions,
            actionData,
            authorization,
            executionSignature,
            ephemeralAddress,
            executionType: executionDetails.executionType,
            executeNonce: executionDetails.executeNonce,
        };
    }
    catch (err) {
        throw (0, error_1.reportAndSanitizeError)(exports.generateCrossContractCallsProof7702.name, err);
    }
};
exports.generateCrossContractCallsProof7702 = generateCrossContractCallsProof7702;
//# sourceMappingURL=tx-cross-contract-calls-7702.js.map