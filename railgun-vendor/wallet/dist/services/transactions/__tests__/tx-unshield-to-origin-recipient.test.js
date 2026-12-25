"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const chai_1 = __importDefault(require("chai"));
const chai_as_promised_1 = __importDefault(require("chai-as-promised"));
const sinon_1 = __importDefault(require("sinon"));
const engine_1 = require("@railgun-community/engine");
const shared_models_1 = require("@railgun-community/shared-models");
const ethers_1 = require("ethers");
const Wallets = __importStar(require("../../railgun/wallets/wallets"));
const Providers = __importStar(require("../../railgun/core/providers"));
const UnshieldToOriginStatusModule = __importStar(require("../tx-unshield-to-origin-status"));
const tx_unshield_1 = require("../tx-unshield");
const mocks_test_1 = require("../../../tests/mocks.test");
chai_1.default.use(chai_as_promised_1.default);
const { expect } = chai_1.default;
const NETWORK = shared_models_1.NetworkName.Ethereum;
const { proxyContract, relayAdaptContract, relayAdaptHistory, relayAdapt7702Contract, } = shared_models_1.NETWORK_CONFIG[NETWORK];
const ERC20_TRANSFER_EVENT_SIGNATURE = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const WALLET_ID = 'mock-railgun-wallet-id';
const RAILGUN_ADDRESS = '0zk1qmockrailgunaddress';
const ENCRYPTION_KEY = 'mock-encryption-key';
const SHIELD_TXID = '0x1111111111111111111111111111111111111111111111111111111111111111';
const signingAccount = (key) => ({
    key,
    address: key.address.toLowerCase(),
});
const shielder = signingAccount(new ethers_1.Wallet(`0x${'11'.repeat(32)}`));
const otherShielder = signingAccount(new ethers_1.Wallet(`0x${'22'.repeat(32)}`));
const submitter = signingAccount(new ethers_1.Wallet(`0x${'33'.repeat(32)}`));
/**
 * An account the transaction was sent to with no RelayAdapt7702 authorization of its own, such as a
 * third-party router: the walk goes through it to whoever funded it.
 */
const passThrough = signingAccount(new ethers_1.Wallet(`0x${'44'.repeat(32)}`));
const SHIELDER = shielder.address;
const OTHER_SHIELDER = otherShielder.address;
const SUBMITTER = submitter.address;
const PASS_THROUGH = passThrough.address;
/** Stands in for an ERC-4337 EntryPoint / aggregator: not a Railgun contract. */
const UNKNOWN_INTERMEDIARY = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
/**
 * A 7702 ephemeral as the SDK uses it: the transaction is sent to it, carrying its own signed
 * authorization to RelayAdapt7702.
 */
const ephemeral = signingAccount(ethers_1.Wallet.createRandom());
const EPHEMERAL_ADDRESS = ephemeral.address;
let ephemeralAuthorization;
/** The 0zk address the stubbed wallet reports. */
let walletRailgunAddress;
const erc20Note = (tokenAddress, position, value = 1000n) => ({
    tokenType: engine_1.TokenType.ERC20,
    tokenAddress,
    tokenSubID: '0x00',
    position,
    value,
});
const nftNote = (tokenAddress, position) => ({
    tokenType: engine_1.TokenType.ERC721,
    tokenAddress,
    tokenSubID: '0x01',
    position,
    value: 1n,
});
/** The wallet's unspent notes from the shield transaction, all in tree 0. */
let walletNotes;
/** Code the stubbed provider returns for an address; every other address is an EOA. */
let codeAt;
/**
 * How contracts answer ERC-1271 `isValidSignature`: a smart account approves its own ownership
 * message only, a broken one approves anything. Any other contract has no answer.
 */
let erc1271;
const ERC1271 = new ethers_1.Interface([
    'function isValidSignature(bytes32 hash, bytes signature) view returns (bytes4)',
]);
const walletBalances = () => {
    const balances = {};
    for (const { tokenType, tokenAddress, tokenSubID, position, value } of walletNotes) {
        const tokenHash = `${tokenType}:${tokenAddress}:${tokenSubID}`;
        if (!(0, shared_models_1.isDefined)(balances[tokenHash])) {
            balances[tokenHash] = {
                balance: 0n,
                tokenData: { tokenType, tokenAddress, tokenSubID },
                utxos: [],
            };
        }
        balances[tokenHash].balance += value;
        balances[tokenHash].utxos.push({ tree: 0, position, note: { value } });
    }
    return balances;
};
const addressTopic = (address) => `0x000000000000000000000000${address.slice(2).toLowerCase()}`;
const transferLog = (from, to, token = mocks_test_1.MOCK_TOKEN_ADDRESS) => ({
    address: token,
    topics: [
        ERC20_TRANSFER_EVENT_SIGNATURE,
        addressTopic(from),
        addressTopic(to),
    ],
    data: '0x',
});
const railgunSmartWallet = new ethers_1.Interface(engine_1.ABIRailgunSmartWallet);
const railgunSmartWalletLegacy = new ethers_1.Interface(engine_1.ABIRailgunSmartWallet_Legacy_PreMar23);
/**
 * The event a `shield()` call emits after pulling its requests: `commitmentCount` commitments in
 * tree 0 from `startPosition`. The resolver reads only the tree and the range.
 */
const shieldEvent = (startPosition = 0, commitmentCount = 2, legacy = false) => {
    const commitments = Array.from({ length: commitmentCount }, () => ({
        npk: ethers_1.ZeroHash,
        token: { tokenType: 0, tokenAddress: mocks_test_1.MOCK_TOKEN_ADDRESS, tokenSubID: 0 },
        value: 1,
    }));
    const shieldCiphertext = commitments.map(() => ({
        encryptedBundle: [ethers_1.ZeroHash, ethers_1.ZeroHash, ethers_1.ZeroHash],
        shieldKey: ethers_1.ZeroHash,
    }));
    const { topics, data } = legacy
        ? railgunSmartWalletLegacy.encodeEventLog('Shield', [
            0,
            startPosition,
            commitments,
            shieldCiphertext,
        ])
        : railgunSmartWallet.encodeEventLog('Shield', [
            0,
            startPosition,
            commitments,
            shieldCiphertext,
            commitments.map(() => 0),
        ]);
    return { address: proxyContract, topics, data };
};
/** The event an ERC-4337 EntryPoint emits after running `sender`'s UserOperation. */
const userOperationEvent = (entryPoint, sender) => ({
    address: entryPoint,
    topics: [
        (0, ethers_1.id)('UserOperationEvent(bytes32,address,address,uint256,bool,uint256,uint256)'),
        ethers_1.ZeroHash,
        addressTopic(sender),
        addressTopic(ethers_1.ZeroAddress),
    ],
    data: ethers_1.AbiCoder.defaultAbiCoder().encode(['uint256', 'bool', 'uint256', 'uint256'], [0, true, 0, 0]),
});
/** A WETH9-style wrap: `account` wrapped `amount` of the base token. */
const wrapLog = (account, amount) => ({
    address: shared_models_1.NETWORK_CONFIG[NETWORK].baseToken.wrappedAddress,
    topics: [(0, ethers_1.id)('Deposit(address,uint256)'), addressTopic(account)],
    data: ethers_1.AbiCoder.defaultAbiCoder().encode(['uint256'], [amount]),
});
/** A wrap logged as a mint from the zero address, as Arbitrum's wrapped base token does. */
const wrapMintLog = (account, amount) => ({
    ...transferLog(ethers_1.ZeroAddress, account, shared_models_1.NETWORK_CONFIG[NETWORK].baseToken.wrappedAddress),
    data: ethers_1.AbiCoder.defaultAbiCoder().encode(['uint256'], [amount]),
});
const relayAdapt7702 = new ethers_1.Interface(engine_1.ABIRelayAdapt7702);
const batchCalls = (calls) => calls.map(({ to, value }) => ({ to, data: '0x', value }));
/** A RelayAdapt7702 account's own `multicall` of `calls`. */
const multicallData = (calls, requireSuccess = true) => relayAdapt7702.encodeFunctionData('multicall', [
    requireSuccess,
    batchCalls(calls),
    0n,
    '0x',
]);
/** A RelayAdapt7702 account's own `execute` of `calls`, with no Railgun transactions. */
const executeData = (calls) => relayAdapt7702.encodeFunctionData('execute', [
    [],
    { requireSuccess: true, minGasLimit: 0n, calls: batchCalls(calls) },
    0n,
    '0x',
]);
/** RelayAdapt7702's log of a call in `account`'s batch that failed. */
const callErrorLog = (account, callIndex) => ({
    address: account,
    ...relayAdapt7702.encodeEventLog('CallError', [callIndex, '0x']),
});
/**
 * Ends the receipt with the `Shield` event of its `shield()` call, covering the wallet's default
 * notes, unless the test supplies its own.
 */
const stubShieldTransaction = (logs, transactionFrom, transactionTo, contracts = [], transactionValue = 0n, authorizationList = [], transactionData = '0x') => {
    const withCode = new Set(contracts.map(address => address.toLowerCase()));
    const transaction = {
        hash: SHIELD_TXID,
        from: transactionFrom,
        to: transactionTo ?? null,
        value: transactionValue,
        data: transactionData,
        authorizationList,
    };
    const receiptLogs = logs.some(log => log.address === proxyContract)
        ? logs
        : [...logs, shieldEvent()];
    const receipt = { logs: receiptLogs };
    sinon_1.default.stub(Providers, 'getFallbackProviderForNetwork').returns({
        getTransaction: async () => transaction,
        getTransactionReceipt: async () => receipt,
        getCode: async (address) => codeAt[address.toLowerCase()] ??
            (withCode.has(address.toLowerCase()) ? '0x60006000' : '0x'),
        call: async ({ to, data }) => {
            const contract = to.toLowerCase();
            const [hash] = ERC1271.decodeFunctionData('isValidSignature', data);
            const { domain, types, message } = (0, tx_unshield_1.getUnshieldToOriginOwnershipTypedData)(NETWORK, WALLET_ID, SHIELD_TXID, contract);
            const approves = erc1271[contract] === 'anything' ||
                (erc1271[contract] === 'own message' &&
                    hash === ethers_1.TypedDataEncoder.hash(domain, types, message));
            return ethers_1.AbiCoder.defaultAbiCoder().encode(['bytes4'], [approves ? '0x1626ba7e' : '0xffffffff']);
        },
    });
};
const stubEphemeralShieldTransaction = (logs, transactionFrom = SUBMITTER, transactionValue = 0n) => stubShieldTransaction(logs, transactionFrom, EPHEMERAL_ADDRESS, [], transactionValue, [ephemeralAuthorization]);
/** The code of an account delegated to the current RelayAdapt7702. */
const RELAY_ADAPT_7702_DELEGATION = `0xef0100${relayAdapt7702Contract.slice(2).toLowerCase()}`;
/**
 * The wallet's RelayAdapt7702 ephemerals, oldest first, as the engine derives them, read by the
 * stubbed `fullWalletForID`. The current one is the newest unless `current` pins another, as a
 * pinned ephemeral or a custom signer does. By default the wallet has none.
 */
let walletEphemerals;
const stubWalletEphemerals = (ephemerals, { current, canonical = true, knownIndex, } = {}) => {
    walletEphemerals = { ephemerals, current, canonical, knownIndex };
};
/** An address no test uses, for an ephemeral index the stubbed wallet has no address for. */
const unusedEphemeral = (index) => `0x${'9'.repeat(36)}${index.toString(16).padStart(4, '0')}`;
/** Resolves as an app that passes the wallet's key does, plus `options`. */
const runResolution = (options) => (0, tx_unshield_1.getERC20AndNFTAmountRecipientsForUnshieldToOrigin)(shared_models_1.TXIDVersion.V2_PoseidonMerkle, NETWORK, WALLET_ID, SHIELD_TXID, { encryptionKey: ENCRYPTION_KEY, ...options });
/** Resolves without the wallet's key. */
const runResolutionWithoutKey = (options) => (0, tx_unshield_1.getERC20AndNFTAmountRecipientsForUnshieldToOrigin)(shared_models_1.TXIDVersion.V2_PoseidonMerkle, NETWORK, WALLET_ID, SHIELD_TXID, options);
/** `account`'s signature of its unshield-to-origin ownership message for this wallet and shield. */
const ownershipProof = async (account, shieldTxid = SHIELD_TXID, networkName = NETWORK) => {
    const { domain, types, message } = (0, tx_unshield_1.getUnshieldToOriginOwnershipTypedData)(networkName, WALLET_ID, shieldTxid, account.address);
    return {
        address: account.address,
        signature: await account.key.signTypedData(domain, types, message),
    };
};
const recipientsOf = ({ erc20AmountRecipients, nftAmountRecipients, }) => [...erc20AmountRecipients, ...nftAmountRecipients].map(({ recipientAddress }) => recipientAddress);
/**
 * Asserts the route names `account` for every note: refused until it proves it belongs to the
 * user, then every token goes back to it.
 */
const expectOwner = async (account) => {
    const err = await runResolution().catch((e) => e);
    expect(err).to.be.instanceOf(tx_unshield_1.UnshieldToOriginOwnershipError);
    expect(err.addresses).to.deep.equal([
        account.address,
    ]);
    const recipients = recipientsOf(await runResolution({ ownershipProofs: [await ownershipProof(account)] }));
    expect(recipients).to.not.be.empty;
    recipients.forEach(recipient => expect(recipient).to.equal(account.address));
};
/**
 * Asserts the route names the wallet's own ephemeral: refused without the wallet's key, and
 * returned with it, no proof needed.
 */
const expectWalletEphemeral = async () => {
    stubWalletEphemerals([EPHEMERAL_ADDRESS]);
    codeAt[EPHEMERAL_ADDRESS] = RELAY_ADAPT_7702_DELEGATION;
    await expect(runResolutionWithoutKey()).to.eventually.be.rejectedWith(/Pass the wallet's encryptionKey/);
    const recipients = recipientsOf(await runResolution());
    expect(recipients).to.not.be.empty;
    recipients.forEach(recipient => expect(recipient).to.equal(EPHEMERAL_ADDRESS));
};
/** Asserts the route cannot be read: final, whatever proof the app passes. */
const expectUnattributable = async (reason) => {
    const errors = await Promise.all([
        runResolution().catch((e) => e),
        runResolution({
            ownershipProofs: [
                await ownershipProof(shielder),
                await ownershipProof(submitter),
            ],
        }).catch((e) => e),
    ]);
    errors.forEach(err => {
        expect(err).to.be.instanceOf(tx_unshield_1.UnattributableShieldError);
        expect(err.message).to.match(reason);
    });
};
describe('tx-unshield-to-origin-recipient', () => {
    before(async () => {
        ephemeralAuthorization = await ephemeral.key.authorize({
            address: relayAdapt7702Contract,
            nonce: 0n,
            chainId: BigInt(shared_models_1.NETWORK_CONFIG[NETWORK].chain.id),
        });
    });
    beforeEach(() => {
        codeAt = {};
        erc1271 = {};
        walletNotes = [
            erc20Note(mocks_test_1.MOCK_TOKEN_ADDRESS, 0),
            nftNote(mocks_test_1.MOCK_TOKEN_ADDRESS, 1),
        ];
        walletRailgunAddress = RAILGUN_ADDRESS;
        // The shield is still waiting for its Private POI (see tx-unshield-to-origin-status.test.ts).
        sinon_1.default.stub(UnshieldToOriginStatusModule, 'assertUnshieldToOriginAvailable').resolves();
        stubWalletEphemerals([]);
        sinon_1.default.stub(Wallets, 'fullWalletForID').callsFake(() => ({
            getCurrentEphemeralAddress: async () => (0, ethers_1.getAddress)(walletEphemerals.current ??
                walletEphemerals.ephemerals[walletEphemerals.ephemerals.length - 1] ??
                `0x${'0'.repeat(39)}1`),
            isCanonicalEphemeralProvider: () => walletEphemerals.canonical,
            getEphemeralKeyIndex: async () => walletEphemerals.knownIndex ?? walletEphemerals.ephemerals.length - 1,
            getEphemeralWallet: async (_encryptionKey, _chainId, index) => ({
                address: (0, ethers_1.getAddress)(walletEphemerals.ephemerals[index] ?? unusedEphemeral(index)),
            }),
        }));
        sinon_1.default.stub(Wallets, 'walletForID').returns({
            getTokenBalancesForUnshieldToOrigin: async () => walletBalances(),
            getAddress: () => walletRailgunAddress,
        });
    });
    afterEach(() => {
        sinon_1.default.restore();
    });
    it('Should refuse before resolving anything once the shield is not pending or blocked', async () => {
        stubShieldTransaction([transferLog(SHIELDER, proxyContract)], SHIELDER, proxyContract);
        UnshieldToOriginStatusModule.assertUnshieldToOriginAvailable.rejects(new UnshieldToOriginStatusModule.UnshieldToOriginUnavailableError('not pending', UnshieldToOriginStatusModule.UnshieldToOriginStatus.Valid));
        await expect(runResolution({ ownershipProofs: [await ownershipProof(shielder)] })).to.eventually.be.rejectedWith(UnshieldToOriginStatusModule.UnshieldToOriginUnavailableError);
    });
    it('Should return a shield made straight to the proxy to the shielder, once it proves ownership', async () => {
        stubShieldTransaction([transferLog(SHIELDER, proxyContract)], SHIELDER, proxyContract);
        await expectOwner(shielder);
    });
    it('Should walk back from a pass-through to the account that funded it', async () => {
        stubShieldTransaction([
            transferLog(SHIELDER, PASS_THROUGH),
            transferLog(PASS_THROUGH, proxyContract),
        ], SUBMITTER, PASS_THROUGH);
        await expectOwner(shielder);
    });
    it('Should stop at an account that swapped a balance it already held', async () => {
        const swapInput = '0x9999999999999999999999999999999999999999';
        stubShieldTransaction([
            transferLog(PASS_THROUGH, UNKNOWN_INTERMEDIARY, swapInput),
            transferLog(UNKNOWN_INTERMEDIARY, PASS_THROUGH),
            transferLog(PASS_THROUGH, proxyContract),
        ], SUBMITTER, PASS_THROUGH);
        await expectOwner(passThrough);
    });
    it('Should return a smart wallet that shielded its own balance only when it approves the proof under ERC-1271', async () => {
        // A gas sponsor calls the wallet directly, and the wallet shields a balance it held.
        const smartWallet = '0x7777777777777777777777777777777777777777';
        stubShieldTransaction([transferLog(smartWallet, proxyContract)], SUBMITTER, smartWallet, [smartWallet]);
        const proof = { address: smartWallet, signature: '0x1234' };
        const err = await runResolution().catch((e) => e);
        expect(err).to.be.instanceOf(tx_unshield_1.UnshieldToOriginOwnershipError);
        expect(err.addresses).to.deep.equal([
            smartWallet,
        ]);
        await expect(runResolution({ ownershipProofs: [proof] })).to.eventually.be.rejectedWith(/does not verify/);
        erc1271[smartWallet] = 'own message';
        expect(recipientsOf(await runResolution({ ownershipProofs: [proof] }))).to.deep.equal([
            smartWallet,
            smartWallet,
        ]);
    });
    it('Should reject a smart wallet that approves any signature', async () => {
        // Its answer would prove ownership for anyone, so it proves nothing.
        const smartWallet = '0x7777777777777777777777777777777777777777';
        stubShieldTransaction([transferLog(smartWallet, proxyContract)], SUBMITTER, smartWallet, [smartWallet]);
        erc1271[smartWallet] = 'anything';
        await expect(runResolution({ ownershipProofs: [{ address: smartWallet, signature: '0x1234' }] })).to.eventually.be.rejectedWith(/does not verify/);
    });
    it('Should still resolve when part of the funded token was refunded', async () => {
        stubShieldTransaction([
            transferLog(SHIELDER, PASS_THROUGH),
            transferLog(PASS_THROUGH, proxyContract),
            transferLog(PASS_THROUGH, SHIELDER),
        ], SUBMITTER, PASS_THROUGH);
        await expectOwner(shielder);
    });
    it('Should ignore the submitter entirely', async () => {
        stubShieldTransaction([transferLog(SHIELDER, proxyContract)], SUBMITTER, proxyContract);
        await expectOwner(shielder);
        // The submitter's own proof changes nothing: the funds came from the shielder.
        const err = await runResolution({
            ownershipProofs: [await ownershipProof(submitter)],
        }).catch((e) => e);
        expect(err.addresses).to.deep.equal([
            SHIELDER,
        ]);
    });
    it('Should walk through the legacy relay adapt to the account that funded it', async () => {
        stubShieldTransaction([
            transferLog(SHIELDER, relayAdaptContract),
            transferLog(relayAdaptContract, proxyContract),
        ], SUBMITTER, relayAdaptContract, [relayAdaptContract]);
        await expectOwner(shielder);
    });
    it('Should throw when a legacy relay adapt shielded a call output', async () => {
        const swapInput = '0x9999999999999999999999999999999999999999';
        stubShieldTransaction([
            transferLog(relayAdaptContract, UNKNOWN_INTERMEDIARY, swapInput),
            transferLog(UNKNOWN_INTERMEDIARY, relayAdaptContract),
            transferLog(relayAdaptContract, proxyContract),
        ], SUBMITTER, relayAdaptContract);
        await expectUnattributable(/traces back to Relay Adapt .* which is shared/);
    });
    it('Should throw when nothing funded a historical relay adapt', async () => {
        const historicalRelayAdapt = relayAdaptHistory[0];
        stubShieldTransaction([transferLog(historicalRelayAdapt, proxyContract)], SUBMITTER, historicalRelayAdapt, [historicalRelayAdapt]);
        await expectUnattributable(/traces back to Relay Adapt .* which is shared/);
    });
    it('Should resolve a 7702 ephemeral shield to the ephemeral, not the account that funded it', async () => {
        stubEphemeralShieldTransaction([
            transferLog(SHIELDER, EPHEMERAL_ADDRESS),
            transferLog(EPHEMERAL_ADDRESS, proxyContract),
        ]);
        await expectWalletEphemeral();
    });
    it('Should resolve a 7702 ephemeral shield to the ephemeral, not a vault that paid it', async () => {
        // The intermediary stands in for a vault the ephemeral redeemed from.
        stubEphemeralShieldTransaction([
            transferLog(UNKNOWN_INTERMEDIARY, EPHEMERAL_ADDRESS),
            transferLog(EPHEMERAL_ADDRESS, proxyContract),
        ]);
        await expectWalletEphemeral();
    });
    it('Should resolve a 7702 ephemeral that re-shields what it unshielded to the ephemeral', async () => {
        stubEphemeralShieldTransaction([
            transferLog(proxyContract, EPHEMERAL_ADDRESS),
            transferLog(EPHEMERAL_ADDRESS, proxyContract),
        ]);
        await expectWalletEphemeral();
    });
    it('Should attribute a 7702 ETH wrap to the account that sent the value', async () => {
        // A provider gives the sender checksummed.
        const wrappedBase = shared_models_1.NETWORK_CONFIG[NETWORK].baseToken.wrappedAddress;
        walletNotes = [erc20Note(wrappedBase, 0)];
        stubEphemeralShieldTransaction([transferLog(EPHEMERAL_ADDRESS, proxyContract, wrappedBase)], (0, ethers_1.getAddress)(SHIELDER), 1000000000000000000n);
        await expectOwner(shielder);
    });
    it('Should resolve a 7702 ETH wrap that carried no value to the ephemeral', async () => {
        const wrappedBase = shared_models_1.NETWORK_CONFIG[NETWORK].baseToken.wrappedAddress;
        walletNotes = [erc20Note(wrappedBase, 0)];
        stubEphemeralShieldTransaction([
            transferLog(EPHEMERAL_ADDRESS, proxyContract, wrappedBase),
        ]);
        await expectWalletEphemeral();
    });
    it('Should walk past an account that an authorization in the transaction does not belong to', async () => {
        stubShieldTransaction([
            transferLog(SHIELDER, PASS_THROUGH),
            transferLog(PASS_THROUGH, proxyContract),
        ], SUBMITTER, PASS_THROUGH, [], 0n, [ephemeralAuthorization]);
        await expectOwner(shielder);
    });
    it('Should throw, never returning the proxy, when a pass-through re-shields what it unshielded', async () => {
        // An account that received an unshield could be the owner's or someone else's adapt, and the
        // transaction was not sent to a RelayAdapt7702 account.
        stubShieldTransaction([
            transferLog(proxyContract, PASS_THROUGH),
            transferLog(PASS_THROUGH, proxyContract),
        ], SUBMITTER, PASS_THROUGH);
        await expectUnattributable(/unshielded in this transaction/);
    });
    it('Should throw, never returning the proxy, when the legacy relay adapt re-shields what it unshielded', async () => {
        stubShieldTransaction([
            transferLog(proxyContract, relayAdaptContract),
            transferLog(relayAdaptContract, proxyContract),
        ], SUBMITTER, relayAdaptContract, [relayAdaptContract]);
        await expectUnattributable(/unshielded in this transaction/);
    });
    it('Should throw when an outside account added to what a pass-through unshielded', async () => {
        const wrappedBase = shared_models_1.NETWORK_CONFIG[NETWORK].baseToken.wrappedAddress;
        stubShieldTransaction([
            transferLog(proxyContract, PASS_THROUGH),
            transferLog(proxyContract, PASS_THROUGH, wrappedBase),
            transferLog(SHIELDER, PASS_THROUGH),
            transferLog(PASS_THROUGH, proxyContract),
            transferLog(PASS_THROUGH, proxyContract, wrappedBase),
        ], SUBMITTER, PASS_THROUGH);
        await expectUnattributable(/unshielded in this transaction/);
    });
    it('Should stop at an account a token was minted to without payment', async () => {
        stubShieldTransaction([
            transferLog(ethers_1.ZeroAddress, PASS_THROUGH),
            transferLog(PASS_THROUGH, proxyContract),
        ], SUBMITTER, PASS_THROUGH);
        await expectOwner(passThrough);
    });
    it('Should follow a router swap back to the account that paid for it', async () => {
        // The user calls a third-party router, which pulls their token, swaps it, and shields the
        // output.
        const wrappedBase = shared_models_1.NETWORK_CONFIG[NETWORK].baseToken.wrappedAddress;
        walletNotes = [erc20Note(wrappedBase, 0)];
        stubShieldTransaction([
            transferLog(SHIELDER, PASS_THROUGH),
            transferLog(PASS_THROUGH, UNKNOWN_INTERMEDIARY),
            transferLog(UNKNOWN_INTERMEDIARY, PASS_THROUGH, wrappedBase),
            transferLog(PASS_THROUGH, proxyContract, wrappedBase),
        ], SHIELDER, PASS_THROUGH);
        await expectOwner(shielder);
    });
    it('Should refuse the payer of a swap when it did not act in the transaction', async () => {
        // The same swap submitted by someone else: the input token's contract is the only thing
        // naming the payer, and any contract can log any sender, so nothing shows the payer did.
        const wrappedBase = shared_models_1.NETWORK_CONFIG[NETWORK].baseToken.wrappedAddress;
        walletNotes = [erc20Note(wrappedBase, 0)];
        stubShieldTransaction([
            transferLog(SHIELDER, PASS_THROUGH),
            transferLog(PASS_THROUGH, UNKNOWN_INTERMEDIARY),
            transferLog(UNKNOWN_INTERMEDIARY, PASS_THROUGH, wrappedBase),
            transferLog(PASS_THROUGH, proxyContract, wrappedBase),
        ], SUBMITTER, PASS_THROUGH);
        await expectUnattributable(/did not act in this transaction/);
    });
    it('Should refuse an account that only a counterparty\'s own token names as paying for the shield', async () => {
        // The user hands a contract their token, which it shields. A scam token called in the same
        // transaction logs the contract paying the user in it, and an attacker supplying it: by those
        // logs the contract bought the token from the user with the attacker's funds.
        const scamToken = `0x${'5'.repeat(40)}`;
        const attacker = `0x${'6'.repeat(40)}`;
        stubShieldTransaction([
            transferLog(attacker, PASS_THROUGH, scamToken),
            transferLog(SHIELDER, PASS_THROUGH),
            transferLog(PASS_THROUGH, SHIELDER, scamToken),
            transferLog(PASS_THROUGH, proxyContract),
        ], SHIELDER, PASS_THROUGH);
        await expectUnattributable(/did not act in this transaction/);
        const err = await runResolution().catch((e) => e);
        expect(err).not.to.be.instanceOf(tx_unshield_1.UnshieldToOriginOwnershipError);
    });
    it('Should throw when a swap input was unshielded into a pass-through', async () => {
        // Someone else's adapt running unshield, swap, shield.
        const wrappedBase = shared_models_1.NETWORK_CONFIG[NETWORK].baseToken.wrappedAddress;
        walletNotes = [erc20Note(wrappedBase, 0)];
        stubShieldTransaction([
            transferLog(proxyContract, PASS_THROUGH),
            transferLog(PASS_THROUGH, UNKNOWN_INTERMEDIARY),
            transferLog(UNKNOWN_INTERMEDIARY, PASS_THROUGH, wrappedBase),
            transferLog(PASS_THROUGH, proxyContract, wrappedBase),
        ], SUBMITTER, PASS_THROUGH);
        await expectUnattributable(/unshielded in this transaction/);
    });
    it('Should follow a vault deposit back to the account that paid for the minted shares', async () => {
        // The intermediary is the vault; the wrapped base token stands in for its shares.
        const shares = shared_models_1.NETWORK_CONFIG[NETWORK].baseToken.wrappedAddress;
        walletNotes = [erc20Note(shares, 0)];
        stubShieldTransaction([
            transferLog(SHIELDER, PASS_THROUGH),
            transferLog(PASS_THROUGH, UNKNOWN_INTERMEDIARY),
            transferLog(ethers_1.ZeroAddress, PASS_THROUGH, shares),
            transferLog(PASS_THROUGH, proxyContract, shares),
        ], SHIELDER, PASS_THROUGH);
        await expectOwner(shielder);
    });
    it('Should stop at an account that redeemed vault shares it already held', async () => {
        // Redeeming burns the vault's own token, so the vault is the call's counterparty, not a funder.
        const vault = UNKNOWN_INTERMEDIARY;
        stubShieldTransaction([
            transferLog(PASS_THROUGH, ethers_1.ZeroAddress, vault),
            transferLog(vault, PASS_THROUGH),
            transferLog(PASS_THROUGH, proxyContract),
        ], SUBMITTER, PASS_THROUGH);
        await expectOwner(passThrough);
    });
    it('Should resolve a token that reached the shielder by two routes from one account', async () => {
        const routeA = `0x${'1'.repeat(40)}`;
        const routeB = `0x${'2'.repeat(40)}`;
        stubShieldTransaction([
            transferLog(SHIELDER, routeA),
            transferLog(SHIELDER, routeB),
            transferLog(routeA, PASS_THROUGH),
            transferLog(routeB, PASS_THROUGH),
            transferLog(PASS_THROUGH, proxyContract),
        ], SUBMITTER, PASS_THROUGH);
        await expectOwner(shielder);
    });
    it('Should stop at the wallet\'s ephemeral when a pass-through shielded what it paid it', async () => {
        stubEphemeralShieldTransaction([
            transferLog(proxyContract, EPHEMERAL_ADDRESS),
            transferLog(EPHEMERAL_ADDRESS, PASS_THROUGH),
            transferLog(PASS_THROUGH, proxyContract),
        ]);
        await expectWalletEphemeral();
    });
    it('Should throw when two accounts shielded into the proxy', async () => {
        stubShieldTransaction([
            transferLog(SHIELDER, proxyContract),
            transferLog(OTHER_SHIELDER, proxyContract),
        ], SUBMITTER, proxyContract);
        await expectUnattributable(/shielded from 2 addresses/);
    });
    it('Should take the shield txid without its 0x prefix or in upper case, as one hash', async () => {
        // The proof was signed over the normalised hash, so a differently written txid still verifies.
        stubShieldTransaction([transferLog(SHIELDER, proxyContract)], SHIELDER, proxyContract);
        const recipients = recipientsOf(await (0, tx_unshield_1.getERC20AndNFTAmountRecipientsForUnshieldToOrigin)(shared_models_1.TXIDVersion.V2_PoseidonMerkle, NETWORK, WALLET_ID, SHIELD_TXID.slice(2).toUpperCase(), {
            encryptionKey: ENCRYPTION_KEY,
            ownershipProofs: [await ownershipProof(shielder)],
        }));
        expect(recipients).to.not.be.empty;
        recipients.forEach(recipient => expect(recipient).to.equal(SHIELDER));
    });
    it('Should refuse a shield txid that is not a 32-byte hash', async () => {
        stubShieldTransaction([transferLog(SHIELDER, proxyContract)], SHIELDER, proxyContract);
        await expect((0, tx_unshield_1.getERC20AndNFTAmountRecipientsForUnshieldToOrigin)(shared_models_1.TXIDVersion.V2_PoseidonMerkle, NETWORK, WALLET_ID, '0x1234', { encryptionKey: ENCRYPTION_KEY })).to.eventually.be.rejectedWith(/not a 32-byte hex transaction hash/);
    });
    it('Should ignore a transfer into the proxy that another contract logged in its own token', async () => {
        // Any contract called in the transaction can log a transfer naming the proxy; only the
        // shielded token's own transfers say who shielded it.
        const otherContract = `0x${'5'.repeat(40)}`;
        stubShieldTransaction([
            transferLog(OTHER_SHIELDER, proxyContract, otherContract),
            transferLog(SHIELDER, proxyContract),
        ], SHIELDER, proxyContract);
        await expectOwner(shielder);
    });
    it('Should throw when a token reached a pass-through from two accounts, whatever is proven', async () => {
        stubShieldTransaction([
            transferLog(SHIELDER, PASS_THROUGH),
            transferLog(OTHER_SHIELDER, PASS_THROUGH),
            transferLog(PASS_THROUGH, proxyContract),
        ], SUBMITTER, PASS_THROUGH);
        const errors = await Promise.all([
            runResolution().catch((e) => e),
            runResolution({
                ownershipProofs: [
                    await ownershipProof(shielder),
                    await ownershipProof(otherShielder),
                ],
            }).catch((e) => e),
        ]);
        errors.forEach(err => {
            expect(err).to.be.instanceOf(Error);
            expect(err).not.to.be.instanceOf(tx_unshield_1.UnattributableShieldError);
            expect(err).not.to.be.instanceOf(tx_unshield_1.UnshieldToOriginOwnershipError);
            expect(err.message).to.match(/traces back to 2 accounts/);
        });
    });
    it('Should return each token to the account that funded it, once each proves ownership', async () => {
        const wrappedBase = shared_models_1.NETWORK_CONFIG[NETWORK].baseToken.wrappedAddress;
        walletNotes = [
            erc20Note(mocks_test_1.MOCK_TOKEN_ADDRESS, 0),
            erc20Note(wrappedBase, 1),
        ];
        stubShieldTransaction([
            transferLog(SHIELDER, PASS_THROUGH),
            transferLog(OTHER_SHIELDER, PASS_THROUGH, wrappedBase),
            transferLog(PASS_THROUGH, proxyContract),
            transferLog(PASS_THROUGH, proxyContract, wrappedBase),
        ], SUBMITTER, PASS_THROUGH);
        // One refusal names both accounts, and a proof from one leaves only the other.
        const unproven = await runResolution().catch((e) => e);
        expect(unproven.addresses).to.deep.equal([
            SHIELDER,
            OTHER_SHIELDER,
        ]);
        const partly = await runResolution({
            ownershipProofs: [await ownershipProof(shielder)],
        }).catch((e) => e);
        expect(partly.addresses).to.deep.equal([
            OTHER_SHIELDER,
        ]);
        const { erc20AmountRecipients } = await runResolution({
            ownershipProofs: [
                await ownershipProof(shielder),
                await ownershipProof(otherShielder),
            ],
        });
        expect(erc20AmountRecipients).to.deep.equal([
            {
                tokenAddress: mocks_test_1.MOCK_TOKEN_ADDRESS.toLowerCase(),
                amount: 1000n,
                recipientAddress: SHIELDER,
            },
            {
                tokenAddress: wrappedBase.toLowerCase(),
                amount: 1000n,
                recipientAddress: OTHER_SHIELDER,
            },
        ]);
    });
    it('Should throw when no ERC20 reached the proxy', async () => {
        stubShieldTransaction([], SUBMITTER, relayAdaptContract);
        await expectUnattributable(/moved no .* into the Railgun contract/);
    });
    it('Should attribute a note to the shield call that created it, not the first in the transaction', async () => {
        // An ERC-4337 bundle: two accounts shield in one transaction, submitted to the EntryPoint.
        walletNotes = [erc20Note(mocks_test_1.MOCK_TOKEN_ADDRESS, 1)];
        stubShieldTransaction([
            transferLog(SHIELDER, proxyContract),
            shieldEvent(0, 1),
            transferLog(OTHER_SHIELDER, proxyContract),
            shieldEvent(1, 1),
        ], SUBMITTER, UNKNOWN_INTERMEDIARY);
        await expectOwner(otherShielder);
    });
    it('Should throw, naming each funder and amount, when notes of one token came from two accounts', async () => {
        // One unshield returns a token to one account, so this wallet's token cannot be split
        // between the two funders, whatever is proven.
        walletNotes = [
            erc20Note(mocks_test_1.MOCK_TOKEN_ADDRESS, 0, 600n),
            erc20Note(mocks_test_1.MOCK_TOKEN_ADDRESS, 1, 400n),
            erc20Note(mocks_test_1.MOCK_TOKEN_ADDRESS, 2, 250n),
        ];
        stubShieldTransaction([
            transferLog(SHIELDER, proxyContract),
            transferLog(SHIELDER, proxyContract),
            shieldEvent(0, 2),
            transferLog(OTHER_SHIELDER, proxyContract),
            shieldEvent(2, 1),
        ], SUBMITTER, UNKNOWN_INTERMEDIARY);
        const errors = await Promise.all([
            runResolution().catch((e) => e),
            runResolution({
                ownershipProofs: [
                    await ownershipProof(shielder),
                    await ownershipProof(otherShielder),
                ],
            }).catch((e) => e),
        ]);
        errors.forEach(err => {
            expect(err).to.be.instanceOf(Error);
            expect(err).not.to.be.instanceOf(tx_unshield_1.UnattributableShieldError);
            expect(err).not.to.be.instanceOf(tx_unshield_1.UnshieldToOriginOwnershipError);
            expect(err.message).to.contain(`came from 2 accounts (${SHIELDER}: 1000, ${OTHER_SHIELDER}: 250;`);
        });
    });
    it('Should return each token of a bundle to the account that funded it, once each proves ownership', async () => {
        const wrappedBase = shared_models_1.NETWORK_CONFIG[NETWORK].baseToken.wrappedAddress;
        walletNotes = [
            erc20Note(mocks_test_1.MOCK_TOKEN_ADDRESS, 0),
            erc20Note(wrappedBase, 1),
        ];
        stubShieldTransaction([
            transferLog(SHIELDER, proxyContract),
            shieldEvent(0, 1),
            transferLog(OTHER_SHIELDER, proxyContract, wrappedBase),
            shieldEvent(1, 1),
        ], SUBMITTER, UNKNOWN_INTERMEDIARY);
        const unproven = await runResolution().catch((e) => e);
        expect(unproven.addresses).to.deep.equal([
            SHIELDER,
            OTHER_SHIELDER,
        ]);
        const { erc20AmountRecipients } = await runResolution({
            ownershipProofs: [
                await ownershipProof(shielder),
                await ownershipProof(otherShielder),
            ],
        });
        expect(erc20AmountRecipients.map(({ recipientAddress }) => recipientAddress)).to.deep.equal([SHIELDER, OTHER_SHIELDER]);
    });
    it('Should not count an ERC-20 paymaster refund, logged after the shield, as funding it', async () => {
        // A smart account pays gas in the shielded token: the paymaster takes a prefund, then refunds
        // the unused part after the account's calls have run.
        const paymaster = OTHER_SHIELDER;
        stubShieldTransaction([
            transferLog(SHIELDER, paymaster),
            transferLog(SHIELDER, proxyContract),
            shieldEvent(),
            transferLog(paymaster, SHIELDER),
        ], SUBMITTER, UNKNOWN_INTERMEDIARY);
        await expectOwner(shielder);
    });
    it('Should not follow a contract that paid the shielder from its own balance', async () => {
        // An account borrows from a lending market, or claims from a reward distributor, and shields
        // what it was paid.
        const lender = UNKNOWN_INTERMEDIARY;
        stubShieldTransaction([
            transferLog(lender, PASS_THROUGH),
            transferLog(PASS_THROUGH, proxyContract),
        ], SHIELDER, PASS_THROUGH, [lender]);
        await expectOwner(passThrough);
    });
    it('Should follow a contract that passed on what it received in the same transaction', async () => {
        // The user pays a router, which hands the token to a second contract that shields it.
        const router = UNKNOWN_INTERMEDIARY;
        stubShieldTransaction([
            transferLog(SHIELDER, router),
            transferLog(router, PASS_THROUGH),
            transferLog(PASS_THROUGH, proxyContract),
        ], SUBMITTER, router, [router]);
        await expectOwner(shielder);
    });
    it('Should follow an account delegated under EIP-7702 like any externally owned account', async () => {
        codeAt[OTHER_SHIELDER] = `0xef0100${relayAdapt7702Contract.slice(2).toLowerCase()}`;
        stubShieldTransaction([
            transferLog(OTHER_SHIELDER, PASS_THROUGH),
            transferLog(PASS_THROUGH, proxyContract),
        ], SUBMITTER, PASS_THROUGH);
        await expectOwner(otherShielder);
    });
    it('Should follow a smart account that ran a UserOperation, returning it only with its ERC-1271 approval', async () => {
        // In one bundle, a customer's smart account pays a service's smart account, which shields.
        const entryPoint = UNKNOWN_INTERMEDIARY;
        const customerAccount = OTHER_SHIELDER;
        stubShieldTransaction([
            transferLog(customerAccount, PASS_THROUGH),
            userOperationEvent(entryPoint, customerAccount),
            transferLog(PASS_THROUGH, proxyContract),
            shieldEvent(),
            userOperationEvent(entryPoint, PASS_THROUGH),
        ], SUBMITTER, entryPoint, [customerAccount, PASS_THROUGH]);
        const proof = { address: customerAccount, signature: '0x1234' };
        const err = await runResolution().catch((e) => e);
        expect(err.addresses).to.deep.equal([
            customerAccount,
        ]);
        erc1271[customerAccount] = 'own message';
        expect(recipientsOf(await runResolution({ ownershipProofs: [proof] }))).to.deep.equal([customerAccount, customerAccount]);
    });
    it('Should not take a payment logged in another UserOperation as paying for the shield', async () => {
        // As above, with a stranger's operation first in the bundle whose contract logs, in its own
        // token, the service paying the customer and an attacker supplying the service. Those logs
        // are not the customer's operation's, so the customer still funded the shield.
        const entryPoint = UNKNOWN_INTERMEDIARY;
        const customerAccount = OTHER_SHIELDER;
        const stranger = `0x${'5'.repeat(40)}`;
        const scamToken = `0x${'6'.repeat(40)}`;
        const attacker = `0x${'7'.repeat(40)}`;
        stubShieldTransaction([
            transferLog(PASS_THROUGH, customerAccount, scamToken),
            transferLog(attacker, PASS_THROUGH, scamToken),
            userOperationEvent(entryPoint, stranger),
            transferLog(customerAccount, PASS_THROUGH),
            userOperationEvent(entryPoint, customerAccount),
            transferLog(PASS_THROUGH, proxyContract),
            shieldEvent(),
            userOperationEvent(entryPoint, PASS_THROUGH),
        ], SUBMITTER, entryPoint, [stranger, customerAccount, PASS_THROUGH]);
        const err = await runResolution().catch((e) => e);
        expect(err.addresses).to.deep.equal([
            customerAccount,
        ]);
    });
    it('Should ignore a UserOperationEvent from a contract the transaction did not call', async () => {
        // Without the event neither smart account is known to have acted, so this refuses rather
        // than follow the customer's account.
        const entryPoint = UNKNOWN_INTERMEDIARY;
        const customerAccount = OTHER_SHIELDER;
        stubShieldTransaction([
            transferLog(customerAccount, PASS_THROUGH),
            userOperationEvent(SUBMITTER, customerAccount),
            transferLog(PASS_THROUGH, proxyContract),
            shieldEvent(),
        ], SUBMITTER, entryPoint, [customerAccount, PASS_THROUGH]);
        await expectUnattributable(/did not act in this transaction/);
    });
    it('Should throw when the trace ends at a contract that did not act in the transaction', async () => {
        // A smart account pays a router through a gas sponsor's contract: neither is the transaction's
        // target, and the smart account's payment looks like any contract paying out.
        const smartAccount = OTHER_SHIELDER;
        const sponsorContract = UNKNOWN_INTERMEDIARY;
        stubShieldTransaction([
            transferLog(smartAccount, PASS_THROUGH),
            transferLog(PASS_THROUGH, proxyContract),
        ], SUBMITTER, sponsorContract, [smartAccount, PASS_THROUGH, sponsorContract]);
        await expectUnattributable(/did not act in this transaction/);
    });
    it('Should not take a pooled contract paying out another operation\'s deposit for a pass-through', async () => {
        // One bundle: account A repays a lending market, and account B borrows from it and shields.
        const entryPoint = `0x${'4'.repeat(40)}`;
        const accountA = OTHER_SHIELDER;
        const accountB = PASS_THROUGH;
        const lender = UNKNOWN_INTERMEDIARY;
        stubShieldTransaction([
            transferLog(accountA, lender),
            userOperationEvent(entryPoint, accountA),
            transferLog(lender, accountB),
            transferLog(accountB, proxyContract),
            shieldEvent(),
            userOperationEvent(entryPoint, accountB),
        ], SUBMITTER, entryPoint, [accountA, accountB, lender]);
        const err = await runResolution().catch((e) => e);
        expect(err.addresses).to.deep.equal([
            accountB,
        ]);
    });
    it('Should keep an account\'s own token that came back to it through a contract', async () => {
        // The account repays a lending market and borrows the same token back, then shields it.
        const lender = UNKNOWN_INTERMEDIARY;
        stubShieldTransaction([
            transferLog(PASS_THROUGH, lender),
            transferLog(lender, PASS_THROUGH),
            transferLog(PASS_THROUGH, proxyContract),
        ], SUBMITTER, PASS_THROUGH, [lender]);
        await expectOwner(passThrough);
    });
    it('Should attribute a wrap by the called router to the account that sent the value', async () => {
        const wrappedBase = shared_models_1.NETWORK_CONFIG[NETWORK].baseToken.wrappedAddress;
        walletNotes = [erc20Note(wrappedBase, 0)];
        stubShieldTransaction([transferLog(PASS_THROUGH, proxyContract, wrappedBase)], SHIELDER, PASS_THROUGH, [PASS_THROUGH], 1000000000000000000n);
        await expectOwner(shielder);
    });
    it('Should refuse the transaction\'s target shielding a balance it held unless it approves the proof under ERC-1271', async () => {
        // A router or another service's contract, called directly, cannot prove it is the user's.
        const router = UNKNOWN_INTERMEDIARY;
        stubShieldTransaction([transferLog(router, proxyContract)], SHIELDER, router, [router]);
        const err = await runResolution().catch((e) => e);
        expect(err.addresses).to.deep.equal([
            router,
        ]);
        await expect(runResolution({ ownershipProofs: [{ address: router, signature: '0x1234' }] })).to.eventually.be.rejectedWith(/does not verify/);
        // The sender's proof changes nothing: the funds came from the contract.
        const withSender = await runResolution({
            ownershipProofs: [await ownershipProof(shielder)],
        }).catch((e) => e);
        expect(withSender.addresses).to.deep.equal([
            router,
        ]);
    });
    it('Should read a Shield event from before March 2023', async () => {
        stubShieldTransaction([transferLog(SHIELDER, proxyContract), shieldEvent(0, 2, true)], SHIELDER, proxyContract);
        await expectOwner(shielder);
    });
    it('Should throw when no Shield event created the note', async () => {
        stubShieldTransaction([transferLog(SHIELDER, proxyContract), shieldEvent(5, 1)], SHIELDER, proxyContract);
        await expect(runResolution()).to.eventually.be.rejectedWith(/no Shield event that created the note/);
    });
    it('Should attribute a relay adapt ETH wrap to the account that sent the value', async () => {
        const wrappedBase = shared_models_1.NETWORK_CONFIG[NETWORK].baseToken.wrappedAddress;
        walletNotes = [erc20Note(wrappedBase, 0)];
        stubShieldTransaction([transferLog(relayAdaptContract, proxyContract, wrappedBase)], SHIELDER, relayAdaptContract, [relayAdaptContract], 1000000000000000000n);
        await expectOwner(shielder);
    });
    it('Should throw for a relay adapt ERC20 shield even when value was sent', async () => {
        stubShieldTransaction([transferLog(relayAdaptContract, proxyContract)], SHIELDER, relayAdaptContract, [relayAdaptContract], 1000000000000000000n);
        await expectUnattributable(/traces back to Relay Adapt .* which is shared/);
    });
    it('Should throw for a relay adapt wrap when the transaction also unshielded', async () => {
        // Unshield a token, swap it for ETH, wrap and shield: the wrapped balance holds funds that were
        // already private, so the value sent with the call does not name the funder.
        const wrappedBase = shared_models_1.NETWORK_CONFIG[NETWORK].baseToken.wrappedAddress;
        walletNotes = [erc20Note(wrappedBase, 0)];
        stubShieldTransaction([
            transferLog(proxyContract, relayAdaptContract),
            transferLog(relayAdaptContract, UNKNOWN_INTERMEDIARY),
            transferLog(relayAdaptContract, proxyContract, wrappedBase),
        ], SHIELDER, relayAdaptContract, [relayAdaptContract], 1000000000000000000n);
        await expectUnattributable(/traces back to Relay Adapt .* which is shared/);
    });
    it('Should throw for a relay adapt wrap that carried no value', async () => {
        const wrappedBase = shared_models_1.NETWORK_CONFIG[NETWORK].baseToken.wrappedAddress;
        walletNotes = [erc20Note(wrappedBase, 0)];
        stubShieldTransaction([transferLog(relayAdaptContract, proxyContract, wrappedBase)], SHIELDER, relayAdaptContract, [relayAdaptContract], 0n);
        await expectUnattributable(/traces back to Relay Adapt .* which is shared/);
    });
    describe('third-party contracts behind RelayAdapt7702 accounts', () => {
        // Mainnet shields made through a third-party contract for accounts delegated to
        // RelayAdapt7702: the account hands the contract a token, or ETH, and the contract calls
        // shield() itself (Ethereum 0xf40644d0, 0xeaea86cb; Polygon 0xa1d88438).
        const integrator = UNKNOWN_INTERMEDIARY;
        const accountSigner = signingAccount(new ethers_1.Wallet(`0x${'55'.repeat(32)}`));
        const account = accountSigner.address;
        const sponsor = SUBMITTER;
        const delegatedTo7702 = `0xef0100${relayAdapt7702Contract.slice(2).toLowerCase()}`;
        beforeEach(() => {
            codeAt[account] = delegatedTo7702;
        });
        it('Should return the account that handed the contract a token, once it proves ownership', async () => {
            stubShieldTransaction([
                transferLog(account, integrator),
                transferLog(integrator, proxyContract),
            ], account, account, [integrator]);
            await expectOwner(accountSigner);
        });
        it('Should return the account a sponsored transaction was sent to, never the sponsor', async () => {
            stubShieldTransaction([
                transferLog(account, integrator),
                transferLog(integrator, proxyContract),
            ], sponsor, account, [integrator]);
            await expectOwner(accountSigner);
            const withSponsor = await runResolution({
                ownershipProofs: [await ownershipProof(submitter)],
            }).catch((e) => e);
            expect(withSponsor.addresses).to.deep.equal([account]);
        });
        it('Should refuse a wrapped token the contract shielded when nothing shows who paid for it', async () => {
            // No wrap is logged and the transaction carries no batch that sent the contract ETH.
            const wrappedBase = shared_models_1.NETWORK_CONFIG[NETWORK].baseToken.wrappedAddress;
            walletNotes = [erc20Note(wrappedBase, 0)];
            stubShieldTransaction([transferLog(integrator, proxyContract, wrappedBase)], account, account, [integrator]);
            await expectUnattributable(/did not act in this transaction/);
        });
        it('Should refuse the same when a gas sponsor sent the transaction', async () => {
            const wrappedBase = shared_models_1.NETWORK_CONFIG[NETWORK].baseToken.wrappedAddress;
            walletNotes = [erc20Note(wrappedBase, 0)];
            stubShieldTransaction([transferLog(integrator, proxyContract, wrappedBase)], sponsor, account, [integrator]);
            await expectUnattributable(/did not act in this transaction/);
        });
        describe('ETH the account sent the contract in its own calls', () => {
            // The account's batch sends the contract ETH, which it wraps and shields (Ethereum
            // 0xeaea86cb, 0x699cb2d4, and 0xb83109f6 sent by a gas sponsor). The ETH leaves no log, but
            // the account's signed calldata carries each call's value.
            const wrappedBase = shared_models_1.NETWORK_CONFIG[NETWORK].baseToken.wrappedAddress;
            const ONE_ETH = 10n ** 18n;
            const wrappedAndShielded = (wrap = wrapLog(integrator, ONE_ETH)) => [
                wrap,
                transferLog(integrator, proxyContract, wrappedBase),
            ];
            const sentToIntegrator = multicallData([{ to: integrator, value: ONE_ETH }]);
            beforeEach(() => {
                walletNotes = [erc20Note(wrappedBase, 0)];
            });
            it('Should return the account whose multicall sent the ETH, once it proves ownership', async () => {
                stubShieldTransaction(wrappedAndShielded(), account, account, [integrator], 0n, [], sentToIntegrator);
                await expectOwner(accountSigner);
            });
            it('Should return the account whose execute a gas sponsor sent, never the sponsor', async () => {
                stubShieldTransaction(wrappedAndShielded(), sponsor, account, [integrator], 0n, [], executeData([{ to: integrator, value: ONE_ETH }]));
                await expectOwner(accountSigner);
                const withSponsor = await runResolution({
                    ownershipProofs: [await ownershipProof(submitter)],
                }).catch((e) => e);
                expect(withSponsor.addresses).to.deep.equal([account]);
            });
            it('Should read a wrap logged as a mint from the zero address', async () => {
                stubShieldTransaction(wrappedAndShielded(wrapMintLog(integrator, ONE_ETH)), account, account, [integrator], 0n, [], sentToIntegrator);
                await expectOwner(accountSigner);
            });
            it('Should add up the ETH several calls sent the contract', async () => {
                stubShieldTransaction(wrappedAndShielded(), account, account, [integrator], 0n, [], multicallData([
                    { to: integrator, value: ONE_ETH / 4n },
                    { to: PASS_THROUGH, value: ONE_ETH },
                    { to: integrator, value: (ONE_ETH * 3n) / 4n },
                ]));
                await expectOwner(accountSigner);
            });
            it('Should return ETH the account sent with its own transaction to the account', async () => {
                stubShieldTransaction(wrappedAndShielded(), account, account, [integrator], ONE_ETH, [], sentToIntegrator);
                await expectOwner(accountSigner);
            });
            it("Should return ETH the wallet's own ephemeral sent the contract to the ephemeral", async () => {
                stubShieldTransaction(wrappedAndShielded(), SUBMITTER, EPHEMERAL_ADDRESS, [integrator], 0n, [ephemeralAuthorization], sentToIntegrator);
                await expectWalletEphemeral();
            });
            it('Should refuse when the calls sent the contract less than it wrapped', async () => {
                stubShieldTransaction(wrappedAndShielded(), account, account, [integrator], 0n, [], multicallData([{ to: integrator, value: ONE_ETH - 1n }]));
                await expectUnattributable(/did not act in this transaction/);
            });
            it('Should refuse ETH the calls sent a different contract', async () => {
                stubShieldTransaction(wrappedAndShielded(), account, account, [integrator], 0n, [], multicallData([{ to: PASS_THROUGH, value: ONE_ETH }]));
                await expectUnattributable(/did not act in this transaction/);
            });
            it('Should refuse ETH from a call that failed', async () => {
                stubShieldTransaction([callErrorLog(account, 0), ...wrappedAndShielded()], account, account, [integrator], 0n, [], multicallData([{ to: integrator, value: ONE_ETH }], false));
                await expectUnattributable(/did not act in this transaction/);
            });
            it('Should refuse when the sender attached ETH to a transaction sent to the account', async () => {
                // The account's calls could be passing on the sender's ETH.
                stubShieldTransaction(wrappedAndShielded(), sponsor, account, [integrator], ONE_ETH, [], sentToIntegrator);
                await expectUnattributable(/did not act in this transaction/);
            });
            it("Should refuse calldata that is not the account's batch", async () => {
                stubShieldTransaction(wrappedAndShielded(), account, account, [integrator], 0n, [], '0x12345678');
                await expectUnattributable(/did not act in this transaction/);
            });
            it('Should refuse when the account does not run an official RelayAdapt7702', async () => {
                codeAt[account] = `0xef0100${'12'.repeat(20)}`;
                stubShieldTransaction(wrappedAndShielded(), account, account, [integrator], 0n, [], sentToIntegrator);
                await expectUnattributable(/did not act in this transaction/);
            });
            it('Should not count a wrap logged after the shield', async () => {
                stubShieldTransaction([
                    transferLog(integrator, proxyContract, wrappedBase),
                    shieldEvent(),
                    wrapLog(integrator, ONE_ETH),
                ], account, account, [integrator], 0n, [], sentToIntegrator);
                await expectUnattributable(/did not act in this transaction/);
            });
            it('Should not count a wrap towards another token the contract shielded', async () => {
                walletNotes = [erc20Note(mocks_test_1.MOCK_TOKEN_ADDRESS, 0)];
                stubShieldTransaction([wrapLog(integrator, ONE_ETH), transferLog(integrator, proxyContract)], account, account, [integrator], 0n, [], sentToIntegrator);
                await expectUnattributable(/did not act in this transaction/);
            });
            it('Should refuse when a contract also paid the contract the wrapped token', async () => {
                const pool = `0x${'9'.repeat(40)}`;
                stubShieldTransaction([
                    wrapLog(integrator, ONE_ETH),
                    transferLog(pool, integrator, wrappedBase),
                    transferLog(integrator, proxyContract, wrappedBase),
                ], account, account, [integrator, pool], 0n, [], sentToIntegrator);
                await expectUnattributable(/did not act in this transaction/);
            });
            it('Should refuse finally when another account also funded the wrapped token', async () => {
                stubShieldTransaction([
                    wrapLog(integrator, ONE_ETH),
                    transferLog(SHIELDER, integrator, wrappedBase),
                    transferLog(integrator, proxyContract, wrappedBase),
                ], account, account, [integrator], 0n, [], sentToIntegrator);
                const errors = await Promise.all([
                    runResolution().catch((e) => e),
                    runResolution({
                        ownershipProofs: [
                            await ownershipProof(accountSigner),
                            await ownershipProof(shielder),
                        ],
                    }).catch((e) => e),
                ]);
                errors.forEach(err => {
                    expect(err).to.be.instanceOf(Error);
                    expect(err).not.to.be.instanceOf(tx_unshield_1.UnattributableShieldError);
                    expect(err).not.to.be.instanceOf(tx_unshield_1.UnshieldToOriginOwnershipError);
                    expect(err.message).to.match(/traces back to 2 accounts/);
                });
            });
        });
        it('Should return funds that came out of Railgun to the RelayAdapt7702 account that ran the transaction, once it proves ownership', async () => {
            // A private swap: the account's execute unshields to the contract, which swaps and shields.
            stubShieldTransaction([
                transferLog(proxyContract, integrator),
                transferLog(integrator, proxyContract),
            ], sponsor, account, [integrator]);
            await expectOwner(accountSigner);
        });
        it('Should return funds the account unshielded and topped up from its own balance to the account', async () => {
            stubShieldTransaction([
                transferLog(proxyContract, integrator),
                transferLog(account, integrator),
                transferLog(integrator, proxyContract),
            ], sponsor, account, [integrator]);
            await expectOwner(accountSigner);
        });
        it('Should refuse funds that came out of Railgun mixed with another account\'s, whatever is proven', async () => {
            // The other account's share would otherwise be paid to the RelayAdapt7702 account.
            stubShieldTransaction([
                transferLog(proxyContract, integrator),
                transferLog(SHIELDER, integrator),
                transferLog(integrator, proxyContract),
            ], sponsor, account, [integrator]);
            const errors = await Promise.all([
                runResolution().catch((e) => e),
                runResolution({
                    ownershipProofs: [
                        await ownershipProof(accountSigner),
                        await ownershipProof(shielder),
                    ],
                }).catch((e) => e),
            ]);
            errors.forEach(err => {
                expect(err).to.be.instanceOf(Error);
                expect(err).not.to.be.instanceOf(tx_unshield_1.UnattributableShieldError);
                expect(err).not.to.be.instanceOf(tx_unshield_1.UnshieldToOriginOwnershipError);
                expect(err.message).to.match(/traces back to 2 accounts/);
            });
        });
        it('Should return funds that came out of Railgun to the wallet\'s own ephemeral that ran the transaction', async () => {
            stubShieldTransaction([
                transferLog(proxyContract, integrator),
                transferLog(integrator, proxyContract),
            ], sponsor, EPHEMERAL_ADDRESS, [integrator], 0n, [ephemeralAuthorization]);
            await expectWalletEphemeral();
        });
        it('Should refuse funds that came out of Railgun when the account does not run an official RelayAdapt7702', async () => {
            codeAt[account] = `0xef0100${'12'.repeat(20)}`;
            stubShieldTransaction([
                transferLog(proxyContract, integrator),
                transferLog(integrator, proxyContract),
            ], sponsor, account, [integrator]);
            await expectUnattributable(/unshielded in this transaction/);
        });
    });
    describe('legacy relay adapt cross-contract calls', () => {
        // Vault shares are unshielded to the shared adapt, redeemed, and what the vault paid out is
        // shielded (Ethereum 0x085287ff). No public origin exists, and the adapt is anyone's.
        const vault = PASS_THROUGH;
        const vaultRedemptionLogs = () => [
            transferLog(proxyContract, relayAdaptContract, vault),
            transferLog(relayAdaptContract, ethers_1.ZeroAddress, vault),
            transferLog(vault, relayAdaptContract),
            transferLog(relayAdaptContract, proxyContract),
        ];
        it('Should refuse a broadcaster-sent one, whatever is proven', async () => {
            stubShieldTransaction(vaultRedemptionLogs(), SUBMITTER, relayAdaptContract, [relayAdaptContract, vault]);
            await expectUnattributable(/from the Railgun contract, so it was unshielded/);
        });
        it('Should refuse a self-signed one too: no address stands in for the route', async () => {
            stubShieldTransaction(vaultRedemptionLogs(), SHIELDER, relayAdaptContract, [relayAdaptContract, vault]);
            await expectUnattributable(/from the Railgun contract, so it was unshielded/);
        });
    });
    describe('ownership proofs', () => {
        it('Should never return a RelayAdapt7702 implementation, even one that approves the proof', async () => {
            // The transaction was sent to the implementation itself, which shielded a balance it held.
            stubShieldTransaction([transferLog(relayAdapt7702Contract, proxyContract)], SUBMITTER, relayAdapt7702Contract, [relayAdapt7702Contract]);
            erc1271[relayAdapt7702Contract.toLowerCase()] = 'anything';
            await expect(runResolution({
                ownershipProofs: [
                    { address: relayAdapt7702Contract, signature: '0x1234' },
                ],
            })).to.eventually.be.rejectedWith(/holds no one's funds/);
        });
        it('Should reject a proof signed by another key', async () => {
            stubShieldTransaction([transferLog(SHIELDER, proxyContract)], SHIELDER, proxyContract);
            const forged = {
                address: SHIELDER,
                signature: (await ownershipProof(otherShielder)).signature,
            };
            await expect(runResolution({ ownershipProofs: [forged] })).to.eventually.be.rejectedWith(/does not verify/);
        });
        it('Should reject a proof made for another shield', async () => {
            stubShieldTransaction([transferLog(SHIELDER, proxyContract)], SHIELDER, proxyContract);
            const otherShield = await ownershipProof(shielder, `0x${'2'.repeat(64)}`);
            await expect(runResolution({ ownershipProofs: [otherShield] })).to.eventually.be.rejectedWith(/does not verify/);
        });
        it('Should reject a proof made for another wallet', async () => {
            stubShieldTransaction([transferLog(SHIELDER, proxyContract)], SHIELDER, proxyContract);
            walletRailgunAddress = '0zk1qanotherrailgunwallet';
            const otherWallet = await ownershipProof(shielder);
            walletRailgunAddress = RAILGUN_ADDRESS;
            await expect(runResolution({ ownershipProofs: [otherWallet] })).to.eventually.be.rejectedWith(/does not verify/);
        });
        it('Should reject a proof made for another chain', async () => {
            // Arbitrum's Railgun contract has Ethereum's address, so only the chain id tells them apart.
            stubShieldTransaction([transferLog(SHIELDER, proxyContract)], SHIELDER, proxyContract);
            const otherChain = await ownershipProof(shielder, SHIELD_TXID, shared_models_1.NetworkName.Arbitrum);
            await expect(runResolution({ ownershipProofs: [otherChain] })).to.eventually.be.rejectedWith(/does not verify/);
        });
        it('Should reject a proof made for another recipient', async () => {
            stubShieldTransaction([transferLog(SHIELDER, proxyContract)], SHIELDER, proxyContract);
            const { domain, types, message } = (0, tx_unshield_1.getUnshieldToOriginOwnershipTypedData)(NETWORK, WALLET_ID, SHIELD_TXID, OTHER_SHIELDER);
            const otherRecipient = {
                address: SHIELDER,
                signature: await shielder.key.signTypedData(domain, types, message),
            };
            await expect(runResolution({ ownershipProofs: [otherRecipient] })).to.eventually.be.rejectedWith(/does not verify/);
        });
        it('Should ignore a proof for an account the funds did not come from', async () => {
            stubShieldTransaction([transferLog(SHIELDER, proxyContract)], SHIELDER, proxyContract);
            const err = await runResolution({
                ownershipProofs: [await ownershipProof(otherShielder)],
            }).catch((e) => e);
            expect(err.addresses).to.deep.equal([
                SHIELDER,
            ]);
        });
        it('Should throw when a proof has no address or no hex signature', async () => {
            stubShieldTransaction([transferLog(SHIELDER, proxyContract)], SHIELDER, proxyContract);
            await expect(runResolution({
                ownershipProofs: [{ address: 'not-an-address', signature: '0x12' }],
            })).to.eventually.be.rejectedWith(/needs an address and a hex signature/);
            await expect(runResolution({
                ownershipProofs: [{ address: SHIELDER, signature: 'not-hex' }],
            })).to.eventually.be.rejectedWith(/needs an address and a hex signature/);
        });
        it('Should not cover an unexpected error', async () => {
            // A provider response the resolver cannot read fails, whatever is proven.
            stubShieldTransaction([transferLog(PASS_THROUGH, proxyContract)], SHIELDER, PASS_THROUGH, [PASS_THROUGH], 0n, {});
            await expect(runResolution({ ownershipProofs: [await ownershipProof(shielder)] })).to.eventually.be.rejectedWith(TypeError);
        });
    });
    describe('the wallet\'s own ephemerals', () => {
        const olderEphemeral = `0x${'6'.repeat(40)}`;
        const newerEphemeral = `0x${'8'.repeat(40)}`;
        beforeEach(() => {
            codeAt[EPHEMERAL_ADDRESS] = RELAY_ADAPT_7702_DELEGATION;
            stubEphemeralShieldTransaction([
                transferLog(EPHEMERAL_ADDRESS, proxyContract),
            ]);
        });
        const expectManualReview = async (reason) => {
            const errors = await Promise.all([
                runResolution().catch((e) => e),
                runResolution({
                    ownershipProofs: [await ownershipProof(ephemeral)],
                }).catch((e) => e),
            ]);
            errors.forEach(err => {
                expect(err).to.be.instanceOf(tx_unshield_1.UnattributableShieldError);
                expect(err.message).to.match(reason);
                expect(err.message).to.match(/needs manual review/);
            });
        };
        it('Should find an ephemeral the wallet derived before its current one', async () => {
            stubWalletEphemerals([olderEphemeral, EPHEMERAL_ADDRESS, newerEphemeral]);
            expect(recipientsOf(await runResolution())).to.deep.equal([
                EPHEMERAL_ADDRESS,
                EPHEMERAL_ADDRESS,
            ]);
        });
        it('Should find an ephemeral derived past the index this device has used', async () => {
            // The wallet was restored from its mnemonic here; another device shielded from index 3.
            stubWalletEphemerals([olderEphemeral, olderEphemeral, olderEphemeral, EPHEMERAL_ADDRESS], { knownIndex: 0, current: olderEphemeral });
            expect(recipientsOf(await runResolution())).to.deep.equal([
                EPHEMERAL_ADDRESS,
                EPHEMERAL_ADDRESS,
            ]);
        });
        it('Should not derive past the look-ahead, taking the ephemeral only with its proof', async () => {
            stubWalletEphemerals([...Array.from({ length: 11 }, () => olderEphemeral), EPHEMERAL_ADDRESS], { knownIndex: 0, current: olderEphemeral });
            const err = await runResolution().catch((e) => e);
            expect(err).to.be.instanceOf(tx_unshield_1.UnshieldToOriginOwnershipError);
            expect(err.addresses).to.deep.equal([
                EPHEMERAL_ADDRESS,
            ]);
        });
        it('Should accept a pinned ephemeral that is one the wallet derived', async () => {
            stubWalletEphemerals([olderEphemeral, EPHEMERAL_ADDRESS], {
                current: EPHEMERAL_ADDRESS,
            });
            expect(recipientsOf(await runResolution())).to.deep.equal([
                EPHEMERAL_ADDRESS,
                EPHEMERAL_ADDRESS,
            ]);
        });
        it('Should refuse a custom signer\'s ephemeral, whatever is proven', async () => {
            stubWalletEphemerals([EPHEMERAL_ADDRESS], { canonical: false });
            await expectManualReview(/pinned or custom-signer/);
        });
        it('Should refuse a pinned ephemeral the wallet did not derive, whatever is proven', async () => {
            stubWalletEphemerals([olderEphemeral, newerEphemeral], {
                current: EPHEMERAL_ADDRESS,
            });
            await expectManualReview(/pinned or custom-signer/);
        });
        it('Should refuse an ephemeral whose delegation was revoked, whatever is proven', async () => {
            stubWalletEphemerals([EPHEMERAL_ADDRESS]);
            codeAt[EPHEMERAL_ADDRESS] = '0x';
            await expectManualReview(/not delegated to an official RelayAdapt7702/);
        });
        it('Should accept an ephemeral still delegated to an earlier official RelayAdapt7702', async () => {
            const earlier = shared_models_1.NETWORK_CONFIG[NETWORK].relayAdapt7702History.find(implementation => implementation.toLowerCase() !== relayAdapt7702Contract.toLowerCase());
            stubWalletEphemerals([EPHEMERAL_ADDRESS]);
            codeAt[EPHEMERAL_ADDRESS] = `0xef0100${earlier.slice(2).toLowerCase()}`;
            expect(recipientsOf(await runResolution())).to.deep.equal([
                EPHEMERAL_ADDRESS,
                EPHEMERAL_ADDRESS,
            ]);
        });
        it('Should refuse an ephemeral delegated to another implementation, whatever is proven', async () => {
            stubWalletEphemerals([EPHEMERAL_ADDRESS]);
            codeAt[EPHEMERAL_ADDRESS] = `0xef0100${'12'.repeat(20)}`;
            await expectManualReview(/not delegated to an official RelayAdapt7702/);
        });
        it('Should refuse another RelayAdapt7702 account no longer delegated, whatever is proven', async () => {
            // Not one of the wallet's ephemerals, so it needs a proof, but its delegation is gone.
            stubWalletEphemerals([olderEphemeral]);
            codeAt[EPHEMERAL_ADDRESS] = '0x';
            await expectManualReview(/not delegated to an official RelayAdapt7702/);
        });
        it('Should require the wallet\'s key to resolve funds a RelayAdapt7702 account handled', async () => {
            // Without it a custom-signer ephemeral could pass on its own signature.
            stubWalletEphemerals([EPHEMERAL_ADDRESS], { canonical: false });
            await expect(runResolutionWithoutKey({
                ownershipProofs: [await ownershipProof(ephemeral)],
            })).to.eventually.be.rejectedWith(/Pass the wallet's encryptionKey/);
        });
        it('Should take an account that is not one of the wallet\'s ephemerals only with its proof', async () => {
            stubWalletEphemerals([olderEphemeral, newerEphemeral]);
            const err = await runResolution().catch((e) => e);
            expect(err.addresses).to.deep.equal([
                EPHEMERAL_ADDRESS,
            ]);
            expect(recipientsOf(await runResolution({
                ownershipProofs: [await ownershipProof(ephemeral)],
            }))).to.deep.equal([EPHEMERAL_ADDRESS, EPHEMERAL_ADDRESS]);
        });
    });
});
//# sourceMappingURL=tx-unshield-to-origin-recipient.test.js.map