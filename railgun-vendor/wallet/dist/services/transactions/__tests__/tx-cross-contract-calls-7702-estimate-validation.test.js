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
const BroadcasterFeeEstimator = __importStar(require("../tx-gas-broadcaster-fee-estimator"));
const tx_cross_contract_calls_7702_1 = require("../tx-cross-contract-calls-7702");
const utils_1 = require("../../../utils");
const mocks_test_1 = require("../../../tests/mocks.test");
chai_1.default.use(chai_as_promised_1.default);
const { expect } = chai_1.default;
const TEST_NETWORK_NAME = shared_models_1.NetworkName.Hardhat;
const txidVersion = engine_1.TXIDVersion.V2_PoseidonMerkle;
const SDK_DEFAULT_GAS_FLOOR = engine_1.MINIMUM_RELAY_ADAPT_CROSS_CONTRACT_CALLS_GAS_LIMIT_V2;
/** Well below the SDK default, the way the downstream apps currently call in. */
const CALLER_MIN_GAS_LIMIT = 100000n;
const relayAdapt7702Interface = engine_1.RelayAdapt7702__factory.createInterface();
/** `adaptImplementation()` — the delegation probe the validation makes. */
const DELEGATION_PROBE_CALLDATA = relayAdapt7702Interface.encodeFunctionData('adaptImplementation');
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
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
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
const mockCrossContractCalls = [
    {
        to: mocks_test_1.MOCK_ETH_WALLET_ADDRESS,
        data: '0x0789',
        value: 0n,
    },
];
const mockUnshieldERC20Amounts = [mocks_test_1.MOCK_TOKEN_AMOUNTS[0]];
const gasDetails = {
    evmGasType: shared_models_1.EVMGasType.Type4,
    gasEstimate: 0n,
    maxFeePerGas: BigInt('0x1000'),
    maxPriorityFeePerGas: 0n,
};
/**
 * Revert data for `CallFailed(callIndex, revertReason)`, exactly as the RelayAdapt7702
 * delegate emits it. Only the delegated code can produce this, which is why decoding it is
 * itself proof that the node applied the authorizationList.
 */
const callFailedRevertData = (callIndex, reason) => {
    const encodedString = ethers_1.AbiCoder.defaultAbiCoder().encode(['string'], [reason]);
    return relayAdapt7702Interface.encodeErrorResult('CallFailed', [
        BigInt(callIndex),
        `0x08c379a0${encodedString.slice(2)}`,
    ]);
};
const revertWith = (data) => {
    const err = new Error('execution reverted');
    err.data = data;
    return err;
};
const isDelegationProbe = (tx) => tx.data === DELEGATION_PROBE_CALLDATA;
let providerCallStub;
let fallbackProviderStub;
let estimatorStub;
let sign7702RequestStub;
let ephemeralAddressStub;
let getActionDataSpy;
let logMessages = [];
let errorMessages = [];
/**
 * Stands in for the whole provider bootstrap. Every RPC the validation makes goes through
 * `getFallbackProviderForNetwork`, so replacing it is enough to run this file with no node,
 * no engine and nothing listening on :8545.
 */
const stubProviderCalls = (handler) => {
    providerCallStub = sinon_1.default.stub().callsFake(handler);
    fallbackProviderStub = sinon_1.default.stub(Providers, 'getFallbackProviderForNetwork').returns({
        call: providerCallStub,
    });
};
/** Replaces the iterative broadcaster-fee estimator with a fixed gas estimate. */
const stubEstimator = (gasEstimate) => {
    estimatorStub = sinon_1.default.stub(BroadcasterFeeEstimator, 'gasEstimateResponseDummyProofIterativeBroadcasterFee').callsFake(async (_generateDummyTransactions, generateTransaction) => {
        // The real estimator builds the transaction it estimates; build it here too, so the
        // action data the caller would submit is produced by the code under test.
        await generateTransaction([MOCK_TRANSACTION_STRUCT_V2]);
        return { gasEstimate };
    });
};
const runGasEstimate = (minGasLimit) => (0, tx_cross_contract_calls_7702_1.gasEstimateForUnprovenCrossContractCalls7702)(txidVersion, TEST_NETWORK_NAME, 'mock-railgun-wallet-id', mocks_test_1.MOCK_DB_ENCRYPTION_KEY, mockUnshieldERC20Amounts, [], // unshieldNFTAmounts
[], // shieldERC20Recipients
[], // shieldNFTRecipients
mockCrossContractCalls, gasDetails, undefined, // feeTokenDetails
true, // sendWithPublicWallet
minGasLimit);
const outcomeLine = () => {
    const line = logMessages.find(msg => msg.startsWith('7702 gas-estimate validation:'));
    if (line == null) {
        throw new Error(`Expected a 7702 gas-estimate validation outcome line. Got: ${logMessages.join(' | ')}`);
    }
    return line;
};
describe('tx-cross-contract-calls-7702-estimate-validation', () => {
    before(() => {
        sign7702RequestStub = sinon_1.default.stub(Wallets, 'sign7702Request').resolves({
            authorization: {
                chainId: 31337n,
                address: shared_models_1.NETWORK_CONFIG[TEST_NETWORK_NAME].relayAdapt7702Contract,
                nonce: 0n,
                signature: ethers_1.Signature.from({
                    r: '0x0000000000000000000000000000000000000000000000000000000000000001',
                    s: '0x0000000000000000000000000000000000000000000000000000000000000002',
                    yParity: 0,
                }),
            },
            signature: `0x${'00'.repeat(65)}`,
            executionDetails: {
                executionType: engine_1.RelayAdapt7702ExecutionType.ExecuteWithNonce,
                executeNonce: 0n,
            },
        });
        ephemeralAddressStub = sinon_1.default.stub(Wallets, 'getCurrentEphemeralAddress').resolves(mocks_test_1.MOCK_ETH_WALLET_ADDRESS);
    });
    beforeEach(() => {
        logMessages = [];
        errorMessages = [];
        (0, utils_1.setLoggers)(msg => logMessages.push(msg), err => errorMessages.push(err instanceof Error ? err.message : err));
        getActionDataSpy = sinon_1.default.spy(engine_1.RelayAdapt7702Helper, 'getActionData');
    });
    afterEach(() => {
        (0, utils_1.setLoggers)(undefined, undefined);
        getActionDataSpy?.restore();
        providerCallStub = undefined;
        fallbackProviderStub?.restore();
        estimatorStub?.restore();
    });
    after(() => {
        sign7702RequestStub?.restore();
        ephemeralAddressStub?.restore();
    });
    it('Should raise an undersized estimate to the gas that actually works', async () => {
        const estimate = 4000000n;
        stubEstimator(estimate);
        stubProviderCalls(async (tx) => {
            if (isDelegationProbe(tx)) {
                throw new Error('Delegation probe should not run after a CallFailed');
            }
            if (BigInt(tx.gasLimit ?? 0n) >= estimate * 2n) {
                return '0x';
            }
            throw revertWith(callFailedRevertData(0, 'out of gas'));
        });
        const response = await runGasEstimate(SDK_DEFAULT_GAS_FLOOR);
        expect(response.gasEstimate).to.equal(estimate * 2n);
        expect(outcomeLine()).to.contain('raised x2');
    });
    it('Should reach the SDK default when the geometric ladder tops out below it', async () => {
        // 2/4/8 x 200_000 is 1.6M at the top, all under the 3.2M default. Without a rung at the
        // default itself this batch reports cannot-succeed and keeps the caller's 200_000.
        const estimate = 200000n;
        stubEstimator(estimate);
        stubProviderCalls(async (tx) => {
            if (isDelegationProbe(tx)) {
                throw new Error('Delegation probe should not run after a CallFailed');
            }
            if (BigInt(tx.gasLimit ?? 0n) >= SDK_DEFAULT_GAS_FLOOR) {
                return '0x';
            }
            throw revertWith(callFailedRevertData(0, 'out of gas'));
        });
        const response = await runGasEstimate(CALLER_MIN_GAS_LIMIT);
        expect(response.gasEstimate).to.equal(SDK_DEFAULT_GAS_FLOOR);
        expect(outcomeLine()).to.contain('raised to the SDK default');
        // The estimate, then x2, x4, x8, then the default.
        expect(providerCallStub.callCount).to.equal(5);
    });
    it('Should still report cannot-succeed when even the SDK default fails', async () => {
        const estimate = 200000n;
        stubEstimator(estimate);
        stubProviderCalls(async () => {
            throw revertWith(callFailedRevertData(1, 'ERC20: insufficient allowance'));
        });
        const response = await runGasEstimate(CALLER_MIN_GAS_LIMIT);
        expect(response.gasEstimate).to.equal(estimate);
        expect(outcomeLine()).to.contain('cannot-succeed');
        expect(providerCallStub.callCount).to.equal(5);
    });
    it('Should leave the estimate alone and report the decoded index when the batch cannot succeed', async () => {
        const estimate = 4000000n;
        stubEstimator(estimate);
        stubProviderCalls(async (tx) => {
            if (isDelegationProbe(tx)) {
                throw new Error('Delegation probe should not run after a CallFailed');
            }
            throw revertWith(callFailedRevertData(2, 'ERC20: transfer amount exceeds balance'));
        });
        const response = await runGasEstimate(SDK_DEFAULT_GAS_FLOOR);
        expect(response.gasEstimate).to.equal(estimate);
        expect(outcomeLine()).to.contain('cannot-succeed');
        const report = errorMessages.find(msg => msg.includes('fails at every gas'));
        expect(report).to.be.a('string');
        expect(report).to.contain('7702 batch call 2');
        expect(report).to.contain('ERC20: transfer amount exceeds balance');
    });
    it('Should fail open to the SDK default floor when the revert is not CallFailed', async () => {
        const estimate = 200000n;
        stubEstimator(estimate);
        stubProviderCalls(async () => {
            throw revertWith('0xdeadbeef');
        });
        const response = await runGasEstimate(CALLER_MIN_GAS_LIMIT);
        expect(response.gasEstimate).to.equal(SDK_DEFAULT_GAS_FLOOR);
        expect(outcomeLine()).to.contain('inconclusive:probe-failed');
    });
    it('Should report inconclusive and apply the floor when the provider ignores authorizationList', async () => {
        const estimate = 200000n;
        stubEstimator(estimate);
        // A node that drops `authorizationList` simulates a code-less EOA: empty return, no revert.
        stubProviderCalls(async () => '0x');
        const response = await runGasEstimate(CALLER_MIN_GAS_LIMIT);
        expect(response.gasEstimate).to.equal(SDK_DEFAULT_GAS_FLOOR);
        expect(outcomeLine()).to.contain('inconclusive:delegation-not-applied');
        // The batch probe, then the delegation probe that catches the silent pass.
        expect(providerCallStub.callCount).to.equal(2);
        expect(isDelegationProbe(providerCallStub.secondCall.args[0])).to.be.true;
    });
    it('Should treat a confirmed delegation with no failing call as validated', async () => {
        const estimate = 4000000n;
        stubEstimator(estimate);
        stubProviderCalls(async (tx) => isDelegationProbe(tx)
            ? ethers_1.AbiCoder.defaultAbiCoder().encode(['address'], [shared_models_1.NETWORK_CONFIG[TEST_NETWORK_NAME].relayAdapt7702Contract])
            : '0x');
        const response = await runGasEstimate(CALLER_MIN_GAS_LIMIT);
        // Validated, so the caller's own floor is respected and nothing is raised.
        expect(response.gasEstimate).to.equal(estimate);
        expect(outcomeLine()).to.contain('ok');
    });
    it('Should stop escalating above the probe gas ceiling', async () => {
        const estimate = 20000000n;
        stubEstimator(estimate);
        stubProviderCalls(async () => {
            throw revertWith(callFailedRevertData(0, 'out of gas'));
        });
        const response = await runGasEstimate(SDK_DEFAULT_GAS_FLOOR);
        // 20M x2 is past the 30M ceiling, so no escalated probe is attempted at all.
        expect(providerCallStub.callCount).to.equal(1);
        expect(response.gasEstimate).to.equal(estimate);
        expect(outcomeLine()).to.contain('cannot-succeed');
    });
    it('Should keep requireSuccess false on the action data the caller submits', async () => {
        stubEstimator(4000000n);
        stubProviderCalls(async () => '0x');
        await runGasEstimate(SDK_DEFAULT_GAS_FLOOR);
        const requireSuccessArgs = getActionDataSpy.args.map(args => args[0]);
        // First: the transaction the caller gets. Then the local probe, which is never submitted.
        expect(requireSuccessArgs[0]).to.equal(false);
        expect(requireSuccessArgs.filter(requireSuccess => requireSuccess)).to.have.length(1);
    });
});
//# sourceMappingURL=tx-cross-contract-calls-7702-estimate-validation.test.js.map