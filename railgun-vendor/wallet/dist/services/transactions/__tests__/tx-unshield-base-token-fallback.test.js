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
const TxGenerator = __importStar(require("../tx-generator"));
const ProofCache = __importStar(require("../proof-cache"));
const UnshieldBaseToken7702 = __importStar(require("../tx-unshield-base-token-7702"));
const Wallets = __importStar(require("../../railgun/wallets/wallets"));
const BroadcasterFeeEstimator = __importStar(require("../tx-gas-broadcaster-fee-estimator"));
const tx_unshield_1 = require("../tx-unshield");
const tx_proof_unshield_1 = require("../tx-proof-unshield");
const mocks_test_1 = require("../../../tests/mocks.test");
chai_1.default.use(chai_as_promised_1.default);
const { expect } = chai_1.default;
/** Has both supports7702 and a deployed RelayAdapt7702. */
const NETWORK_WITH_7702 = shared_models_1.NetworkName.Ethereum;
/** Live testnet with neither — the regression this fallback exists for. */
const NETWORK_WITHOUT_7702 = shared_models_1.NetworkName.PolygonAmoy;
const MOCK_EPHEMERAL_ADDRESS = '0x1234567890123456789012345678901234567890';
const MOCK_RELAY_ADAPT_ADDRESS = '0x0987654321098765432109876543210987654321';
const wrappedERC20Amount = mocks_test_1.MOCK_TOKEN_AMOUNTS[0];
const gasDetails = {
    evmGasType: shared_models_1.EVMGasType.Type2,
    gasEstimate: 0n,
    maxFeePerGas: BigInt('0x1000'),
    maxPriorityFeePerGas: 0n,
};
const mockProvedTransactions = [
    { nullifiers: mocks_test_1.MOCK_NULLIFIERS },
];
let relayAdaptParamsStub;
let generateUnshieldBaseTokenStub;
let createActionData7702Stub;
let createTransaction7702Stub;
let getCurrentEphemeralAddressStub;
let generateDummyProofTransactionsStub;
let generateProofTransactionsStub;
let setCachedProvedTransactionStub;
/**
 * The estimator is replaced wholesale, so no engine, provider or node is needed: the
 * transaction builder the flow hands it is still invoked, which is the branch under test.
 */
const stubEstimator = () => {
    sinon_1.default.stub(BroadcasterFeeEstimator, 'gasEstimateResponseDummyProofIterativeBroadcasterFee').callsFake(async (generateDummyTransactions, generateTransaction) => {
        const txs = await generateDummyTransactions(undefined);
        await generateTransaction(txs);
        return { gasEstimate: 1000000n };
    });
};
const runGasEstimate = (networkName, txidVersion) => (0, tx_unshield_1.gasEstimateForUnprovenUnshieldBaseToken)(txidVersion, networkName, mocks_test_1.MOCK_ETH_WALLET_ADDRESS, 'mock-railgun-wallet-id', mocks_test_1.MOCK_DB_ENCRYPTION_KEY, wrappedERC20Amount, gasDetails, undefined, // feeTokenDetails
true);
const runProof = (networkName, txidVersion) => (0, tx_proof_unshield_1.generateUnshieldBaseTokenProof)(txidVersion, networkName, mocks_test_1.MOCK_ETH_WALLET_ADDRESS, 'mock-railgun-wallet-id', mocks_test_1.MOCK_DB_ENCRYPTION_KEY, wrappedERC20Amount, undefined, // broadcasterFeeERC20AmountRecipient
true, // sendWithPublicWallet
0n, // overallBatchMinGasPrice
() => { });
/** The unshield recipients the flow generated, off the stubbed dummy-proof call. */
const unshieldRecipients = () => generateDummyProofTransactionsStub.lastCall
    .args[7];
const relayAdaptIDUsed = () => generateProofTransactionsStub.lastCall.args[11];
describe('tx-unshield-base-token-fallback', () => {
    beforeEach(() => {
        sinon_1.default.stub(engine_1.RelayAdaptVersionedSmartContracts, 'getRelayAdaptContract').returns({
            address: MOCK_RELAY_ADAPT_ADDRESS,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
        });
        relayAdaptParamsStub = sinon_1.default.stub(engine_1.RelayAdaptVersionedSmartContracts, 'getRelayAdaptParamsUnshieldBaseToken').resolves('0xrelayadaptparams');
        generateUnshieldBaseTokenStub = sinon_1.default.stub(TxGenerator, 'generateUnshieldBaseToken').resolves({ data: '0xrelayadapt' });
        createActionData7702Stub = sinon_1.default.stub(UnshieldBaseToken7702, 'createUnshieldBaseTokenActionData7702').resolves({ requireSuccess: false });
        createTransaction7702Stub = sinon_1.default.stub(UnshieldBaseToken7702, 'createUnshieldBaseTokenTransaction7702').resolves({ data: '0x7702', type: 4 });
        getCurrentEphemeralAddressStub = sinon_1.default.stub(Wallets, 'getCurrentEphemeralAddress').resolves(MOCK_EPHEMERAL_ADDRESS);
        generateDummyProofTransactionsStub = sinon_1.default.stub(TxGenerator, 'generateDummyProofTransactions').resolves(mockProvedTransactions);
        generateProofTransactionsStub = sinon_1.default.stub(TxGenerator, 'generateProofTransactions').resolves({
            provedTransactions: mockProvedTransactions,
            preTransactionPOIsPerTxidLeafPerList: {},
        });
        setCachedProvedTransactionStub = sinon_1.default.stub(ProofCache, 'setCachedProvedTransaction');
    });
    afterEach(() => {
        sinon_1.default.restore();
    });
    // GAS ESTIMATE
    it('Should use the 7702 path for the gas estimate where RelayAdapt7702 is available', async () => {
        stubEstimator();
        await runGasEstimate(NETWORK_WITH_7702, engine_1.TXIDVersion.V2_PoseidonMerkle);
        expect(getCurrentEphemeralAddressStub.called).to.be.true;
        expect(createTransaction7702Stub.called).to.be.true;
        expect(generateUnshieldBaseTokenStub.called).to.be.false;
        // The unshield goes to the ephemeral EOA that the delegated code runs on.
        expect(unshieldRecipients()[0].recipientAddress).to.equal(MOCK_EPHEMERAL_ADDRESS);
    });
    it('Should fall back to the relay-adapt path for the gas estimate on a network with no RelayAdapt7702', async () => {
        stubEstimator();
        const response = await runGasEstimate(NETWORK_WITHOUT_7702, engine_1.TXIDVersion.V2_PoseidonMerkle);
        expect(response.gasEstimate).to.equal(1000000n);
        expect(generateUnshieldBaseTokenStub.called).to.be.true;
        expect(createTransaction7702Stub.called).to.be.false;
        expect(getCurrentEphemeralAddressStub.called).to.be.false;
        expect(unshieldRecipients()[0].recipientAddress).to.equal(MOCK_RELAY_ADAPT_ADDRESS);
    });
    it('Should fall back to the relay-adapt path for the gas estimate on TXID V3', async () => {
        stubEstimator();
        await runGasEstimate(NETWORK_WITH_7702, engine_1.TXIDVersion.V3_PoseidonMerkle);
        expect(generateUnshieldBaseTokenStub.called).to.be.true;
        expect(createTransaction7702Stub.called).to.be.false;
    });
    // PROOF
    it('Should use the 7702 path for the proof where RelayAdapt7702 is available', async () => {
        await runProof(NETWORK_WITH_7702, engine_1.TXIDVersion.V2_PoseidonMerkle);
        expect(createActionData7702Stub.called).to.be.true;
        expect(createTransaction7702Stub.called).to.be.true;
        expect(relayAdaptParamsStub.called).to.be.false;
        const relayAdaptID = relayAdaptIDUsed();
        expect(relayAdaptID.contract).to.equal(MOCK_EPHEMERAL_ADDRESS);
        expect(relayAdaptID.parameters).to.equal(engine_1.RelayAdapt7702Helper.getZeroAdaptParams());
        expect(setCachedProvedTransactionStub.lastCall.args[0]
            .transaction.data).to.equal('0x7702');
    });
    it('Should fall back to the relay-adapt path for the proof on a network with no RelayAdapt7702', async () => {
        await runProof(NETWORK_WITHOUT_7702, engine_1.TXIDVersion.V2_PoseidonMerkle);
        expect(createActionData7702Stub.called).to.be.false;
        expect(createTransaction7702Stub.called).to.be.false;
        expect(relayAdaptParamsStub.called).to.be.true;
        expect(generateUnshieldBaseTokenStub.called).to.be.true;
        const relayAdaptID = relayAdaptIDUsed();
        expect(relayAdaptID.contract).to.equal(MOCK_RELAY_ADAPT_ADDRESS);
        expect(relayAdaptID.parameters).to.equal('0xrelayadaptparams');
        expect(setCachedProvedTransactionStub.lastCall.args[0]
            .transaction.data).to.equal('0xrelayadapt');
    });
    it('Should fall back to the relay-adapt path for the proof on TXID V3', async () => {
        await runProof(NETWORK_WITH_7702, engine_1.TXIDVersion.V3_PoseidonMerkle);
        expect(createTransaction7702Stub.called).to.be.false;
        expect(generateUnshieldBaseTokenStub.called).to.be.true;
    });
    it('Should not throw on a network with no RelayAdapt7702, which 7702-only would have', async () => {
        stubEstimator();
        await expect(runGasEstimate(NETWORK_WITHOUT_7702, engine_1.TXIDVersion.V2_PoseidonMerkle)).to.be.fulfilled;
        await expect(runProof(NETWORK_WITHOUT_7702, engine_1.TXIDVersion.V2_PoseidonMerkle))
            .to.be.fulfilled;
    });
});
//# sourceMappingURL=tx-unshield-base-token-fallback.test.js.map