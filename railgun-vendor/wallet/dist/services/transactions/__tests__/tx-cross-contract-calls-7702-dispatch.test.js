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
const shared_models_1 = require("@railgun-community/shared-models");
const CrossContractCalls7702 = __importStar(require("../tx-cross-contract-calls-7702"));
const tx_cross_contract_calls_1 = require("../tx-cross-contract-calls");
const mocks_test_1 = require("../../../tests/mocks.test");
chai_1.default.use(chai_as_promised_1.default);
const { expect } = chai_1.default;
/** No classic relay adapt is deployed, and never will be. */
const NETWORK_7702_ONLY = shared_models_1.NetworkName.Base;
/** Carries both a classic relay adapt and a RelayAdapt7702. */
const NETWORK_WITH_BOTH = shared_models_1.NetworkName.Ethereum;
const MOCK_WALLET_ID = 'mock-wallet-id';
const mockCrossContractCalls = [
    { to: mocks_test_1.MOCK_TOKEN_ADDRESS, data: '0x0123' },
];
const mockGasEstimateResponse = {
    gasEstimate: 1000n,
};
let gasEstimate7702Stub;
let generateProof7702Stub;
const callGasEstimate = (txidVersion, networkName) => (0, tx_cross_contract_calls_1.gasEstimateForUnprovenCrossContractCalls)(txidVersion, networkName, MOCK_WALLET_ID, mocks_test_1.MOCK_DB_ENCRYPTION_KEY, mocks_test_1.MOCK_TOKEN_AMOUNTS, mocks_test_1.MOCK_NFT_AMOUNTS, mocks_test_1.MOCK_ERC20_RECIPIENTS, mocks_test_1.MOCK_NFT_AMOUNT_RECIPIENTS, mockCrossContractCalls, mocks_test_1.MOCK_TRANSACTION_GAS_DETAILS_SERIALIZED_TYPE_2, mocks_test_1.MOCK_FEE_TOKEN_DETAILS, false, // sendWithPublicWallet
undefined);
const callGenerateProof = (txidVersion, networkName) => (0, tx_cross_contract_calls_1.generateCrossContractCallsProof)(txidVersion, networkName, MOCK_WALLET_ID, mocks_test_1.MOCK_DB_ENCRYPTION_KEY, mocks_test_1.MOCK_TOKEN_AMOUNTS, mocks_test_1.MOCK_NFT_AMOUNTS, mocks_test_1.MOCK_ERC20_RECIPIENTS, mocks_test_1.MOCK_NFT_AMOUNT_RECIPIENTS, mockCrossContractCalls, undefined, // broadcasterFeeERC20AmountRecipient
false, // sendWithPublicWallet
undefined, // overallBatchMinGasPrice
undefined, // minGasLimit
() => { });
/**
 * The classic path needs a loaded engine and provider, which these specs do not set up.
 * Where the assertion is that the 7702 path was NOT taken, the classic call is expected to
 * reject; the rejection is discarded and only the stub's call count is asserted.
 */
const ignoreRejection = (promise) => promise.then(() => undefined, () => undefined);
describe('tx-cross-contract-calls-7702-dispatch', () => {
    beforeEach(() => {
        gasEstimate7702Stub = sinon_1.default.stub(CrossContractCalls7702, 'gasEstimateForUnprovenCrossContractCalls7702').resolves(mockGasEstimateResponse);
        generateProof7702Stub = sinon_1.default.stub(CrossContractCalls7702, 'generateCrossContractCallsProof7702').resolves({});
    });
    afterEach(() => {
        gasEstimate7702Stub.restore();
        generateProof7702Stub.restore();
    });
    it('Should route the gas estimate to the 7702 path on a network with no classic relay adapt', async () => {
        const response = await callGasEstimate(shared_models_1.TXIDVersion.V2_PoseidonMerkle, NETWORK_7702_ONLY);
        expect(gasEstimate7702Stub.calledOnce).to.equal(true);
        expect(response).to.deep.equal(mockGasEstimateResponse);
        // Every argument is forwarded unchanged.
        const args = gasEstimate7702Stub.getCall(0).args;
        expect(args[0]).to.equal(shared_models_1.TXIDVersion.V2_PoseidonMerkle);
        expect(args[1]).to.equal(NETWORK_7702_ONLY);
        expect(args[2]).to.equal(MOCK_WALLET_ID);
        expect(args[3]).to.equal(mocks_test_1.MOCK_DB_ENCRYPTION_KEY);
        expect(args[8]).to.deep.equal(mockCrossContractCalls);
    });
    it('Should route the proof to the 7702 path on a network with no classic relay adapt', async () => {
        await callGenerateProof(shared_models_1.TXIDVersion.V2_PoseidonMerkle, NETWORK_7702_ONLY);
        expect(generateProof7702Stub.calledOnce).to.equal(true);
        const args = generateProof7702Stub.getCall(0).args;
        expect(args[1]).to.equal(NETWORK_7702_ONLY);
        expect(args[8]).to.deep.equal(mockCrossContractCalls);
    });
    it('Should keep the classic path on a network that has both relay adapts', async () => {
        await ignoreRejection(callGasEstimate(shared_models_1.TXIDVersion.V2_PoseidonMerkle, NETWORK_WITH_BOTH));
        await ignoreRejection(callGenerateProof(shared_models_1.TXIDVersion.V2_PoseidonMerkle, NETWORK_WITH_BOTH));
        expect(gasEstimate7702Stub.notCalled).to.equal(true);
        expect(generateProof7702Stub.notCalled).to.equal(true);
    });
    it('Should keep the classic path for TXID V3, which has no 7702 route', async () => {
        await ignoreRejection(callGasEstimate(shared_models_1.TXIDVersion.V3_PoseidonMerkle, NETWORK_7702_ONLY));
        await ignoreRejection(callGenerateProof(shared_models_1.TXIDVersion.V3_PoseidonMerkle, NETWORK_7702_ONLY));
        expect(gasEstimate7702Stub.notCalled).to.equal(true);
        expect(generateProof7702Stub.notCalled).to.equal(true);
    });
});
//# sourceMappingURL=tx-cross-contract-calls-7702-dispatch.test.js.map