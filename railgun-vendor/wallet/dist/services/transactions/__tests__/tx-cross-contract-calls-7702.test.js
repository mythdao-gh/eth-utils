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
const setup_test_1 = require("../../../tests/setup.test");
const mocks_test_1 = require("../../../tests/mocks.test");
const wallets_1 = require("../../railgun/wallets/wallets");
const Wallets = __importStar(require("../../railgun/wallets/wallets"));
const proof_cache_1 = require("../proof-cache");
const tx_cross_contract_calls_7702_1 = require("../tx-cross-contract-calls-7702");
const ethers_1 = require("ethers");
const helper_test_1 = require("../../../tests/helper.test");
const tx_cross_contract_calls_1 = require("../tx-cross-contract-calls");
let gasEstimateStub;
let railProveStub;
let railDummyProveStub;
let signEIP7702AuthorizationStub;
let signExecutionAuthorizationStub;
let relayAdaptGasEstimateStub;
let addUnshieldDataSpy;
let feesStub;
let loadNetworkStub;
let scanContractHistoryStub;
let railgunWallet;
let broadcasterFeeERC20AmountRecipient;
const TEST_NETWORK_NAME = shared_models_1.NetworkName.Hardhat;
const MOCK_FALLBACK_PROVIDER_JSON_CONFIG_HARDHAT = {
    chainId: 31337,
    providers: [
        {
            provider: process.env.HARDHAT_RPC_URL ?? 'http://127.0.0.1:8545',
            priority: 1,
            weight: 2,
            maxLogsPerBatch: 5,
            stallTimeout: 2500,
        },
    ],
};
const mockEphemeralWallet = {
    address: mocks_test_1.MOCK_ETH_WALLET_ADDRESS,
    privateKey: '0xprivate',
};
chai_1.default.use(chai_as_promised_1.default);
const { expect } = chai_1.default;
const txidVersion = (0, helper_test_1.getTestTXIDVersion)();
const mockERC20TokenData0 = (0, engine_1.getTokenDataERC20)(mocks_test_1.MOCK_TOKEN_AMOUNTS[0].tokenAddress);
const mockERC20TokenData1 = (0, engine_1.getTokenDataERC20)(mocks_test_1.MOCK_TOKEN_AMOUNTS[1].tokenAddress);
const mockNFTTokenData0 = (0, tx_cross_contract_calls_1.createNFTTokenDataFromRailgunNFTAmount)(mocks_test_1.MOCK_NFT_AMOUNTS[0]);
const mockNFTTokenData1 = (0, tx_cross_contract_calls_1.createNFTTokenDataFromRailgunNFTAmount)(mocks_test_1.MOCK_NFT_AMOUNTS[1]);
const mockCrossContractCalls = [
    {
        to: mocks_test_1.MOCK_ETH_WALLET_ADDRESS,
        data: '0x0789',
        value: 0n,
    },
];
const MOCK_TOKEN_AMOUNTS_DIFFERENT = [
    {
        tokenAddress: mocks_test_1.MOCK_TOKEN_ADDRESS,
        amount: 100n,
    },
    {
        tokenAddress: mocks_test_1.MOCK_TOKEN_ADDRESS_2,
        amount: 300n,
    },
];
const overallBatchMinGasPrice = BigInt('0x1000');
const minGasLimit = engine_1.MINIMUM_RELAY_ADAPT_CROSS_CONTRACT_CALLS_GAS_LIMIT_V2;
const gasDetails = {
    evmGasType: shared_models_1.EVMGasType.Type4,
    gasEstimate: 2000n,
    maxFeePerGas: overallBatchMinGasPrice,
    maxPriorityFeePerGas: 0n,
};
const MOCK_TRANSACTION_STRUCT_V2 = {
    txidVersion: engine_1.TXIDVersion.V2_PoseidonMerkle,
    proof: {
        a: { x: 1n, y: 2n },
        b: { x: [3n, 4n], y: [5n, 6n] },
        c: { x: 7n, y: 8n },
    },
    merkleRoot: '0x0000000000000000000000000000000000000000000000000000000000000001',
    nullifiers: mocks_test_1.MOCK_NULLIFIERS,
    commitments: mocks_test_1.MOCK_COMMITMENTS,
    boundParams: {
        treeNumber: 0n,
        minGasPrice: 0n,
        unshield: 0n,
        chainID: 31337n,
        adaptContract: mocks_test_1.MOCK_ETH_WALLET_ADDRESS,
        adaptParams: '0x0000000000000000000000000000000000000000000000000000000000000000',
        commitmentCiphertext: mocks_test_1.MOCK_BOUND_PARAMS_V2.commitmentCiphertext,
    },
    unshieldPreimage: {
        npk: '0x0000000000000000000000000000000000000000000000000000000000000000',
        token: {
            tokenType: 0n,
            tokenAddress: mocks_test_1.MOCK_TOKEN_AMOUNTS[0].tokenAddress,
            tokenSubID: 0n,
        },
        value: 100n,
    },
};
const stubRelayAdaptGasEstimate = () => {
    relayAdaptGasEstimateStub = sinon_1.default.stub(engine_1.RelayAdaptVersionedSmartContracts, 'estimateGasWithErrorHandler').resolves(BigInt('200'));
};
const stubGasEstimateSuccess = () => {
    gasEstimateStub = sinon_1.default.stub(ethers_1.FallbackProvider.prototype, 'estimateGas').resolves(BigInt('200'));
};
const stubRelayAdaptGasEstimateFailure = () => {
    relayAdaptGasEstimateStub = sinon_1.default.stub(engine_1.RelayAdaptVersionedSmartContracts, 'estimateGasWithErrorHandler').rejects(new Error('RelayAdapt multicall failed at index UNKNOWN.'));
};
const spyOnSetUnshield = () => {
    addUnshieldDataSpy = sinon_1.default.spy(engine_1.TransactionBatch.prototype, 'addUnshieldData');
};
describe('tx-cross-contract-calls-7702', () => {
    before(async function () {
        this.timeout(30000);
        // Hardcode fees to avoid flaky on-chain fee reads during provider bootstrap.
        feesStub = sinon_1.default.stub(engine_1.RailgunVersionedSmartContracts, 'fees').resolves({
            shield: 0n,
            unshield: 0n,
            nft: 0n,
        });
        // The two steps of the bootstrap that need a live chain: reading the contracts at the head
        // block, and scanning their history. Everything this file exercises is stubbed at the
        // engine boundary already, so stub these too and the suite needs no node on :8545.
        loadNetworkStub = sinon_1.default.stub(engine_1.RailgunEngine.prototype, 'loadNetwork').resolves();
        scanContractHistoryStub = sinon_1.default.stub(engine_1.RailgunEngine.prototype, 'scanContractHistory').resolves();
        await (0, setup_test_1.initTestEngine)();
        await (0, setup_test_1.initTestEngineNetworks)(TEST_NETWORK_NAME, MOCK_FALLBACK_PROVIDER_JSON_CONFIG_HARDHAT);
        const walletInfo = await (0, wallets_1.createRailgunWallet)(mocks_test_1.MOCK_DB_ENCRYPTION_KEY, mocks_test_1.MOCK_MNEMONIC, undefined);
        if (!(0, shared_models_1.isDefined)(walletInfo)) {
            throw new Error('Could not create railgun wallet');
        }
        railgunWallet = (0, wallets_1.fullWalletForID)(walletInfo.id);
        const broadcasterWalletInfo = await (0, wallets_1.createRailgunWallet)(mocks_test_1.MOCK_DB_ENCRYPTION_KEY, mocks_test_1.MOCK_MNEMONIC, undefined);
        if (!(0, shared_models_1.isDefined)(broadcasterWalletInfo)) {
            throw new Error('Expected broadcasterWalletInfo');
        }
        const broadcasterRailgunAddress = broadcasterWalletInfo.railgunAddress;
        broadcasterFeeERC20AmountRecipient = {
            ...mocks_test_1.MOCK_TOKEN_AMOUNTS[0],
            recipientAddress: broadcasterRailgunAddress,
        };
        railProveStub = sinon_1.default.stub(engine_1.TransactionBatch.prototype, 'generateTransactions').resolves({
            provedTransactions: [MOCK_TRANSACTION_STRUCT_V2],
            preTransactionPOIsPerTxidLeafPerList: {},
        });
        railDummyProveStub = sinon_1.default.stub(engine_1.TransactionBatch.prototype, 'generateDummyTransactions').resolves([MOCK_TRANSACTION_STRUCT_V2]);
        signEIP7702AuthorizationStub = sinon_1.default.stub(Wallets, 'sign7702Request').resolves({
            authorization: {
                chainId: 31337n,
                address: shared_models_1.NETWORK_CONFIG[TEST_NETWORK_NAME].relayAdapt7702Contract,
                nonce: 0n,
                signature: ethers_1.Signature.from({
                    r: '0x01',
                    s: '0x02',
                    yParity: 0,
                }),
            },
            signature: '0x0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
            executionDetails: {
                executionType: engine_1.RelayAdapt7702ExecutionType.ExecuteWithNonce,
                executeNonce: 0n,
            },
        });
        sinon_1.default.stub(Wallets, 'getCurrentEphemeralAddress').resolves(mocks_test_1.MOCK_ETH_WALLET_ADDRESS);
    });
    beforeEach(() => {
        // The stub lives for the whole file, so without this every `firstCall` below reads the
        // first spec's signature rather than its own, and only one spec's action data is ever
        // really asserted on.
        signEIP7702AuthorizationStub?.resetHistory();
    });
    afterEach(() => {
        gasEstimateStub?.restore();
        relayAdaptGasEstimateStub?.restore();
        addUnshieldDataSpy?.restore();
    });
    after(async function () {
        this.timeout(30000);
        await (0, setup_test_1.closeTestEngine)();
        feesStub?.restore();
        loadNetworkStub?.restore();
        scanContractHistoryStub?.restore();
        railProveStub?.restore();
        railDummyProveStub?.restore();
        signEIP7702AuthorizationStub?.restore();
        const getCurrentEphemeralAddressStub = Wallets.getCurrentEphemeralAddress;
        if (typeof getCurrentEphemeralAddressStub.restore === 'function') {
            getCurrentEphemeralAddressStub.restore();
        }
    });
    // GAS ESTIMATE
    it('Should get gas estimates for valid cross contract calls', async () => {
        stubRelayAdaptGasEstimate();
        spyOnSetUnshield();
        const response = await (0, tx_cross_contract_calls_7702_1.gasEstimateForUnprovenCrossContractCalls7702)(txidVersion, TEST_NETWORK_NAME, railgunWallet.id, mocks_test_1.MOCK_DB_ENCRYPTION_KEY, mocks_test_1.MOCK_TOKEN_AMOUNTS, // unshieldERC20Amounts
        mocks_test_1.MOCK_NFT_AMOUNTS, // unshieldNFTAmounts
        mocks_test_1.MOCK_ERC20_RECIPIENTS, // shieldERC20Recipients
        mocks_test_1.MOCK_NFT_AMOUNT_RECIPIENTS, // shieldNFTRecipients
        mockCrossContractCalls, mocks_test_1.MOCK_TRANSACTION_GAS_DETAILS_SERIALIZED_TYPE_2, mocks_test_1.MOCK_FEE_TOKEN_DETAILS, false, // sendWithPublicWallet
        minGasLimit);
        expect(response.broadcasterFeeCommitment).to.not.be.undefined;
        expect(response.broadcasterFeeCommitment?.commitmentCiphertext).to.deep.equal((0, helper_test_1.isV2Test)()
            ? mocks_test_1.MOCK_FORMATTED_BROADCASTER_FEE_COMMITMENT_CIPHERTEXT_V2
            : mocks_test_1.MOCK_FORMATTED_BROADCASTER_FEE_COMMITMENT_CIPHERTEXT_V2);
        expect(addUnshieldDataSpy.called).to.be.true;
        expect(addUnshieldDataSpy.args).to.deep.equal([
            [
                {
                    toAddress: mockEphemeralWallet.address,
                    tokenData: mockERC20TokenData0,
                    value: BigInt('0x0100'),
                    allowOverride: false,
                },
            ],
            [
                {
                    toAddress: mockEphemeralWallet.address,
                    tokenData: mockERC20TokenData1,
                    value: BigInt('0x0200'),
                    allowOverride: false,
                },
            ],
            [
                {
                    toAddress: mockEphemeralWallet.address,
                    tokenData: mockNFTTokenData0,
                    value: BigInt('1'),
                    allowOverride: false,
                },
            ],
            [
                {
                    toAddress: mockEphemeralWallet.address,
                    tokenData: mockNFTTokenData1,
                    value: BigInt('2'),
                    allowOverride: false,
                },
            ],
            [
                {
                    toAddress: mockEphemeralWallet.address,
                    tokenData: mockERC20TokenData0,
                    value: BigInt('0x0100'),
                    allowOverride: false,
                },
            ],
            [
                {
                    toAddress: mockEphemeralWallet.address,
                    tokenData: mockERC20TokenData1,
                    value: BigInt('0x0200'),
                    allowOverride: false,
                },
            ],
            [
                {
                    toAddress: mockEphemeralWallet.address,
                    tokenData: mockNFTTokenData0,
                    value: BigInt('1'),
                    allowOverride: false,
                },
            ],
            [
                {
                    toAddress: mockEphemeralWallet.address,
                    tokenData: mockNFTTokenData1,
                    value: BigInt('2'),
                    allowOverride: false,
                },
            ], // run 2 - nft 1
        ]);
        expect(response.gasEstimate).to.be.a('bigint');
        expect(response.gasEstimate >= engine_1.MINIMUM_RELAY_ADAPT_CROSS_CONTRACT_CALLS_GAS_LIMIT_V2).to.be.true;
        const signActionData = signEIP7702AuthorizationStub.firstCall.args[6];
        expect(signActionData.requireSuccess).to.equal(false);
    }).timeout(10000);
    it('Should get gas estimates for valid cross contract calls, public wallet', async () => {
        stubRelayAdaptGasEstimate();
        spyOnSetUnshield();
        const response = await (0, tx_cross_contract_calls_7702_1.gasEstimateForUnprovenCrossContractCalls7702)(txidVersion, TEST_NETWORK_NAME, railgunWallet.id, mocks_test_1.MOCK_DB_ENCRYPTION_KEY, mocks_test_1.MOCK_TOKEN_AMOUNTS, // unshieldERC20Amounts
        mocks_test_1.MOCK_NFT_AMOUNTS, // unshieldNFTAmounts
        mocks_test_1.MOCK_ERC20_RECIPIENTS, // shieldERC20Recipients
        mocks_test_1.MOCK_NFT_AMOUNT_RECIPIENTS, // shieldNFTRecipients
        mockCrossContractCalls, mocks_test_1.MOCK_TRANSACTION_GAS_DETAILS_SERIALIZED_TYPE_2, mocks_test_1.MOCK_FEE_TOKEN_DETAILS, true, // sendWithPublicWallet
        minGasLimit);
        expect(response.broadcasterFeeCommitment).to.be.undefined;
        expect(response.gasEstimate).to.be.a('bigint');
        expect(response.gasEstimate >= engine_1.MINIMUM_RELAY_ADAPT_CROSS_CONTRACT_CALLS_GAS_LIMIT_V2).to.be.true;
        const signActionData = signEIP7702AuthorizationStub.firstCall.args[6];
        expect(signActionData.requireSuccess).to.equal(false);
        expect(addUnshieldDataSpy.called).to.be.true;
        expect(addUnshieldDataSpy.args).to.deep.equal([
            [
                {
                    toAddress: mockEphemeralWallet.address,
                    tokenData: mockERC20TokenData0,
                    value: BigInt('0x0100'),
                    allowOverride: false,
                },
            ],
            [
                {
                    toAddress: mockEphemeralWallet.address,
                    tokenData: mockERC20TokenData1,
                    value: BigInt('0x0200'),
                    allowOverride: false,
                },
            ],
            [
                {
                    toAddress: mockEphemeralWallet.address,
                    tokenData: mockNFTTokenData0,
                    value: BigInt('1'),
                    allowOverride: false,
                },
            ],
            [
                {
                    toAddress: mockEphemeralWallet.address,
                    tokenData: mockNFTTokenData1,
                    value: BigInt('2'),
                    allowOverride: false,
                },
            ], // run 1 - nft 1
        ]);
    }).timeout(10000);
    it('Should error on gas estimates for invalid cross contract calls', async () => {
        stubGasEstimateSuccess();
        await expect((0, tx_cross_contract_calls_7702_1.gasEstimateForUnprovenCrossContractCalls7702)(txidVersion, TEST_NETWORK_NAME, railgunWallet.id, mocks_test_1.MOCK_DB_ENCRYPTION_KEY, mocks_test_1.MOCK_TOKEN_AMOUNTS, [], mocks_test_1.MOCK_ERC20_RECIPIENTS, [], [{ data: 'abc' }], // Invalid
        mocks_test_1.MOCK_TRANSACTION_GAS_DETAILS_SERIALIZED_TYPE_2, mocks_test_1.MOCK_FEE_TOKEN_DETAILS, false, // sendWithPublicWallet
        undefined)).rejectedWith(`Cross-contract calls require to and data fields (7702).`);
    });
    it('Should error on cross contract calls gas estimate for ethers rejections', async () => {
        stubRelayAdaptGasEstimateFailure();
        await expect((0, tx_cross_contract_calls_7702_1.gasEstimateForUnprovenCrossContractCalls7702)(txidVersion, TEST_NETWORK_NAME, railgunWallet.id, mocks_test_1.MOCK_DB_ENCRYPTION_KEY, mocks_test_1.MOCK_TOKEN_AMOUNTS, // unshieldERC20Amounts
        mocks_test_1.MOCK_NFT_AMOUNTS, // unshieldNFTAmounts
        mocks_test_1.MOCK_ERC20_RECIPIENTS, // shieldERC20Recipients
        mocks_test_1.MOCK_NFT_AMOUNT_RECIPIENTS, // shieldNFTRecipients
        mockCrossContractCalls, mocks_test_1.MOCK_TRANSACTION_GAS_DETAILS_SERIALIZED_TYPE_2, mocks_test_1.MOCK_FEE_TOKEN_DETAILS, false, // sendWithPublicWallet
        minGasLimit)).rejectedWith('RelayAdapt multicall failed at index UNKNOWN.');
    });
    // PROVE AND SEND
    it('Should populate tx for valid cross contract calls', async () => {
        stubGasEstimateSuccess();
        (0, proof_cache_1.setCachedProvedTransaction)(undefined);
        spyOnSetUnshield();
        await (0, tx_cross_contract_calls_7702_1.generateCrossContractCallsProof7702)(txidVersion, TEST_NETWORK_NAME, railgunWallet.id, mocks_test_1.MOCK_DB_ENCRYPTION_KEY, mocks_test_1.MOCK_TOKEN_AMOUNTS, // unshieldERC20Amounts
        mocks_test_1.MOCK_NFT_AMOUNTS, // unshieldNFTAmounts
        mocks_test_1.MOCK_ERC20_RECIPIENTS, // shieldERC20Recipients
        mocks_test_1.MOCK_NFT_AMOUNT_RECIPIENTS, // shieldNFTRecipients
        mockCrossContractCalls, broadcasterFeeERC20AmountRecipient, false, // sendWithPublicWallet
        overallBatchMinGasPrice, // overallBatchMinGasPrice
        minGasLimit, // minGasLimit
        () => { });
        expect(addUnshieldDataSpy.called).to.be.true;
        expect(addUnshieldDataSpy.args).to.deep.equal([
            [
                {
                    toAddress: mockEphemeralWallet.address,
                    tokenData: mockERC20TokenData0,
                    value: BigInt('0x0100'),
                    allowOverride: false,
                },
            ],
            [
                {
                    toAddress: mockEphemeralWallet.address,
                    tokenData: mockERC20TokenData1,
                    value: BigInt('0x0200'),
                    allowOverride: false,
                },
            ],
            [
                {
                    toAddress: mockEphemeralWallet.address,
                    tokenData: mockNFTTokenData0,
                    value: BigInt('1'),
                    allowOverride: false,
                },
            ],
            [
                {
                    toAddress: mockEphemeralWallet.address,
                    tokenData: mockNFTTokenData1,
                    value: BigInt('2'),
                    allowOverride: false,
                },
            ],
            [
                {
                    toAddress: mockEphemeralWallet.address,
                    tokenData: mockERC20TokenData0,
                    value: BigInt('0x0100'),
                    allowOverride: false,
                },
            ],
            [
                {
                    toAddress: mockEphemeralWallet.address,
                    tokenData: mockERC20TokenData1,
                    value: BigInt('0x0200'),
                    allowOverride: false,
                },
            ],
            [
                {
                    toAddress: mockEphemeralWallet.address,
                    tokenData: mockNFTTokenData0,
                    value: BigInt('1'),
                    allowOverride: false,
                },
            ],
            [
                {
                    toAddress: mockEphemeralWallet.address,
                    tokenData: mockNFTTokenData1,
                    value: BigInt('2'),
                    allowOverride: false,
                },
            ], // actual proof - nft 1
        ]);
        const signActionData = signEIP7702AuthorizationStub.firstCall.args[6];
        expect(signActionData.requireSuccess).to.equal(false);
        const populateResponse = await (0, tx_cross_contract_calls_1.populateProvedCrossContractCalls)(txidVersion, TEST_NETWORK_NAME, railgunWallet.id, mocks_test_1.MOCK_TOKEN_AMOUNTS, mocks_test_1.MOCK_NFT_AMOUNTS, mocks_test_1.MOCK_ERC20_RECIPIENTS, mocks_test_1.MOCK_NFT_AMOUNT_RECIPIENTS, mockCrossContractCalls, broadcasterFeeERC20AmountRecipient, false, // sendWithPublicWallet
        overallBatchMinGasPrice, gasDetails);
        expect(populateResponse.nullifiers).to.deep.equal([
            '0x0000000000000000000000000000000000000000000000000000000000000001',
            '0x0000000000000000000000000000000000000000000000000000000000000002',
        ]);
        const { transaction } = populateResponse;
        expect(transaction.nonce).to.equal(undefined);
        expect(transaction.gasPrice).to.equal(undefined);
        expect(transaction.maxFeePerGas?.toString()).to.equal('4096');
        expect(transaction.maxPriorityFeePerGas?.toString()).to.equal('0');
        expect(transaction.gasLimit).to.equal(2400n);
        expect(transaction.value?.toString()).to.equal('0');
        expect(transaction.data).to.not.equal(undefined);
        expect(transaction.to).to.equal(mockEphemeralWallet.address);
        expect(transaction.chainId).to.equal(undefined);
        expect(transaction.type).to.equal(4);
    });
    it('Should error on populate cross contract calls tx when params changed (invalid cached proof)', async () => {
        stubGasEstimateSuccess();
        await (0, tx_cross_contract_calls_7702_1.generateCrossContractCallsProof7702)(txidVersion, TEST_NETWORK_NAME, railgunWallet.id, mocks_test_1.MOCK_DB_ENCRYPTION_KEY, mocks_test_1.MOCK_TOKEN_AMOUNTS, mocks_test_1.MOCK_NFT_AMOUNTS, mocks_test_1.MOCK_ERC20_RECIPIENTS, mocks_test_1.MOCK_NFT_AMOUNT_RECIPIENTS, mockCrossContractCalls, broadcasterFeeERC20AmountRecipient, false, // sendWithPublicWallet
        overallBatchMinGasPrice, minGasLimit, () => { });
        await expect((0, tx_cross_contract_calls_1.populateProvedCrossContractCalls)(txidVersion, TEST_NETWORK_NAME, railgunWallet.id, MOCK_TOKEN_AMOUNTS_DIFFERENT, mocks_test_1.MOCK_NFT_AMOUNTS, mocks_test_1.MOCK_ERC20_RECIPIENTS, mocks_test_1.MOCK_NFT_AMOUNT_RECIPIENTS, mockCrossContractCalls, broadcasterFeeERC20AmountRecipient, false, // sendWithPublicWallet
        overallBatchMinGasPrice, gasDetails)).rejectedWith('Invalid proof for this transaction');
    });
    it('Should error on generate proof for invalid cross contract calls', async () => {
        stubGasEstimateSuccess();
        await expect((0, tx_cross_contract_calls_7702_1.generateCrossContractCallsProof7702)(txidVersion, TEST_NETWORK_NAME, railgunWallet.id, mocks_test_1.MOCK_DB_ENCRYPTION_KEY, mocks_test_1.MOCK_TOKEN_AMOUNTS, // unshieldERC20Amounts
        [], // unshieldNFTAmounts
        mocks_test_1.MOCK_ERC20_RECIPIENTS, // shieldERC20Recipients
        [], // shieldNFTRecipients
        [{ data: 'abc' }], // Invalid
        broadcasterFeeERC20AmountRecipient, false, // sendWithPublicWallet
        undefined, // overallBatchMinGasPrice
        undefined, // minGasLimit
        () => { })).rejectedWith(`Cross-contract calls require to and data fields (7702).`);
    });
    // Relaxed: no unshield required, and cross-contract calls may be empty
    // (a pure shield of an ephemeral EOA's already-received assets).
    it('Should allow a no-unshield shield-only batch (empty cross-contract calls)', async () => {
        stubRelayAdaptGasEstimate();
        spyOnSetUnshield();
        // The estimate validation signs the batch a second time with requireSuccess = true for its
        // local probe, so read this spec's first signature: the one that is submitted.
        const response = await (0, tx_cross_contract_calls_7702_1.gasEstimateForUnprovenCrossContractCalls7702)(txidVersion, TEST_NETWORK_NAME, railgunWallet.id, mocks_test_1.MOCK_DB_ENCRYPTION_KEY, [], // unshieldERC20Amounts — none
        [], // unshieldNFTAmounts — none
        mocks_test_1.MOCK_ERC20_RECIPIENTS, // shieldERC20Recipients
        mocks_test_1.MOCK_NFT_AMOUNT_RECIPIENTS, // shieldNFTRecipients
        [], // crossContractCalls — none (pure shield)
        mocks_test_1.MOCK_TRANSACTION_GAS_DETAILS_SERIALIZED_TYPE_2, mocks_test_1.MOCK_FEE_TOKEN_DETAILS, false, // sendWithPublicWallet
        minGasLimit);
        // No unshield is added.
        expect(addUnshieldDataSpy.called).to.be.false;
        expect(response.gasEstimate).to.be.a('bigint');
        // Only the appended shield call; no cross-contract calls.
        const signActionData = signEIP7702AuthorizationStub.firstCall.args[6];
        expect(signActionData.calls.length).to.equal(1);
        expect(signActionData.requireSuccess).to.equal(false);
    }).timeout(10000);
    it('Should reject a fully-empty relay-adapt 7702 batch (no unshield, shield, or call)', async () => {
        stubGasEstimateSuccess();
        await expect((0, tx_cross_contract_calls_7702_1.gasEstimateForUnprovenCrossContractCalls7702)(txidVersion, TEST_NETWORK_NAME, railgunWallet.id, mocks_test_1.MOCK_DB_ENCRYPTION_KEY, [], // unshieldERC20Amounts
        [], // unshieldNFTAmounts
        [], // shieldERC20Recipients
        [], // shieldNFTRecipients
        [], // crossContractCalls
        mocks_test_1.MOCK_TRANSACTION_GAS_DETAILS_SERIALIZED_TYPE_2, mocks_test_1.MOCK_FEE_TOKEN_DETAILS, false, minGasLimit)).rejectedWith('must include at least one unshield, shield, or cross-contract call');
    });
}).timeout(30000);
//# sourceMappingURL=tx-cross-contract-calls-7702.test.js.map