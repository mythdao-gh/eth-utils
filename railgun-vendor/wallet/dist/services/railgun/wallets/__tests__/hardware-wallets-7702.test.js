"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const chai_1 = __importDefault(require("chai"));
const chai_as_promised_1 = __importDefault(require("chai-as-promised"));
const sinon_1 = __importDefault(require("sinon"));
const ethers_1 = require("ethers");
const engine_1 = require("@railgun-community/engine");
const shared_models_1 = require("@railgun-community/shared-models");
const setup_test_1 = require("../../../../tests/setup.test");
const mocks_test_1 = require("../../../../tests/mocks.test");
const helper_test_1 = require("../../../../tests/helper.test");
const wallets_1 = require("../wallets");
const hardware_wallets_1 = require("../hardware-wallets");
const engine_2 = require("../../core/engine");
const proof_cache_1 = require("../../../transactions/proof-cache");
const tx_cross_contract_calls_7702_1 = require("../../../transactions/tx-cross-contract-calls-7702");
const tx_cross_contract_calls_1 = require("../../../transactions/tx-cross-contract-calls");
chai_1.default.use(chai_as_promised_1.default);
const { expect } = chai_1.default;
const TEST_NETWORK_NAME = shared_models_1.NetworkName.Hardhat;
const TEST_CHAIN_ID = BigInt(shared_models_1.NETWORK_CONFIG[TEST_NETWORK_NAME].chain.id);
const RELAY_ADAPT_7702_CONTRACT = shared_models_1.NETWORK_CONFIG[TEST_NETWORK_NAME].relayAdapt7702Contract;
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
const connector = {
    sign: async () => ({ R8: [1n, 2n], S: 3n }),
};
/** The EOA the device derives for a request: m/7702'/1984'/account'/chainId'/index'. */
const deviceKeyFor = (request) => ethers_1.HDNodeWallet.fromPhrase(mocks_test_1.MOCK_MNEMONIC, undefined, `m/7702'/1984'/${request.railgunAccountIndex ?? 0}'/${request.chainId}'/${request.ephemeralIndex}'`);
const deviceAddressAt = (ephemeralIndex) => deviceKeyFor({ railgunAccountIndex: 2, chainId: TEST_CHAIN_ID, ephemeralIndex }).address.toLowerCase();
/**
 * Mirrors ledger-client's createRailgun7702SignerProvider: lowercase addresses, and the
 * authorization signature as plain `{ yParity, r, s }` parts rather than an ethers Signature.
 */
const createDeviceProvider = (requests) => ({
    getPathSuffix: (index) => `${String(index)}'`,
    getDBPathSuffix: () => ['ledger'],
    getSigner: async (request) => {
        requests.push(request);
        const key = deviceKeyFor(request);
        return {
            address: key.address.toLowerCase(),
            populateAuthorization: async (authorizationRequest) => authorizationRequest,
            authorize: async (authorizationRequest) => {
                if (authorizationRequest.chainId == null || authorizationRequest.nonce == null) {
                    throw new Error('device requires chainId and nonce');
                }
                const { address, chainId, nonce, signature } = await key.authorize({
                    address: authorizationRequest.address,
                    chainId: BigInt(authorizationRequest.chainId),
                    nonce: BigInt(authorizationRequest.nonce),
                });
                return {
                    address: address.toLowerCase(),
                    chainId,
                    nonce,
                    signature: { yParity: signature.yParity, r: signature.r, s: signature.s },
                };
            },
            signTypedData: (domain, types, value) => key.signTypedData(domain, types, value),
        };
    },
});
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
        adaptContract: RELAY_ADAPT_7702_CONTRACT,
        adaptParams: '0x0000000000000000000000000000000000000000000000000000000000000000',
        commitmentCiphertext: mocks_test_1.MOCK_BOUND_PARAMS_V2
            .commitmentCiphertext,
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
const stubs = [];
describe('hardware-wallets 7702', () => {
    let shareableViewingKey;
    let mnemonicWalletID;
    let broadcasterFeeERC20AmountRecipient;
    before(async function setUpEngine() {
        this.timeout(30000);
        stubs.push(sinon_1.default.stub(engine_1.RailgunVersionedSmartContracts, 'fees').resolves({ shield: 0n, unshield: 0n }), sinon_1.default.stub(engine_1.RailgunEngine.prototype, 'loadNetwork').resolves(), sinon_1.default.stub(engine_1.RailgunEngine.prototype, 'scanContractHistory').resolves(), 
        // Execution details and the authorization nonce read the ephemeral EOA's on-chain state.
        sinon_1.default.stub(ethers_1.FallbackProvider.prototype, 'getTransactionCount').resolves(0), sinon_1.default.stub(ethers_1.FallbackProvider.prototype, 'getCode').resolves('0x'));
        await (0, setup_test_1.initTestEngine)();
        await (0, setup_test_1.initTestEngineNetworks)(TEST_NETWORK_NAME, MOCK_FALLBACK_PROVIDER_JSON_CONFIG_HARDHAT);
        const walletInfo = await (0, wallets_1.createRailgunWallet)(mocks_test_1.MOCK_DB_ENCRYPTION_KEY, mocks_test_1.MOCK_MNEMONIC, undefined);
        if (!(0, shared_models_1.isDefined)(walletInfo)) {
            throw new Error('Could not create railgun wallet');
        }
        mnemonicWalletID = walletInfo.id;
        shareableViewingKey = (0, wallets_1.fullWalletForID)(walletInfo.id).generateShareableViewingKey();
        broadcasterFeeERC20AmountRecipient = {
            ...mocks_test_1.MOCK_TOKEN_AMOUNTS[0],
            recipientAddress: walletInfo.railgunAddress,
        };
    });
    after(async function closeEngine() {
        this.timeout(30000);
        await (0, setup_test_1.closeTestEngine)();
        for (const stub of stubs) {
            stub.restore();
        }
    });
    const createHardwareWallet = async (railgunAccountIndex) => {
        const { id } = await (0, hardware_wallets_1.createHardwareRailgunWallet)(mocks_test_1.MOCK_DB_ENCRYPTION_KEY, shareableViewingKey, undefined, connector, railgunAccountIndex);
        return id;
    };
    it('requires a device account index when the wallet is first created', async () => {
        const otherWalletInfo = await (0, wallets_1.createRailgunWallet)(mocks_test_1.MOCK_DB_ENCRYPTION_KEY, mocks_test_1.MOCK_MNEMONIC_2, undefined);
        const neverStoredViewingKey = (0, wallets_1.fullWalletForID)(otherWalletInfo.id).generateShareableViewingKey();
        await expect((0, hardware_wallets_1.createHardwareRailgunWallet)(mocks_test_1.MOCK_DB_ENCRYPTION_KEY, neverStoredViewingKey, undefined, connector)).to.be.rejectedWith(/railgunAccountIndex is required/);
    });
    it('fails with the hardware error until a provider is attached', async () => {
        const id = await createHardwareWallet(2);
        await expect((0, wallets_1.getCurrentEphemeralAddress)(id, mocks_test_1.MOCK_DB_ENCRYPTION_KEY, TEST_NETWORK_NAME)).to.be.rejectedWith(/setEphemeralSignerProvider/);
    });
    const currentIndex = (id) => (0, hardware_wallets_1.hardwareWalletForID)(id).getEphemeralKeyIndex(TEST_CHAIN_ID);
    it('resolves the ephemeral address on the device account, before and after a reload', async () => {
        const id = await createHardwareWallet(2);
        const requests = [];
        (0, hardware_wallets_1.setHardwareWalletEphemeralSignerProvider)(id, createDeviceProvider(requests));
        const index = await currentIndex(id);
        const address = await (0, wallets_1.getCurrentEphemeralAddress)(id, mocks_test_1.MOCK_DB_ENCRYPTION_KEY, TEST_NETWORK_NAME);
        (0, engine_2.getEngine)().unloadWallet(id);
        await (0, hardware_wallets_1.loadHardwareRailgunWallet)(mocks_test_1.MOCK_DB_ENCRYPTION_KEY, id, connector);
        (0, hardware_wallets_1.setHardwareWalletEphemeralSignerProvider)(id, createDeviceProvider(requests));
        const reloadedAddress = await (0, wallets_1.getCurrentEphemeralAddress)(id, mocks_test_1.MOCK_DB_ENCRYPTION_KEY, TEST_NETWORK_NAME);
        const expected = deviceAddressAt(index);
        expect(address).to.equal(expected);
        expect(reloadedAddress).to.equal(expected);
        expect(requests.map((request) => request.railgunAccountIndex)).to.deep.equal([2, 2]);
    });
    it('signs a 7702 request with device-shaped signatures', async () => {
        const id = await createHardwareWallet(2);
        (0, hardware_wallets_1.setHardwareWalletEphemeralSignerProvider)(id, createDeviceProvider([]));
        const ephemeralAddress = await (0, wallets_1.getCurrentEphemeralAddress)(id, mocks_test_1.MOCK_DB_ENCRYPTION_KEY, TEST_NETWORK_NAME);
        const { authorization, signature } = await (0, wallets_1.sign7702Request)(id, mocks_test_1.MOCK_DB_ENCRYPTION_KEY, TEST_NETWORK_NAME, RELAY_ADAPT_7702_CONTRACT, TEST_CHAIN_ID, [], { requireSuccess: true, minGasLimit: 0n, calls: [] });
        expect(authorization.signature).to.be.instanceOf(ethers_1.Signature);
        expect(authorization.address.toLowerCase()).to.equal(RELAY_ADAPT_7702_CONTRACT.toLowerCase());
        expect((0, ethers_1.verifyAuthorization)(authorization, authorization.signature).toLowerCase()).to.equal(ephemeralAddress);
        expect(signature).to.match(/^0x[0-9a-f]{130}$/);
    });
    it('builds a clear-sign cross-contract 7702 transaction whose authority is the device EOA', async () => {
        const id = await createHardwareWallet(2);
        (0, hardware_wallets_1.setHardwareWalletClearSignEnabled)(id, true);
        (0, hardware_wallets_1.setHardwareWalletEphemeralSignerProvider)(id, createDeviceProvider([]));
        const ephemeralAddress = await (0, wallets_1.getCurrentEphemeralAddress)(id, mocks_test_1.MOCK_DB_ENCRYPTION_KEY, TEST_NETWORK_NAME);
        const crossContractCalls = [
            { to: mocks_test_1.MOCK_TOKEN_AMOUNTS[0].tokenAddress, data: '0x0789', value: 0n },
        ];
        const gasDetails = {
            evmGasType: shared_models_1.EVMGasType.Type4,
            gasEstimate: 2000n,
            maxFeePerGas: 0x1000n,
            maxPriorityFeePerGas: 0n,
        };
        const generateStub = sinon_1.default.stub(engine_1.TransactionBatch.prototype, 'generateTransactions').resolves({
            provedTransactions: [MOCK_TRANSACTION_STRUCT_V2],
            preTransactionPOIsPerTxidLeafPerList: {},
        });
        const dummyStub = sinon_1.default.stub(engine_1.TransactionBatch.prototype, 'generateDummyTransactions').resolves([
            MOCK_TRANSACTION_STRUCT_V2,
        ]);
        const unshieldSpy = sinon_1.default.spy(engine_1.TransactionBatch.prototype, 'addUnshieldData');
        const estimateStub = sinon_1.default.stub(ethers_1.FallbackProvider.prototype, 'estimateGas').resolves(200n);
        try {
            (0, proof_cache_1.setCachedProvedTransaction)(undefined);
            await (0, tx_cross_contract_calls_7702_1.generateCrossContractCallsProof7702)((0, helper_test_1.getTestTXIDVersion)(), TEST_NETWORK_NAME, id, mocks_test_1.MOCK_DB_ENCRYPTION_KEY, [mocks_test_1.MOCK_TOKEN_AMOUNTS[0]], [], [], [], crossContractCalls, broadcasterFeeERC20AmountRecipient, false, // sendWithPublicWallet
            0x1000n, // overallBatchMinGasPrice
            engine_1.MINIMUM_RELAY_ADAPT_CROSS_CONTRACT_CALLS_GAS_LIMIT_V2, () => { });
            const { transaction } = await (0, tx_cross_contract_calls_1.populateProvedCrossContractCalls)((0, helper_test_1.getTestTXIDVersion)(), TEST_NETWORK_NAME, id, [mocks_test_1.MOCK_TOKEN_AMOUNTS[0]], [], [], [], crossContractCalls, broadcasterFeeERC20AmountRecipient, false, // sendWithPublicWallet
            0x1000n, gasDetails);
            expect(unshieldSpy.called).to.equal(true);
            for (const [unshield] of unshieldSpy.args) {
                expect(unshield.toAddress).to.equal(ephemeralAddress);
            }
            expect(transaction.type).to.equal(4);
            expect(transaction.to).to.equal(ephemeralAddress);
            const [authorization] = transaction.authorizationList ?? [];
            expect(authorization.address.toLowerCase()).to.equal(RELAY_ADAPT_7702_CONTRACT.toLowerCase());
            expect((0, ethers_1.verifyAuthorization)(authorization, authorization.signature).toLowerCase()).to.equal(ephemeralAddress);
        }
        finally {
            generateStub.restore();
            dummyStub.restore();
            unshieldSpy.restore();
            estimateStub.restore();
        }
    }).timeout(20000);
    it('ratchets a hardware wallet to the next device EOA', async () => {
        const id = await createHardwareWallet(2);
        const requests = [];
        (0, hardware_wallets_1.setHardwareWalletEphemeralSignerProvider)(id, createDeviceProvider(requests));
        const index = await currentIndex(id);
        const before = await (0, wallets_1.getCurrentEphemeralAddress)(id, mocks_test_1.MOCK_DB_ENCRYPTION_KEY, TEST_NETWORK_NAME);
        await (0, wallets_1.ratchetEphemeralAddress)(id, TEST_NETWORK_NAME);
        const after = await (0, wallets_1.getCurrentEphemeralAddress)(id, mocks_test_1.MOCK_DB_ENCRYPTION_KEY, TEST_NETWORK_NAME);
        expect(before).to.equal(deviceAddressAt(index));
        expect(after).to.equal(deviceAddressAt(index + 1));
        expect(requests.map((request) => request.ephemeralIndex)).to.deep.equal([index, index + 1]);
    });
    it('refuses to sign for a ratchet that happened after the transaction was built', async () => {
        const id = await createHardwareWallet(2);
        (0, hardware_wallets_1.setHardwareWalletEphemeralSignerProvider)(id, createDeviceProvider([]));
        const builtFor = await (0, wallets_1.getCurrentEphemeralAddress)(id, mocks_test_1.MOCK_DB_ENCRYPTION_KEY, TEST_NETWORK_NAME);
        await (0, wallets_1.ratchetEphemeralAddress)(id, TEST_NETWORK_NAME);
        await expect((0, wallets_1.sign7702Request)(id, mocks_test_1.MOCK_DB_ENCRYPTION_KEY, TEST_NETWORK_NAME, RELAY_ADAPT_7702_CONTRACT, TEST_CHAIN_ID, [], { requireSuccess: true, minGasLimit: 0n, calls: [] }, undefined, // mnemonicPassword
        builtFor)).to.be.rejectedWith('Ephemeral signer mismatch');
    });
    it('refuses to attach a device provider to a software wallet', () => {
        expect(() => (0, hardware_wallets_1.setHardwareWalletEphemeralSignerProvider)(mnemonicWalletID, createDeviceProvider([]))).to.throw('Can only load hardware wallets.');
    });
});
//# sourceMappingURL=hardware-wallets-7702.test.js.map