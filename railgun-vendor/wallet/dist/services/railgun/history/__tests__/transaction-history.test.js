"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const chai_1 = __importDefault(require("chai"));
const chai_as_promised_1 = __importDefault(require("chai-as-promised"));
const sinon_1 = __importDefault(require("sinon"));
const wallets_1 = require("../../wallets/wallets");
const transaction_history_1 = require("../transaction-history");
const mocks_test_1 = require("../../../../tests/mocks.test");
const setup_test_1 = require("../../../../tests/setup.test");
const shared_models_1 = require("@railgun-community/shared-models");
const helper_test_1 = require("../../../../tests/helper.test");
chai_1.default.use(chai_as_promised_1.default);
const { expect } = chai_1.default;
const SEPOLIA_CHAIN = { type: shared_models_1.ChainType.EVM, id: 11155111 };
let wallet;
const txidVersion = (0, helper_test_1.getTestTXIDVersion)();
const transferERC20AmountsSend = [
    {
        tokenAddress: '0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270',
        amount: BigInt('0x435532c61b0800'),
        recipientAddress: '0zk1qygxrr7l92f6wltkpqlqcqstftfn0cn0x5ckyl5tjz6a4kyxnwy9arv7j6fe3z53llg8qt4s7axfdazyrrps78np9pylk4055gkz9e2gd8ulmk0urqt55y3m07t',
        walletSource: 'railway web',
        memoText: '',
        hasValidPOIForActiveLists: true,
    },
    {
        tokenAddress: '0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270',
        amount: BigInt('0x01626218b4586000'),
        recipientAddress: '0zk1qygxrr7l92f6wltkpqlqcqstftfn0cn0x5ckyl5tjz6a4kyxnwy9arv7j6fe3z53llg8qt4s7axfdazyrrps78np9pylk4055gkz9e2gd8ulmk0urqt55y3m07t',
        walletSource: 'railway web',
        memoText: '',
        hasValidPOIForActiveLists: true,
    },
    {
        tokenAddress: '0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270',
        amount: BigInt('0x0120d3a540a09800'),
        recipientAddress: '0zk1qygxrr7l92f6wltkpqlqcqstftfn0cn0x5ckyl5tjz6a4kyxnwy9arv7j6fe3z53llg8qt4s7axfdazyrrps78np9pylk4055gkz9e2gd8ulmk0urqt55y3m07t',
        walletSource: 'railway web',
        memoText: '',
        hasValidPOIForActiveLists: true,
    },
];
const MOCKED_TRANSFER_SEND_TRX = {
    txidVersion,
    txid: '0x2cedf31ad89e317dab2bc522333c58e9d644e4977c9c7249ca99e3846eb5d652',
    blockNumber: 100,
    transferERC20Amounts: transferERC20AmountsSend,
    changeERC20Amounts: [
        {
            tokenAddress: '0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270',
            amount: BigInt('0xabdf14769f1800'),
            hasValidPOIForActiveLists: true,
        },
    ],
    receiveERC20Amounts: [],
    unshieldERC20Amounts: [],
    receiveNFTAmounts: [],
    transferNFTAmounts: [],
    unshieldNFTAmounts: [],
    version: 3,
    category: shared_models_1.TransactionHistoryItemCategory.TransferSendERC20s,
    timestamp: 1678801493,
};
const receiveERC20AmountsReceive = [
    {
        tokenAddress: '0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270',
        amount: BigInt('0x0b470553066cd0f8'),
        memoText: 'este va a ser un memo corto',
        senderAddress: '0zk1qyy0deg6tdmfum0dcxj8j69p9ue9emvyyuv46ltdrxcmfr06wafh8rv7j6fe3z53lalv6k0cvxsap0xqpcgjnplrkrz5nsykud3u5nstfclh96k4uwwcq8un6tm',
        shieldFee: '',
        hasValidPOIForActiveLists: true,
        balanceBucket: shared_models_1.RailgunWalletBalanceBucket.MissingExternalPOI,
    },
];
const MOCKED_TRANSFER_RECEIVE_TRX = {
    txidVersion,
    txid: '0x3245173576d6fdd6032915e9d742498e08b327cd4fbdeb0d7bb1858455698fa4',
    blockNumber: 100,
    transferERC20Amounts: [],
    changeERC20Amounts: [],
    receiveERC20Amounts: receiveERC20AmountsReceive,
    unshieldERC20Amounts: [],
    receiveNFTAmounts: [],
    transferNFTAmounts: [],
    unshieldNFTAmounts: [],
    version: 0,
    category: shared_models_1.TransactionHistoryItemCategory.TransferReceiveERC20s,
    timestamp: 1681132187.844,
};
const receiveERC20AmountsShield = [
    {
        tokenAddress: '0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270',
        amount: BigInt('0x1bafa9ee16e78000'),
        shieldFee: '0x11c37937e08000',
        senderAddress: '',
        memoText: '',
        hasValidPOIForActiveLists: true,
        balanceBucket: shared_models_1.RailgunWalletBalanceBucket.ShieldPending,
    },
];
const MOCKED_SHIELD_TRX = {
    txidVersion,
    txid: '0x19a6a73d658c7517625ce16ab554ccb6dc3dbed85dfae8e7ced42b42ad71692c',
    blockNumber: 100,
    transferERC20Amounts: [],
    changeERC20Amounts: [],
    receiveERC20Amounts: receiveERC20AmountsShield,
    unshieldERC20Amounts: [],
    receiveNFTAmounts: [],
    transferNFTAmounts: [],
    unshieldNFTAmounts: [],
    version: 0,
    category: shared_models_1.TransactionHistoryItemCategory.ShieldERC20s,
    timestamp: 1680269703,
};
const unshieldERC20AmountsUnshield = [
    {
        tokenAddress: '0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270',
        amount: BigInt('0x06316e3f4d951280'),
        recipientAddress: '0xc7FfA542736321A3dd69246d73987566a5486968',
        unshieldFee: '0x03f937fa6b8580',
        walletSource: 'railway web',
        memoText: '',
        hasValidPOIForActiveLists: true,
    },
];
const MOCKED_UNSHIELD_TRX = {
    txidVersion,
    txid: '0xefcff65175d3dc33b7d384951fbeeb7698f8b86a29c635704e3ee78a9d947b66',
    blockNumber: 100,
    transferERC20Amounts: [],
    changeERC20Amounts: [],
    receiveERC20Amounts: [],
    unshieldERC20Amounts: unshieldERC20AmountsUnshield,
    receiveNFTAmounts: [],
    transferNFTAmounts: [],
    unshieldNFTAmounts: [],
    version: 3,
    category: shared_models_1.TransactionHistoryItemCategory.UnshieldERC20s,
    timestamp: 1678821969,
};
const receiveERC20AmountsUnknow = [
    {
        tokenAddress: '0x8f3cf7ad23cd3cadbd9735aff958023239c6a063',
        amount: BigInt('0x0f3603f585000c34'),
        shieldFee: '0x09c26a7ae13400',
        senderAddress: '',
        memoText: '',
        hasValidPOIForActiveLists: true,
        balanceBucket: shared_models_1.RailgunWalletBalanceBucket.Spendable,
    },
];
const unshieldERC20AmountsUnknow = [
    {
        tokenAddress: '0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270',
        amount: BigInt('0x0dd7d4f70b73c000'),
        recipientAddress: '0xc7FfA542736321A3dd69246d73987566a5486968',
        unshieldFee: '0x08e1bc9bf04000',
        memoText: '',
        walletSource: 'railway web',
        hasValidPOIForActiveLists: true,
    },
];
const MOCKED_UNKNOWN_SWAP_TRX = {
    txidVersion,
    txid: '0xf12496efa5966edb39308b424038a2fec0235a01a2cb469908bc0b4bda7e1cbe',
    blockNumber: 100,
    transferERC20Amounts: [],
    broadcasterFeeERC20Amount: {
        tokenAddress: '0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270',
        amount: BigInt('0x14b8daefd04c0000'),
        hasValidPOIForActiveLists: true,
    },
    changeERC20Amounts: [
        {
            tokenAddress: '0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270',
            amount: BigInt('0x012d2a0caec49380'),
            hasValidPOIForActiveLists: true,
        },
    ],
    receiveERC20Amounts: receiveERC20AmountsUnknow,
    unshieldERC20Amounts: unshieldERC20AmountsUnknow,
    receiveNFTAmounts: [],
    transferNFTAmounts: [],
    unshieldNFTAmounts: [],
    version: 3,
    category: shared_models_1.TransactionHistoryItemCategory.Unknown,
    timestamp: 1680269870,
};
const MOCK_HISTORY_ENTRY = [
    {
        txidVersion: shared_models_1.TXIDVersion.V2_PoseidonMerkle,
        txid: MOCKED_TRANSFER_SEND_TRX.txid,
        blockNumber: MOCKED_TRANSFER_SEND_TRX.blockNumber,
        transferTokenAmounts: [],
        changeTokenAmounts: [],
        receiveTokenAmounts: [],
        unshieldTokenAmounts: [],
        version: MOCKED_TRANSFER_SEND_TRX.version,
        timestamp: MOCKED_TRANSFER_SEND_TRX.timestamp
    },
    {
        txidVersion: shared_models_1.TXIDVersion.V2_PoseidonMerkle,
        txid: MOCKED_TRANSFER_RECEIVE_TRX.txid,
        blockNumber: MOCKED_TRANSFER_RECEIVE_TRX.blockNumber,
        transferTokenAmounts: [],
        changeTokenAmounts: [],
        receiveTokenAmounts: [],
        unshieldTokenAmounts: [],
        version: MOCKED_TRANSFER_RECEIVE_TRX.version,
        timestamp: MOCKED_TRANSFER_RECEIVE_TRX.timestamp
    },
    {
        txidVersion: shared_models_1.TXIDVersion.V2_PoseidonMerkle,
        txid: MOCKED_SHIELD_TRX.txid,
        blockNumber: MOCKED_SHIELD_TRX.blockNumber,
        transferTokenAmounts: [],
        changeTokenAmounts: [],
        receiveTokenAmounts: [],
        unshieldTokenAmounts: [],
        version: MOCKED_SHIELD_TRX.version,
        timestamp: MOCKED_SHIELD_TRX.timestamp
    }
];
describe('transaction-history', () => {
    before(async function run() {
        this.timeout(6 * 60000); // The scanning nowadays can take a long time
        await (0, setup_test_1.initTestEngine)();
        if ((0, helper_test_1.isLiveScanTest)()) {
            await (0, setup_test_1.initTestEngineNetworks)();
        }
        const railgunWalletInfo = await (0, wallets_1.createRailgunWallet)(mocks_test_1.MOCK_DB_ENCRYPTION_KEY, mocks_test_1.MOCK_MNEMONIC_2, { [shared_models_1.NetworkName.EthereumSepolia]: 0 });
        if (!(0, shared_models_1.isDefined)(railgunWalletInfo)) {
            throw new Error(`Could not create wallet`);
        }
        wallet = (0, wallets_1.fullWalletForID)(railgunWalletInfo.id);
        if ((0, helper_test_1.isLiveScanTest)()) {
            // The tests below stub the wallet's transaction history, so none of them
            // reads scanned data. Only scan when live-scan tests are enabled.
            await (0, setup_test_1.pollUntilUTXOMerkletreeScanned)();
        }
    });
    after(async () => {
        await (0, setup_test_1.closeTestEngine)();
    });
    it('[V2] Should get wallet transaction history', async function run() {
        if (!(0, helper_test_1.isV2Test)()) {
            this.skip();
            return;
        }
        const mockGetHistory = sinon_1.default.stub(wallet, 'getTransactionHistory').resolves(MOCK_HISTORY_ENTRY);
        const items = await (0, transaction_history_1.getWalletTransactionHistory)(SEPOLIA_CHAIN, wallet.id, undefined);
        expect(mockGetHistory.calledWith(SEPOLIA_CHAIN, undefined)).to.be.true;
        expect(items.length).to.be.greaterThanOrEqual(3);
        for (const item of items) {
            expect(item.txidVersion).to.equal(shared_models_1.TXIDVersion.V2_PoseidonMerkle);
            expect(item.txid.length).to.equal(66); // '0x' + 32 bytes
        }
    });
    it('Should get Unknown category for transaction history item', () => {
        const category = (0, transaction_history_1.categoryForTransactionHistoryItem)(MOCKED_UNKNOWN_SWAP_TRX);
        expect(category).to.equal(shared_models_1.TransactionHistoryItemCategory.Unknown);
    });
    it('Should get TransferSendERC20s category for transaction history item', () => {
        const category = (0, transaction_history_1.categoryForTransactionHistoryItem)(MOCKED_TRANSFER_SEND_TRX);
        expect(category).to.equal(shared_models_1.TransactionHistoryItemCategory.TransferSendERC20s);
    });
    it('Should get ShieldERC20s category for transaction history item', () => {
        const category = (0, transaction_history_1.categoryForTransactionHistoryItem)(MOCKED_SHIELD_TRX);
        expect(category).to.equal(shared_models_1.TransactionHistoryItemCategory.ShieldERC20s);
    });
    it('Should get TransferReceiveERC20s category for transaction history item', () => {
        const category = (0, transaction_history_1.categoryForTransactionHistoryItem)(MOCKED_TRANSFER_RECEIVE_TRX);
        expect(category).to.equal(shared_models_1.TransactionHistoryItemCategory.TransferReceiveERC20s);
    });
    it('Should get UnshieldERC20s category for transaction history item', () => {
        const category = (0, transaction_history_1.categoryForTransactionHistoryItem)(MOCKED_UNSHIELD_TRX);
        expect(category).to.equal(shared_models_1.TransactionHistoryItemCategory.UnshieldERC20s);
    });
});
//# sourceMappingURL=transaction-history.test.js.map