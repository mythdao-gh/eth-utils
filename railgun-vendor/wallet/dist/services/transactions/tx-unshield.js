"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.gasEstimateForUnprovenUnshieldToOrigin = exports.populateProvedUnshieldToOrigin = exports.getERC20AndNFTAmountRecipientsForUnshieldToOrigin = exports.reportUnshieldToOriginError = exports.UnattributableShieldError = exports.gasEstimateForUnprovenUnshieldBaseToken = exports.gasEstimateForUnprovenUnshield = exports.populateProvedUnshieldBaseToken = exports.populateProvedUnshield = exports.UnshieldToOriginOwnershipError = exports.getUnshieldToOriginOwnershipTypedData = void 0;
const shared_models_1 = require("@railgun-community/shared-models");
const tx_generator_1 = require("./tx-generator");
const proof_cache_1 = require("./proof-cache");
const engine_1 = require("@railgun-community/engine");
const tx_gas_broadcaster_fee_estimator_1 = require("./tx-gas-broadcaster-fee-estimator");
const error_1 = require("../../utils/error");
const logger_1 = require("../../utils/logger");
const tx_gas_details_1 = require("./tx-gas-details");
const railgun_1 = require("../railgun");
const ethers_1 = require("ethers");
const wallets_1 = require("../railgun/wallets/wallets");
const tx_unshield_base_token_7702_1 = require("./tx-unshield-base-token-7702");
const tx_cross_contract_calls_1 = require("./tx-cross-contract-calls");
const tx_unshield_to_origin_ownership_1 = require("./tx-unshield-to-origin-ownership");
Object.defineProperty(exports, "getUnshieldToOriginOwnershipTypedData", { enumerable: true, get: function () { return tx_unshield_to_origin_ownership_1.getUnshieldToOriginOwnershipTypedData; } });
Object.defineProperty(exports, "UnshieldToOriginOwnershipError", { enumerable: true, get: function () { return tx_unshield_to_origin_ownership_1.UnshieldToOriginOwnershipError; } });
const tx_unshield_to_origin_status_1 = require("./tx-unshield-to-origin-status");
const ERC20_TRANSFER_EVENT_SIGNATURE = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
// Emitted by the ERC-4337 EntryPoint for each UserOperation it runs; `sender` is topic 2.
const USER_OPERATION_EVENT_SIGNATURE = (0, ethers_1.id)('UserOperationEvent(bytes32,address,address,uint256,bool,uint256,uint256)');
// Emitted by a WETH9-style wrapped base token for each wrap: `dst` is topic 1, the amount the data.
const WRAPPED_BASE_DEPOSIT_EVENT_SIGNATURE = (0, ethers_1.id)('Deposit(address,uint256)');
// A RelayAdapt7702 account's own batches: `multicall`, and `execute` with its nonce.
const RELAY_ADAPT_7702_INTERFACE = new ethers_1.Interface(engine_1.ABIRelayAdapt7702);
const populateProvedUnshield = async (txidVersion, networkName, railgunWalletID, erc20AmountRecipients, nftAmountRecipients, broadcasterFeeERC20AmountRecipient, sendWithPublicWallet, overallBatchMinGasPrice, gasDetails) => {
    try {
        const { transaction, nullifiers, preTransactionPOIsPerTxidLeafPerList } = await (0, proof_cache_1.populateProvedTransaction)(txidVersion, networkName, shared_models_1.ProofType.Unshield, railgunWalletID, false, // showSenderAddressToRecipient
        undefined, // memoText
        erc20AmountRecipients, nftAmountRecipients, undefined, // relayAdaptUnshieldERC20AmountRecipients
        undefined, // relayAdaptUnshieldNFTAmounts
        undefined, // relayAdaptShieldERC20Recipients
        undefined, // relayAdaptShieldNFTRecipients
        undefined, // crossContractCalls
        broadcasterFeeERC20AmountRecipient, sendWithPublicWallet, overallBatchMinGasPrice, gasDetails);
        return {
            nullifiers,
            transaction,
            preTransactionPOIsPerTxidLeafPerList,
        };
    }
    catch (err) {
        throw (0, error_1.reportAndSanitizeError)(exports.populateProvedUnshield.name, err);
    }
};
exports.populateProvedUnshield = populateProvedUnshield;
const populateProvedUnshieldBaseToken = async (txidVersion, networkName, publicWalletAddress, railgunWalletID, wrappedERC20Amount, broadcasterFeeERC20AmountRecipient, sendWithPublicWallet, overallBatchMinGasPrice, gasDetails) => {
    try {
        const erc20AmountRecipients = [
            {
                ...wrappedERC20Amount,
                recipientAddress: publicWalletAddress,
            },
        ];
        const relayAdaptUnshieldERC20Amounts = [
            wrappedERC20Amount,
        ];
        // Empty NFT Recipients.
        const nftAmountRecipients = [];
        const { transaction, nullifiers, preTransactionPOIsPerTxidLeafPerList } = await (0, proof_cache_1.populateProvedTransaction)(txidVersion, networkName, shared_models_1.ProofType.UnshieldBaseToken, railgunWalletID, false, // showSenderAddressToRecipient
        undefined, // memoText
        erc20AmountRecipients, nftAmountRecipients, relayAdaptUnshieldERC20Amounts, undefined, // relayAdaptUnshieldNFTAmounts
        undefined, // relayAdaptShieldERC20Recipients
        undefined, // relayAdaptShieldNFTRecipients
        undefined, // crossContractCalls
        broadcasterFeeERC20AmountRecipient, sendWithPublicWallet, overallBatchMinGasPrice, gasDetails);
        return {
            nullifiers,
            transaction,
            preTransactionPOIsPerTxidLeafPerList,
        };
    }
    catch (err) {
        throw (0, error_1.reportAndSanitizeError)(exports.populateProvedUnshieldBaseToken.name, err);
    }
};
exports.populateProvedUnshieldBaseToken = populateProvedUnshieldBaseToken;
const gasEstimateForUnprovenUnshield = async (txidVersion, networkName, railgunWalletID, encryptionKey, erc20AmountRecipients, nftAmountRecipients, originalGasDetails, feeTokenDetails, sendWithPublicWallet, mnemonicPassword) => {
    try {
        const overallBatchMinGasPrice = 0n;
        const response = await (0, tx_gas_broadcaster_fee_estimator_1.gasEstimateResponseDummyProofIterativeBroadcasterFee)((broadcasterFeeERC20Amount) => (0, tx_generator_1.generateDummyProofTransactions)(shared_models_1.ProofType.Unshield, networkName, railgunWalletID, txidVersion, encryptionKey, false, // showSenderAddressToRecipient
        undefined, // memoText
        erc20AmountRecipients, nftAmountRecipients, broadcasterFeeERC20Amount, sendWithPublicWallet, overallBatchMinGasPrice, undefined, // originShieldTxidForSpendabilityOverride
        mnemonicPassword), (txs) => (0, tx_generator_1.generateTransact)(txidVersion, txs, networkName, true), txidVersion, networkName, railgunWalletID, erc20AmountRecipients, originalGasDetails, feeTokenDetails, sendWithPublicWallet, false);
        return response;
    }
    catch (err) {
        throw (0, error_1.reportAndSanitizeError)(exports.gasEstimateForUnprovenUnshield.name, err);
    }
};
exports.gasEstimateForUnprovenUnshield = gasEstimateForUnprovenUnshield;
const gasEstimateForUnprovenUnshieldBaseToken = async (txidVersion, networkName, publicWalletAddress, railgunWalletID, encryptionKey, wrappedERC20Amount, originalGasDetails, feeTokenDetails, sendWithPublicWallet, mnemonicPassword) => {
    try {
        (0, wallets_1.assertValidEthAddress)(publicWalletAddress);
        // Networks without a RelayAdapt7702 deployment, and TXID V3, keep the relay-adapt path.
        const ephemeralAddress = (0, tx_unshield_base_token_7702_1.supportsRelayAdapt7702UnshieldBaseToken)(txidVersion, networkName)
            ? await (0, wallets_1.getCurrentEphemeralAddress)(railgunWalletID, encryptionKey, networkName, mnemonicPassword)
            : undefined;
        const relayAdaptUnshieldERC20AmountRecipients = ephemeralAddress != null
            ? (0, tx_unshield_base_token_7702_1.createRelayAdapt7702UnshieldBaseTokenERC20AmountRecipients)([wrappedERC20Amount], ephemeralAddress)
            : (0, tx_cross_contract_calls_1.createRelayAdaptUnshieldERC20AmountRecipients)(txidVersion, networkName, [wrappedERC20Amount]);
        // Empty NFT Recipients.
        const nftAmountRecipients = [];
        const overallBatchMinGasPrice = 0n;
        const response = await (0, tx_gas_broadcaster_fee_estimator_1.gasEstimateResponseDummyProofIterativeBroadcasterFee)((broadcasterFeeERC20Amount) => (0, tx_generator_1.generateDummyProofTransactions)(shared_models_1.ProofType.UnshieldBaseToken, networkName, railgunWalletID, txidVersion, encryptionKey, false, // showSenderAddressToRecipient
        undefined, // memoText
        relayAdaptUnshieldERC20AmountRecipients, nftAmountRecipients, broadcasterFeeERC20Amount, sendWithPublicWallet, overallBatchMinGasPrice, undefined, // originShieldTxidForSpendabilityOverride
        mnemonicPassword), (txs) => {
            if (ephemeralAddress == null) {
                const relayAdaptParamsRandom = engine_1.ByteUtils.randomHex(31);
                return (0, tx_generator_1.generateUnshieldBaseToken)(txidVersion, txs, networkName, publicWalletAddress, relayAdaptParamsRandom, true, // useDummyProof (for gas estimation)
                sendWithPublicWallet);
            }
            return (0, tx_unshield_base_token_7702_1.createUnshieldBaseTokenActionData7702)(txidVersion, networkName, publicWalletAddress, ephemeralAddress, sendWithPublicWallet).then(actionData => (0, tx_unshield_base_token_7702_1.createUnshieldBaseTokenTransaction7702)(txidVersion, networkName, railgunWalletID, encryptionKey, txs, actionData, ephemeralAddress, mnemonicPassword));
        }, txidVersion, networkName, railgunWalletID, relayAdaptUnshieldERC20AmountRecipients, originalGasDetails, feeTokenDetails, sendWithPublicWallet, false);
        return response;
    }
    catch (err) {
        throw (0, error_1.reportAndSanitizeError)(exports.gasEstimateForUnprovenUnshieldBaseToken.name, err);
    }
};
exports.gasEstimateForUnprovenUnshieldBaseToken = gasEstimateForUnprovenUnshieldBaseToken;
function erc20TransferFromLog(log, operation = 0) {
    if (log.topics.length < 3) {
        return undefined;
    }
    if (log.topics[0] !== ERC20_TRANSFER_EVENT_SIGNATURE) {
        return undefined;
    }
    return {
        token: log.address.toLowerCase(),
        from: `0x${log.topics[1].slice(-40).toLowerCase()}`,
        to: `0x${log.topics[2].slice(-40).toLowerCase()}`,
        operation,
    };
}
// Shield events are read with the engine's own ABIs: the current event, and the one without fees
// that the contract emitted before March 2023.
const SHIELD_EVENT_INTERFACES = [
    new ethers_1.Interface(engine_1.ABIRailgunSmartWallet),
    new ethers_1.Interface(engine_1.ABIRailgunSmartWallet_Legacy_PreMar23),
];
/**
 * Splits a receipt into its `shield()` calls.
 *
 * `RailgunSmartWallet.shield` pulls every request from its caller, then emits one `Shield` event
 * naming the tree and start position of the commitments it created. So the transfers into the
 * proxy logged since the previous `Shield` event are that call's, and share one sender. A
 * transaction can hold calls from several accounts, as an ERC-4337 bundle does.
 *
 * In a bundle, the EntryPoint emits a `UserOperationEvent` after running each UserOperation, so the
 * transfers logged since the previous one belong to that operation.
 *
 * A wrap of the base token logs a `Deposit` to the account that wrapped, or on some chains a mint
 * `Transfer` from the zero address; either counts towards that account's wraps.
 */
function shieldCallsFromReceipt(receipt, railgunAddress, isUserOperationEvent, wrappedBaseToken) {
    const shieldCalls = [];
    const transfersSoFar = [];
    const wrapsSoFar = new Map();
    const addWrap = (account, amount) => wrapsSoFar.set(account, (wrapsSoFar.get(account) ?? 0n) + amount);
    let transfersIn = [];
    let operation = 0;
    for (const log of receipt.logs) {
        const transfer = erc20TransferFromLog(log, operation);
        if ((0, shared_models_1.isDefined)(transfer)) {
            transfersSoFar.push(transfer);
            if (transfer.to === railgunAddress) {
                transfersIn.push(transfer);
            }
            if (transfer.token === wrappedBaseToken &&
                transfer.from === ethers_1.ZeroAddress &&
                (0, ethers_1.isHexString)(log.data, 32)) {
                addWrap(transfer.to, BigInt(log.data));
            }
            continue;
        }
        if (log.address.toLowerCase() === wrappedBaseToken &&
            log.topics.length === 2 &&
            log.topics[0] === WRAPPED_BASE_DEPOSIT_EVENT_SIGNATURE &&
            (0, ethers_1.isHexString)(log.data, 32)) {
            addWrap(`0x${log.topics[1].slice(-40).toLowerCase()}`, BigInt(log.data));
            continue;
        }
        if (isUserOperationEvent(log)) {
            operation += 1;
            continue;
        }
        if (log.address.toLowerCase() !== railgunAddress) {
            continue;
        }
        for (const shieldInterface of SHIELD_EVENT_INTERFACES) {
            const parsed = shieldInterface.parseLog(log);
            if (parsed?.name === 'Shield') {
                shieldCalls.push({
                    tree: Number(parsed.args.treeNumber),
                    startPosition: Number(parsed.args.startPosition),
                    commitmentCount: parsed.args.commitments.length,
                    transfersIn,
                    transfersBefore: [...transfersSoFar],
                    wrapsBefore: new Map(wrapsSoFar),
                });
                transfersIn = [];
                break;
            }
        }
    }
    return shieldCalls;
}
// Bounds the trace on a receipt built to make it expensive.
const MAX_TRACE_STEPS = 1000;
/**
 * Shield notes the receipt cannot trace to where their funds came from, such as funds a contract
 * passed on from a source the receipt does not show, or funds that came out of Railgun through a
 * shared adapt. It is final: no proof or address the app passes changes it, so these notes cannot
 * be unshielded to origin.
 */
class UnattributableShieldError extends Error {
    constructor(message) {
        super(message);
        this.name = 'UnattributableShieldError';
    }
}
exports.UnattributableShieldError = UnattributableShieldError;
/**
 * `reportAndSanitizeError` for the unshield-to-origin entry points. Their refusals reach the app
 * as thrown, so it can read who has to sign (`UnshieldToOriginOwnershipError.addresses`) or where
 * the shield stands (`UnshieldToOriginUnavailableError.status`); sanitizing would drop both.
 */
const reportUnshieldToOriginError = (func, 
// eslint-disable-next-line @typescript-eslint/no-explicit-any
err) => {
    if (err instanceof tx_unshield_to_origin_ownership_1.UnshieldToOriginOwnershipError ||
        err instanceof tx_unshield_to_origin_status_1.UnshieldToOriginUnavailableError ||
        err instanceof UnattributableShieldError) {
        (0, logger_1.sendErrorMessage)(`Caught error in RAILGUN Wallet SDK: ${func}`);
        (0, logger_1.sendErrorMessage)(err);
        return err;
    }
    return (0, error_1.reportAndSanitizeError)(func, err);
};
exports.reportUnshieldToOriginError = reportUnshieldToOriginError;
/**
 * Traces one token back from the account that shielded it to the account that funded it.
 *
 * Relay adapt shields `balanceOf(address(this))`, so the transfer into the proxy names the adapt
 * rather than the account behind it. Hops match on token address: a shield request with
 * `value == 0` takes the whole balance, so the amount reaching the proxy need not equal the amount
 * that funded it.
 *
 * Where the token came into an account from decides where the trace goes next:
 * - an account — externally owned, delegated under EIP-7702, or an ERC-4337 smart account that ran
 *   a UserOperation in this transaction — or a contract passing the token on, such as a router:
 *   it funded the token, so the trace follows it. A contract passes a token on when it took it in
 *   earlier, in the same UserOperation, from an account not already on this trace; a pooled
 *   contract paying out another operation's deposit, or the traced account's own token coming back
 *   to it, is not passing anything on. An account refunded part of what it sent is still the
 *   funder.
 * - any other contract: it paid from a balance it held before, as a lending market, a reward
 *   distributor or a bridge does, so this is a payout, which this account owns.
 * - a counterparty in a call: an account this one paid in a different token, or whose own token
 *   this one burned, as a vault's shares are the vault's token. The token is the call's output, so
 *   the trace follows what this account paid in, such as a swap's input. A payment counts only
 *   when logged in the same UserOperation as the token it paid for, and what the trace follows
 *   from there is known only from that token's own contract, which can log any sender it likes:
 *   so past a payment the trace ends only at an account `actedInOperation` recognises as having
 *   acted in that operation (the transaction's sender outside a bundle, its target, or the
 *   operation's own sender), and refuses any other.
 * - the zero address: the token was minted, so the trace follows what this account paid in other
 *   tokens before the mint, such as a vault deposit. Minted without payment, this account owns it.
 * - the Railgun proxy: the token was unshielded in this transaction, so it has no public origin.
 *   It goes back only to `ranByRelayAdapt7702`, the RelayAdapt7702 account the transaction was
 *   sent to, which ran the unshield; without one, it is refused (below).
 * - a wrap of the base token that `wrapPayer` names: this account wrapped ETH the RelayAdapt7702
 *   account's own calls sent it, which leaves no transfer, so the wrap goes back to that account.
 * - nothing: this account shielded a balance it already held, and is the shielder as far as the
 *   receipt shows. That includes a service that collected the funds from a customer in an
 *   earlier transaction, or an ERC-4337 smart account a service runs for its customers: whoever
 *   controls the account, no receipt of this transaction can show the customer.
 *
 * An account `isOwnAccount` recognises, the wallet's authorised 7702 ephemeral, ends the trace
 * wherever it is reached. Anywhere else the trace ends, it only returns an account `isActor`
 * recognises as having acted in the transaction: an account as above, or the contract the
 * transaction called. Ending at any other contract, which may be passing on funds from a source
 * the receipt does not show, such as a smart account that paid it outside a UserOperation, it
 * refuses. The proxy and the zero address are never returned, and a token that traces back to
 * more than one account is refused outright, whatever is proven.
 */
function traceToFundingAccount(transfers, token, shieldedFrom, railgunAddress, ranByRelayAdapt7702, wrapPayer, isOwnAccount, isAccount, isActor, actedInOperation) {
    const indexed = transfers.map((transfer, index) => ({ transfer, index }));
    const origins = new Set();
    let steps = 0;
    // Whether `sender` is passing on `tracedToken` with the transfer at `outflow`.
    const passesOn = (sender, tracedToken, outflow, path) => indexed.some(earlier => earlier.index < outflow.index &&
        earlier.transfer.to === sender &&
        earlier.transfer.token === tracedToken &&
        earlier.transfer.operation === outflow.transfer.operation &&
        !path.has(`${earlier.transfer.from}:${tracedToken}`));
    const trace = (account, tracedToken, path, viaInput) => {
        steps += 1;
        if (steps > MAX_TRACE_STEPS) {
            throw new UnattributableShieldError(`Could not attribute the shield: token ${token} passes through too many transfers to trace.`);
        }
        if (isOwnAccount(account)) {
            origins.add(account);
            return;
        }
        // Past a payment, only the UserOperation that logged it counts: a token that paid for the
        // shield in one operation was funded in that operation, and logs from another are someone
        // else's.
        const incoming = indexed.filter(({ transfer }) => transfer.token === tracedToken &&
            transfer.to === account &&
            (!(0, shared_models_1.isDefined)(viaInput) || transfer.operation === viaInput.operation));
        // An account that received an unshield is either the owner's own, such as a smart account
        // unshielding to itself, or someone else's adapt running unshield, calls, shield. The receipt
        // cannot tell which from the transfers. Only the RelayAdapt7702 account that ran the
        // transaction can take those funds back; anything else this account received is still traced,
        // so another funder is not paid to it.
        const unshielded = incoming.some(({ transfer }) => transfer.from === railgunAddress);
        if (unshielded) {
            if (!(0, shared_models_1.isDefined)(ranByRelayAdapt7702)) {
                throw new UnattributableShieldError(`Could not attribute the shield: token ${tracedToken} reached ${account} from the Railgun contract, so it was unshielded in this transaction into an account that could be the owner's or someone else's adapt.`);
            }
            origins.add(ranByRelayAdapt7702);
        }
        // A wrap of the base token that the RelayAdapt7702 account paid for with ETH its own calls sent
        // this account goes back to that account. The wrap shows as a mint on some chains and as no
        // transfer at all on others.
        const wrappedFor = wrapPayer(account, tracedToken);
        if ((0, shared_models_1.isDefined)(wrappedFor)) {
            origins.add(wrappedFor);
        }
        // What this account paid out in other tokens, burns included: a call's input, or the price of
        // a mint. Shields into the proxy pay for nothing.
        const paidOut = indexed.filter(({ transfer }) => transfer.from === account &&
            transfer.token !== tracedToken &&
            transfer.to !== railgunAddress);
        const statePath = new Set(path).add(`${account}:${tracedToken}`);
        const sources = new Map();
        const addSource = (sourceAccount, sourceToken, sourceViaInput) => sources.set(`${sourceAccount}:${sourceToken}`, {
            account: sourceAccount,
            token: sourceToken,
            viaInput: sourceViaInput,
        });
        let ownedHere = incoming.length === 0 && !(0, shared_models_1.isDefined)(wrappedFor);
        for (const { transfer, index } of incoming) {
            if (transfer.from === railgunAddress ||
                ((0, shared_models_1.isDefined)(wrappedFor) && transfer.from === ethers_1.ZeroAddress)) {
                continue;
            }
            // A payment counts only in the UserOperation this transfer was logged in: a call pays and
            // receives in one operation, and any contract can log a payment in its own token.
            const sameOperation = paidOut.filter(paid => paid.transfer.operation === transfer.operation);
            const inputs = transfer.from === ethers_1.ZeroAddress
                ? sameOperation.filter(paid => paid.index < index)
                : sameOperation.filter(paid => paid.transfer.to === transfer.from ||
                    (paid.transfer.to === ethers_1.ZeroAddress &&
                        paid.transfer.token === transfer.from));
            if (inputs.length > 0) {
                inputs.forEach(paid => addSource(account, paid.transfer.token, {
                    operation: transfer.operation,
                }));
            }
            else if (transfer.from === ethers_1.ZeroAddress) {
                ownedHere = true;
            }
            else if (isAccount(transfer.from) ||
                passesOn(transfer.from, tracedToken, { transfer, index }, statePath)) {
                addSource(transfer.from, tracedToken, viaInput);
            }
            else {
                // A contract paying from a balance it already held did not fund the shield.
                ownedHere = true;
            }
        }
        // A source already on this path is the token coming back round, such as a refund to the
        // account that funded it, and adds nothing. Nor does this account own what was unshielded to
        // it, or a wrap the RelayAdapt7702 account paid for.
        const next = Array.from(sources.entries())
            .filter(([key]) => !statePath.has(key))
            .map(([, source]) => source);
        if (ownedHere || (next.length === 0 && !unshielded && !(0, shared_models_1.isDefined)(wrappedFor))) {
            if (!isActor(account)) {
                throw new UnattributableShieldError(`Could not attribute the shield: token ${token} traces back to ${account}, a contract that did not act in this transaction, so it may be passing on funds from a source the receipt does not show.`);
            }
            // The token that paid for the shield is known only from its own contract's logs, which can
            // name any account as its sender. Past a payment the trace ends only at an account that
            // acted in that operation: the sender or target of the transaction, or the account that
            // ran the UserOperation. Any other is refused rather than asked to prove itself.
            if ((0, shared_models_1.isDefined)(viaInput) && !actedInOperation(account, viaInput.operation)) {
                throw new UnattributableShieldError(`Could not attribute the shield: token ${token} was paid for with ${tracedToken}, whose contract logs ${account} as supplying it, but ${account} did not act in this transaction, so the receipt cannot show that it did.`);
            }
            origins.add(account);
        }
        next.forEach(source => trace(source.account, source.token, statePath, source.viaInput));
    };
    trace(shieldedFrom, token, new Set(), undefined);
    // Several funders behind one call's token are final, as they are across calls (see
    // `refuseSeveralFunders`): one unshield returns a token to one account, so none of them may take
    // the others' share.
    if (origins.size > 1) {
        throw new Error(`Could not attribute the shield: token ${token} traces back to ${origins.size} accounts (${Array.from(origins).join(', ')}). One unshield returns a token to one account, so these notes cannot be unshielded to origin.`);
    }
    const [origin] = origins;
    return origin;
}
/**
 * Whether `account` shielded as a RelayAdapt7702 ephemeral acting under its own authorization.
 *
 * The SDK sends every 7702 action to the ephemeral itself, in a type-4 transaction carrying the
 * ephemeral's signed authorization to RelayAdapt7702, whose `execute` and `multicall` run only on
 * the ephemeral's own signature. Such an account chose to shield. A pass-through contract carries
 * no such authorization.
 */
function isAuthorizedRelayAdapt7702(transaction, account, networkName) {
    if (transaction.to?.toLowerCase() !== account) {
        return false;
    }
    const { relayAdapt7702Contract, relayAdapt7702History } = shared_models_1.NETWORK_CONFIG[networkName];
    const implementations = [relayAdapt7702Contract, ...relayAdapt7702History]
        .filter(address => address.length > 0)
        .map(address => address.toLowerCase());
    return (transaction.authorizationList ?? []).some(authorization => {
        if (!implementations.includes(authorization.address.toLowerCase())) {
            return false;
        }
        // An invalid authorization is skipped on chain rather than failing the transaction, so one
        // that cannot be recovered is simply not this account's.
        try {
            return ((0, ethers_1.verifyAuthorization)(authorization, authorization.signature).toLowerCase() ===
                account);
        }
        catch (err) {
            return false;
        }
    });
}
/**
 * The ETH that `account`'s own RelayAdapt7702 batch sent each recipient, read from the
 * transaction's calldata: the value of every call in its `multicall` or `execute`, which its own
 * signature authorised. A call that failed, which RelayAdapt7702 logs as `CallError`, sent nothing.
 * None is counted when the sender attached ETH to a transaction sent to another account, as the
 * calls could be passing that ETH on, nor for calldata that is not such a batch.
 */
function ethSentByRelayAdapt7702Calls(transaction, receipt, account) {
    const sent = new Map();
    if (transaction.value > 0n && transaction.from.toLowerCase() !== account) {
        return sent;
    }
    let calls;
    try {
        const parsed = RELAY_ADAPT_7702_INTERFACE.parseTransaction({
            data: transaction.data,
        });
        if (parsed?.name === 'multicall') {
            calls = parsed.args.getValue('_calls');
        }
        else if (parsed?.name === 'execute') {
            calls = parsed.args.getValue('_actionData').calls;
        }
        else {
            return sent;
        }
    }
    catch {
        return sent;
    }
    const callErrorTopic = RELAY_ADAPT_7702_INTERFACE.getEvent('CallError')?.topicHash;
    const failed = new Set(receipt.logs
        .filter(log => log.address.toLowerCase() === account &&
        log.topics[0] === callErrorTopic)
        .map(log => Number(RELAY_ADAPT_7702_INTERFACE.parseLog(log)?.args.callIndex)));
    calls.forEach(({ to, value }, index) => {
        if (failed.has(index)) {
            return;
        }
        const recipient = to.toLowerCase();
        sent.set(recipient, (sent.get(recipient) ?? 0n) + value);
    });
    return sent;
}
/**
 * The account one `shield()` call's `token` came from. Funds unshielded in the same transaction,
 * and base token a contract wrapped from ETH the account's own calls sent it, come from the
 * RelayAdapt7702 account the transaction was sent to, which ran it (`relayAdapt7702Run`): the
 * wallet's own ephemeral, or the user's own 7702 account, proven like any other origin.
 */
function getShieldCallOrigin(shieldCall, token, transaction, railgunAddress, networkName, isAccount, actedInOperation, relayAdapt7702Run) {
    // Every shield request pulls its token into the proxy, so a call that moved none of this token
    // did not create the note, or the token emits no standard Transfer.
    const { transfersIn, transfersBefore } = shieldCall;
    if (!transfersIn.some(transfer => transfer.token === token)) {
        throw new UnattributableShieldError(`Could not attribute the shield: transaction ${transaction.hash} moved no ${token} into the Railgun contract, so the account that funded it cannot be read from the receipt.`);
    }
    // Only this token's transfers say who shielded it: any contract can log a transfer into the
    // proxy in its own token, and that must not make the call unattributable.
    const shieldedFromAddresses = Array.from(new Set(transfersIn
        .filter(transfer => transfer.token === token)
        .map(transfer => transfer.from)));
    if (shieldedFromAddresses.length > 1) {
        throw new UnattributableShieldError(`Could not attribute the shield: transaction ${transaction.hash} shielded from ${shieldedFromAddresses.length} addresses (${shieldedFromAddresses.join(', ')}).`);
    }
    const [shieldedFrom] = shieldedFromAddresses;
    // A base-token wrap leaves no transfer naming who supplied the ETH, so value sent with the call
    // stands in: a shield cannot be sponsored in base token, because the account that sent the
    // value is the account it left. Not when the transaction also unshielded, though: the wrapped
    // balance can then hold funds that were already private.
    const wrappedBase = shared_models_1.NETWORK_CONFIG[networkName].baseToken.wrappedAddress.toLowerCase();
    const paidForWithValue = transfersIn.every(transfer => transfer.token === wrappedBase) &&
        !transfersBefore.some(transfer => transfer.from === railgunAddress) &&
        transaction.value > 0n;
    // A 7702 ephemeral that shielded under its own authorization is the shielder, whatever paid it
    // earlier in the transaction, so the walk does not go past it.
    if (isAuthorizedRelayAdapt7702(transaction, shieldedFrom, networkName)) {
        return paidForWithValue ? transaction.from : shieldedFrom;
    }
    // The shared relay adapt holds no one's funds between transactions, so a shield routed through
    // it cannot be attributed from the receipt.
    const sharedRelayAdapts = [
        shared_models_1.NETWORK_CONFIG[networkName].relayAdaptContract,
        ...shared_models_1.NETWORK_CONFIG[networkName].relayAdaptHistory,
    ]
        .filter(address => address.length > 0)
        .map(address => address.toLowerCase());
    // A contract that wraps ETH and shields it leaves no transfer naming who supplied the ETH. When
    // the RelayAdapt7702 account's own calls sent it at least as much ETH as it wrapped before this
    // call, the account paid for the wrap.
    const wrapPayer = (account, tracedToken) => {
        const wrapped = shieldCall.wrapsBefore.get(account) ?? 0n;
        if (!(0, shared_models_1.isDefined)(relayAdapt7702Run) ||
            tracedToken !== wrappedBase ||
            wrapped === 0n) {
            return undefined;
        }
        const sent = relayAdapt7702Run.ethSentTo.get(account) ?? 0n;
        return sent >= wrapped ? relayAdapt7702Run.account : undefined;
    };
    const origin = traceToFundingAccount(transfersBefore, token, shieldedFrom, railgunAddress, relayAdapt7702Run?.account, wrapPayer, account => isAuthorizedRelayAdapt7702(transaction, account, networkName), isAccount, account => isAccount(account) || account === transaction.to?.toLowerCase(), actedInOperation);
    // The trace ended at the account the transaction called, and value went there with the call:
    // a router or the shared relay adapt wrapping ETH it was sent. The wrap names no one, so the
    // value is the evidence of who paid for it.
    if (paidForWithValue && transaction.to?.toLowerCase() === origin) {
        return transaction.from;
    }
    if (sharedRelayAdapts.includes(origin)) {
        throw new UnattributableShieldError(`Could not attribute the shield: transaction ${transaction.hash} traces back to Relay Adapt ${origin}, which is shared and cannot be the account that funded it.`);
    }
    // The trace can also end at the contract the transaction called, shielding a balance it held:
    // a smart wallet the user owns, or a router or another service's contract that may have no way
    // to send the funds on. It is the origin either way, and only a smart wallet can prove, with
    // ERC-1271, that it belongs to the user.
    return origin;
}
/**
 * Traces one `shield()` call's `token` to the account it came from (see `getShieldCallOrigin`).
 * A refusal is kept for the caller to report; any other error is a failure.
 */
function attributeShieldCall(shieldCall, token, transaction, railgunAddress, networkName, isAccount, actedInOperation, relayAdapt7702Run) {
    try {
        // Lowercase, as the value rule returns the transaction's sender checksummed.
        const origin = getShieldCallOrigin(shieldCall, token, transaction, railgunAddress, networkName, isAccount, actedInOperation, relayAdapt7702Run);
        return { origin: origin.toLowerCase() };
    }
    catch (err) {
        if (!(err instanceof UnattributableShieldError)) {
            throw err;
        }
        return { refusal: err };
    }
}
/**
 * One refusal for every call the trace could not attribute, for every token. It is final: nothing
 * the app passes can name where those funds came from.
 */
function unattributableShieldError(refusals) {
    const reasons = Array.from(new Set(refusals.map(({ message }) => message.replace(/^Could not attribute the shield: /, '')))).map((text, index) => index === 0 ? text : `${text.charAt(0).toUpperCase()}${text.slice(1)}`);
    return new UnattributableShieldError(`Could not attribute the shield: ${reasons.join(' ')}`);
}
/**
 * Refuses one token that notes from several accounts hold, naming each and its amount.
 *
 * One token from several funders into this wallet cannot be returned to them. The engine allows
 * one unshield per token in a proof (TransactionBatch.addUnshieldData), and splitting the token
 * over several unshields would leave change: a new note that is not a shield note from this
 * transaction, which unshield-to-origin can never spend, so part of it would be stranded.
 * Returning each funder's part needs unshield-to-origin by note in the engine, spending each note
 * whole to its own funder. Until then this refuses, naming each funder and the amount of this
 * token it shielded to the wallet. No proof changes that, so it is a plain error.
 */
function refuseSeveralFunders(token, transaction, amountsByAccount) {
    if (amountsByAccount.size <= 1) {
        return;
    }
    const funders = Array.from(amountsByAccount, ([account, amount]) => `${account}: ${amount}`).join(', ');
    throw new Error(`Could not attribute the shield: token ${token} in transaction ${transaction.hash} came from ${amountsByAccount.size} accounts (${funders}; amounts in the token's base units). One unshield returns a token to one account, and splitting it would leave change that can never be returned, so these notes cannot be unshielded to origin.`);
}
/**
 * The account each of the wallet's shielded tokens came from, keyed by token hash. Whether each
 * one belongs to the user is for the caller to establish.
 *
 * `balances` holds only the calling wallet's notes. A shield transaction can pay several 0zk
 * addresses, and each owner unshields their own notes to origin, so there is no single
 * unshield-to-origin for a transaction.
 *
 * Every note is traced from the `shield()` call that created it, found by the note's tree and
 * position, so other accounts shielding in the same transaction do not affect the answer. A token
 * the trace finds several funders for is refused outright. So is every call the trace cannot
 * attribute, together, in one `UnattributableShieldError` for every token.
 */
function getShieldOriginAddresses(balances, receipt, transaction, railgunContractAddress, networkName, isAccount, actedInOperation, isUserOperationEvent, relayAdapt7702Run) {
    const railgunAddress = railgunContractAddress.toLowerCase();
    const shieldCalls = shieldCallsFromReceipt(receipt, railgunAddress, isUserOperationEvent, shared_models_1.NETWORK_CONFIG[networkName].baseToken.wrappedAddress.toLowerCase());
    const origins = {};
    const refusals = [];
    for (const [tokenHash, { tokenData, utxos }] of Object.entries(balances)) {
        const token = (0, railgun_1.parseRailgunTokenAddress)(tokenData.tokenAddress).toLowerCase();
        const amountsByOrigin = new Map();
        for (const utxo of utxos) {
            const shieldCall = shieldCalls.find(call => call.tree === utxo.tree &&
                utxo.position >= call.startPosition &&
                utxo.position < call.startPosition + call.commitmentCount);
            if (!(0, shared_models_1.isDefined)(shieldCall)) {
                throw new Error(`Could not attribute the shield: transaction ${transaction.hash} has no Shield event that created the note at tree ${utxo.tree}, position ${utxo.position}.`);
            }
            const attribution = attributeShieldCall(shieldCall, token, transaction, railgunAddress, networkName, isAccount, actedInOperation, relayAdapt7702Run);
            if ('refusal' in attribution) {
                refusals.push(attribution.refusal);
            }
            else {
                amountsByOrigin.set(attribution.origin, (amountsByOrigin.get(attribution.origin) ?? 0n) + utxo.note.value);
            }
        }
        refuseSeveralFunders(token, transaction, amountsByOrigin);
        // The balances list every token the wallet has held; only notes from this shield remain.
        const [origin] = amountsByOrigin.keys();
        if ((0, shared_models_1.isDefined)(origin)) {
            origins[tokenHash] = origin;
        }
    }
    if (refusals.length > 0) {
        throw unattributableShieldError(refusals);
    }
    return origins;
}
/**
 * The recipients that return the wallet's notes from `originalShieldTxid` to where they came from.
 *
 * Unshield-to-origin pays only an account proven to be the user's:
 * - the wallet's own RelayAdapt7702 ephemeral that ran the interaction, recognised from the
 *   wallet's keys when the app passes its `encryptionKey`: only one derived from its mnemonic and
 *   still delegated to the current RelayAdapt7702 or an earlier official one. A pinned or
 *   custom-signer ephemeral, or one no longer delegated there, is refused and needs manual
 *   review; or
 * - the account the route of the funds names, once it proves it belongs to the user with a
 *   signature in `ownershipProofs` (see `getUnshieldToOriginOwnershipTypedData`). An externally
 *   owned or 7702 account signs with its key; a smart account answers ERC-1271.
 *
 * Nothing else is returned, and no address stands in for the one the route names. A service, a
 * gas sponsor, a broadcaster, a router or anyone else's account cannot prove it is the user's, so
 * funds that came from one are never returned. Nor are the Railgun proxy, the zero address or the
 * relay adapts.
 *
 * The route: each note is traced back from the `shield()` call that created it to the account its
 * token came from (see `getShieldOriginAddresses`). Funds that came out of Railgun in the same
 * transaction go back only to the RelayAdapt7702 account the transaction was sent to, which ran the
 * interaction.
 *
 * Refusals:
 * - several funders for one token is a plain error, and final;
 * - a route that cannot be read is an `UnattributableShieldError`, and final;
 * - origins not yet proven are refused together in one `UnshieldToOriginOwnershipError` naming
 *   each address that has to sign;
 * - a proof that does not verify is an error.
 */
const getERC20AndNFTAmountRecipientsForUnshieldToOrigin = async (txidVersion, networkName, railgunWalletID, shieldTxid, options = {}) => {
    const originalShieldTxid = (0, tx_unshield_to_origin_ownership_1.normalizeShieldTxid)(shieldTxid);
    const { ownershipProofs = [], encryptionKey, mnemonicPassword } = options;
    const malformedProof = ownershipProofs.find(({ address, signature }) => !(0, ethers_1.isAddress)(address) || !(0, ethers_1.isHexString)(signature));
    if ((0, shared_models_1.isDefined)(malformedProof)) {
        throw new Error(`ownershipProofs holds a proof for ${malformedProof.address}, which needs an address and a hex signature.`);
    }
    await (0, tx_unshield_to_origin_status_1.assertUnshieldToOriginAvailable)(txidVersion, networkName, railgunWalletID, originalShieldTxid);
    const wallet = (0, railgun_1.walletForID)(railgunWalletID);
    const chain = shared_models_1.NETWORK_CONFIG[networkName].chain;
    const balances = await wallet.getTokenBalancesForUnshieldToOrigin(txidVersion, chain, originalShieldTxid);
    const provider = (0, railgun_1.getFallbackProviderForNetwork)(networkName);
    const [transaction, receipt] = await Promise.all([
        provider.getTransaction(originalShieldTxid),
        provider.getTransactionReceipt(originalShieldTxid),
    ]);
    if (!transaction) {
        throw new Error('Could not find shield transaction from RPC');
    }
    if (!receipt) {
        throw new Error('Could not find shield transaction receipt from RPC');
    }
    const network = shared_models_1.NETWORK_CONFIG[networkName];
    const railgunContractAddress = network.proxyContract;
    if (!railgunContractAddress) {
        throw new Error(`Could not find Railgun proxy contract for network: ${networkName}`);
    }
    // Whether each account that sent a token in the receipt is an account rather than a contract
    // paying out: an EOA, one delegated under EIP-7702 (whose code is the 0xef0100 designator), or an
    // ERC-4337 smart account that ran a UserOperation in this transaction. The trace takes an
    // account's transfers as its own funds, and a contract's as a payout unless the contract is
    // passing on what it had just received.
    const railgunAddress = railgunContractAddress.toLowerCase();
    // The EntryPoint names each smart account it ran a UserOperation for. Only the contract the
    // transaction called is trusted to say so, as a bundler calls the EntryPoint directly: any
    // contract can emit the same event. A bundle sent through a wrapper contract gets no such names.
    const isUserOperationEvent = (log) => log.address.toLowerCase() === transaction.to?.toLowerCase() &&
        log.topics.length === 4 &&
        log.topics[0] === USER_OPERATION_EVENT_SIGNATURE;
    // The sender of each UserOperation, in the order the EntryPoint ran them.
    const userOperationSendersInOrder = receipt.logs
        .filter(isUserOperationEvent)
        .map(log => `0x${log.topics[2].slice(-40).toLowerCase()}`);
    const userOperationSenders = new Set(userOperationSendersInOrder);
    // Whether `account` acted in UserOperation `operation` (0 outside a bundle): it sent the
    // transaction, unless a bundler did; it is the account the transaction was sent to; or it ran
    // that UserOperation.
    const actedInOperation = (account, operation) => account === transaction.to?.toLowerCase() ||
        (userOperationSendersInOrder.length === 0 &&
            account === transaction.from.toLowerCase()) ||
        userOperationSendersInOrder[operation] === account;
    // The transaction's target too, as it can be the RelayAdapt7702 account that ran the transaction.
    const senders = Array.from(new Set([
        ...receipt.logs
            .map(log => erc20TransferFromLog(log))
            .filter(shared_models_1.isDefined)
            .map(transfer => transfer.from),
        transaction.to?.toLowerCase(),
    ]
        .filter(shared_models_1.isDefined)
        .filter(sender => sender !== railgunAddress && sender !== ethers_1.ZeroAddress)));
    const senderCodes = new Map(await Promise.all(senders.map(async (sender) => [sender, await provider.getCode(sender)])));
    const isAccount = (account) => {
        if (userOperationSenders.has(account)) {
            return true;
        }
        const code = senderCodes.get(account);
        return code === '0x' || (code?.startsWith('0xef0100') ?? false);
    };
    // The account the transaction was sent to, when it ran an official RelayAdapt7702: it carries its
    // own authorization in the transaction, or its code delegates to one.
    const relayAdapt7702Implementations = [
        network.relayAdapt7702Contract,
        ...network.relayAdapt7702History,
    ]
        .filter(address => address.length > 0)
        .map(address => address.toLowerCase());
    const target = transaction.to?.toLowerCase();
    const targetCode = (0, shared_models_1.isDefined)(target) ? senderCodes.get(target) : undefined;
    const ranByRelayAdapt7702 = (0, shared_models_1.isDefined)(target) &&
        (isAuthorizedRelayAdapt7702(transaction, target, networkName) ||
            ((0, shared_models_1.isDefined)(targetCode) &&
                targetCode.startsWith('0xef0100') &&
                relayAdapt7702Implementations.includes(`0x${targetCode.slice(8)}`)))
        ? target
        : undefined;
    const relayAdapt7702Run = (0, shared_models_1.isDefined)(ranByRelayAdapt7702)
        ? {
            account: ranByRelayAdapt7702,
            ethSentTo: ethSentByRelayAdapt7702Calls(transaction, receipt, ranByRelayAdapt7702),
        }
        : undefined;
    const origins = getShieldOriginAddresses(balances, receipt, transaction, railgunContractAddress, networkName, isAccount, actedInOperation, isUserOperationEvent, relayAdapt7702Run);
    // The proxy, the zero address and the relay adapts, shared and 7702, hold no one's funds.
    const neverReturned = new Set([
        railgunAddress,
        ethers_1.ZeroAddress,
        network.relayAdaptContract,
        ...network.relayAdaptHistory,
        ...relayAdapt7702Implementations,
    ].map(address => address.toLowerCase()));
    const accounts = Array.from(new Set(Object.values(origins)));
    const forbidden = accounts.find(account => neverReturned.has(account));
    if ((0, shared_models_1.isDefined)(forbidden)) {
        throw new UnattributableShieldError(`Could not attribute the shield: the funds trace back to ${forbidden}, which holds no one's funds.`);
    }
    // The current RelayAdapt7702 and the earlier official ones in its history.
    const relayAdapt7702Delegations = relayAdapt7702Implementations.map(implementation => `0xef0100${implementation.slice(2)}`);
    // Only an account proven to be the user's is returned.
    const unproven = [];
    for (const account of accounts) {
        // Funds a RelayAdapt7702 account handled go back to it only while it is delegated to the current
        // RelayAdapt7702 or an earlier official one. The wallet's own ephemerals among them need no proof, but only one derived
        // from its mnemonic: a pinned or custom-signer ephemeral is whatever signer the app set, so it
        // is refused whatever is passed. Telling them apart takes the wallet's key.
        const ranTheTransaction = account === ranByRelayAdapt7702;
        if (ranTheTransaction && !(0, shared_models_1.isDefined)(encryptionKey)) {
            throw new Error(`The funds came from ${account}, the RelayAdapt7702 account that ran the shield transaction. Pass the wallet's encryptionKey so the SDK can tell whether it is one of the wallet's own ephemerals.`);
        }
        const ephemeral = (0, shared_models_1.isDefined)(encryptionKey)
            ? // eslint-disable-next-line no-await-in-loop
                await (0, tx_unshield_to_origin_ownership_1.walletEphemeralKind)(railgunWalletID, networkName, account, encryptionKey, mnemonicPassword)
            : undefined;
        if (ephemeral === 'custom') {
            throw new UnattributableShieldError(`Could not attribute the shield: the funds came from ${account}, this wallet's pinned or custom-signer RelayAdapt7702 ephemeral. Unshield-to-origin returns funds only to an ephemeral derived from the wallet's mnemonic, so this shield needs manual review.`);
        }
        if (ephemeral === 'derived' || ranTheTransaction) {
            const code = 
            // eslint-disable-next-line no-await-in-loop
            senderCodes.get(account) ?? (await provider.getCode(account));
            if (!relayAdapt7702Delegations.includes(code.toLowerCase())) {
                throw new UnattributableShieldError(`Could not attribute the shield: the funds came from ${account}, a RelayAdapt7702 account that is not delegated to an official RelayAdapt7702 now. Unshield-to-origin returns funds only to one actively delegated to the current RelayAdapt7702 or an earlier official one, so this shield needs manual review.`);
            }
            if (ephemeral === 'derived') {
                continue;
            }
        }
        const proof = ownershipProofs.find(({ address }) => address.toLowerCase() === account);
        if ((0, shared_models_1.isDefined)(proof)) {
            // eslint-disable-next-line no-await-in-loop
            const verified = await (0, tx_unshield_to_origin_ownership_1.verifyOwnershipProof)(provider, networkName, railgunWalletID, originalShieldTxid, account, proof.signature);
            if (!verified) {
                throw new Error(`The ownership proof passed for ${account} does not verify. It must be that account's signature, or its ERC-1271 approval, of the unshield-to-origin ownership message for this wallet, shield and chain (getUnshieldToOriginOwnershipTypedData).`);
            }
        }
        else {
            unproven.push(account);
        }
    }
    if (unproven.length > 0) {
        throw new tx_unshield_to_origin_ownership_1.UnshieldToOriginOwnershipError(`Could not attribute the shield: the funds came from ${unproven.join(', ')}, which ${unproven.length === 1 ? 'has' : 'have'} not been proven to belong to the user. Sign the unshield-to-origin ownership message (getUnshieldToOriginOwnershipTypedData) with each and pass the signatures in ownershipProofs; for the wallet's own ephemeral, pass its encryptionKey. Sign only with accounts the user controls: the funds go to the account that signs, so a signature obtained from a service, a counterparty or anyone else would send them there. An account the user cannot sign for means the shield cannot be unshielded to origin.`, unproven);
    }
    // Each token goes back to the account it came from, one entry per token: the engine allows one
    // unshield per token in a proof.
    const erc20AmountRecipients = [];
    const nftAmountRecipients = [];
    for (const [tokenHash, recipientAddress] of Object.entries(origins)) {
        const tokenBalances = { [tokenHash]: balances[tokenHash] };
        erc20AmountRecipients.push(...(0, railgun_1.getSerializedERC20Balances)(tokenBalances)
            .filter(({ amount }) => amount > 0n)
            .map(erc20Amount => ({
            ...erc20Amount,
            recipientAddress,
        })));
        nftAmountRecipients.push(...(0, railgun_1.getSerializedNFTBalances)(tokenBalances)
            .filter(({ amount }) => amount > 0n)
            .map(nftAmount => ({
            ...nftAmount,
            recipientAddress,
        })));
    }
    (0, tx_unshield_to_origin_ownership_1.markResolvedRecipients)(networkName, railgunWalletID, originalShieldTxid, erc20AmountRecipients, nftAmountRecipients);
    return { erc20AmountRecipients, nftAmountRecipients };
};
exports.getERC20AndNFTAmountRecipientsForUnshieldToOrigin = getERC20AndNFTAmountRecipientsForUnshieldToOrigin;
/**
 * Populates the unshield-to-origin transaction proved by `generateUnshieldToOriginProof`. The
 * recipients are resolved again, as there, so the transaction pays only where the route of the
 * funds leads, and only while the shield is still pending or blocked.
 */
const populateProvedUnshieldToOrigin = async (shieldTxid, txidVersion, networkName, railgunWalletID, encryptionKey, ownershipProofs, gasDetails, mnemonicPassword) => {
    try {
        const originalShieldTxid = (0, tx_unshield_to_origin_ownership_1.normalizeShieldTxid)(shieldTxid);
        const { erc20AmountRecipients, nftAmountRecipients } = await (0, exports.getERC20AndNFTAmountRecipientsForUnshieldToOrigin)(txidVersion, networkName, railgunWalletID, originalShieldTxid, { ownershipProofs, encryptionKey, mnemonicPassword });
        const { transaction, nullifiers, preTransactionPOIsPerTxidLeafPerList } = await (0, proof_cache_1.populateProvedTransaction)(txidVersion, networkName, shared_models_1.ProofType.Unshield, railgunWalletID, false, // showSenderAddressToRecipient
        undefined, // memoText
        erc20AmountRecipients, nftAmountRecipients, undefined, // relayAdaptUnshieldERC20AmountRecipients
        undefined, // relayAdaptUnshieldNFTAmounts
        undefined, // relayAdaptShieldERC20Recipients
        undefined, // relayAdaptShieldNFTRecipients
        undefined, // crossContractCalls
        undefined, // broadcasterFeeERC20AmountRecipient
        true, // sendWithPublicWallet
        undefined, // overallBatchMinGasPrice
        gasDetails, originalShieldTxid);
        return {
            nullifiers,
            transaction,
            preTransactionPOIsPerTxidLeafPerList,
        };
    }
    catch (err) {
        throw (0, exports.reportUnshieldToOriginError)(exports.populateProvedUnshieldToOrigin.name, err);
    }
};
exports.populateProvedUnshieldToOrigin = populateProvedUnshieldToOrigin;
/**
 * Estimates gas for unshield-to-origin. The recipients are not the app's to choose: they are
 * resolved from the route of the funds (see `getERC20AndNFTAmountRecipientsForUnshieldToOrigin`),
 * with `ownershipProofs` from the accounts the route names.
 */
const gasEstimateForUnprovenUnshieldToOrigin = async (shieldTxid, txidVersion, networkName, railgunWalletID, encryptionKey, ownershipProofs, mnemonicPassword) => {
    try {
        const originalShieldTxid = (0, tx_unshield_to_origin_ownership_1.normalizeShieldTxid)(shieldTxid);
        const { erc20AmountRecipients, nftAmountRecipients } = await (0, exports.getERC20AndNFTAmountRecipientsForUnshieldToOrigin)(txidVersion, networkName, railgunWalletID, originalShieldTxid, { ownershipProofs, encryptionKey, mnemonicPassword });
        // Use dead address for private transaction gas estimate
        const fromWalletAddress = tx_generator_1.DUMMY_FROM_ADDRESS;
        const overallBatchMinGasPrice = 0n;
        const serializedTransactions = await (0, tx_generator_1.generateDummyProofTransactions)(shared_models_1.ProofType.Unshield, networkName, railgunWalletID, txidVersion, encryptionKey, false, // showSenderAddressToRecipient
        undefined, // memoText
        erc20AmountRecipients, nftAmountRecipients, undefined, // broadcasterFeeERC20Amount
        true, // sendWithPublicWallet
        overallBatchMinGasPrice, originalShieldTxid, // originShieldTxidForSpendabilityOverride
        mnemonicPassword);
        const transaction = await (0, tx_generator_1.generateTransact)(txidVersion, serializedTransactions, networkName, true);
        const gasEstimate = await (0, tx_gas_details_1.getGasEstimate)(txidVersion, networkName, transaction, fromWalletAddress, true, // sendWithPublicWallet
        false);
        return (0, tx_gas_details_1.gasEstimateResponse)(gasEstimate, undefined, // broadcasterFeeCommitment
        true);
    }
    catch (err) {
        throw (0, exports.reportUnshieldToOriginError)(exports.gasEstimateForUnprovenUnshieldToOrigin.name, err);
    }
};
exports.gasEstimateForUnprovenUnshieldToOrigin = gasEstimateForUnprovenUnshieldToOrigin;
//# sourceMappingURL=tx-unshield.js.map