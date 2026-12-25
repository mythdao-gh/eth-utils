"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const chai_1 = __importDefault(require("chai"));
const chai_as_promised_1 = __importDefault(require("chai-as-promised"));
const sinon_1 = __importDefault(require("sinon"));
const ephemeral_key_manager_1 = require("../ephemeral-key-manager");
const ethers_1 = require("ethers");
const shared_models_1 = require("@railgun-community/shared-models");
chai_1.default.use(chai_as_promised_1.default);
const { expect } = chai_1.default;
const MOCK_ENCRYPTION_KEY = '0x1234';
const MOCK_MNEMONIC = 'test test test test test test test test test test test junk';
const MOCK_CHAIN = { type: shared_models_1.ChainType.EVM, id: 1 };
describe('ephemeral-key-manager', () => {
    let getEphemeralWalletStub;
    let getEphemeralKeyIndexStub;
    let setEphemeralKeyIndexStub;
    let incrementEphemeralKeyIndexStub;
    let setEphemeralKeyIndexIfGreaterStub;
    let getTransactionHistoryStub;
    let manager;
    beforeEach(() => {
        const railgunWallet = {
            getEphemeralWallet: async () => { },
            getEphemeralKeyIndex: async () => { },
            setEphemeralKeyIndex: async () => { },
            incrementEphemeralKeyIndex: async () => { },
            setEphemeralKeyIndexIfGreater: async () => { },
            getTransactionHistory: async () => { },
        };
        getEphemeralWalletStub = sinon_1.default.stub(railgunWallet, 'getEphemeralWallet');
        getEphemeralKeyIndexStub = sinon_1.default.stub(railgunWallet, 'getEphemeralKeyIndex');
        setEphemeralKeyIndexStub = sinon_1.default.stub(railgunWallet, 'setEphemeralKeyIndex');
        getTransactionHistoryStub = sinon_1.default.stub(railgunWallet, 'getTransactionHistory');
        // The manager ratchets through the engine's serialized index operations rather than a
        // read-then-write pair. Mirror their semantics so the specs exercise the real contract.
        incrementEphemeralKeyIndexStub = sinon_1.default.stub(railgunWallet, 'incrementEphemeralKeyIndex').callsFake(async (chainId) => {
            const nextIndex = (await railgunWallet.getEphemeralKeyIndex(chainId)) + 1;
            await railgunWallet.setEphemeralKeyIndex(chainId, nextIndex);
            return nextIndex;
        });
        setEphemeralKeyIndexIfGreaterStub = sinon_1.default.stub(railgunWallet, 'setEphemeralKeyIndexIfGreater').callsFake(async (chainId, candidateIndex) => {
            const currentIndex = await railgunWallet.getEphemeralKeyIndex(chainId);
            if (candidateIndex > currentIndex) {
                await railgunWallet.setEphemeralKeyIndex(chainId, candidateIndex);
                return candidateIndex;
            }
            return currentIndex;
        });
        manager = new ephemeral_key_manager_1.EphemeralKeyManager(railgunWallet, MOCK_ENCRYPTION_KEY);
    });
    it('Should get account at index', async () => {
        const mockWallet = ethers_1.HDNodeWallet.fromPhrase(MOCK_MNEMONIC);
        getEphemeralWalletStub.resolves(mockWallet);
        const account = await manager.getAccount(BigInt(MOCK_CHAIN.id), 0);
        expect(account.address).to.equal(mockWallet.address);
        expect(getEphemeralWalletStub.calledWith(MOCK_ENCRYPTION_KEY, BigInt(MOCK_CHAIN.id), 0)).to.be.true;
    });
    it('Should get current account', async () => {
        const mockWallet = ethers_1.HDNodeWallet.fromPhrase(MOCK_MNEMONIC);
        getEphemeralKeyIndexStub.resolves(5);
        getEphemeralWalletStub.resolves(mockWallet);
        const account = await manager.getCurrentAccount(BigInt(MOCK_CHAIN.id));
        expect(account.address).to.equal(mockWallet.address);
        expect(getEphemeralKeyIndexStub.calledWith(BigInt(MOCK_CHAIN.id))).to.be.true;
        expect(getEphemeralWalletStub.calledWith(MOCK_ENCRYPTION_KEY, BigInt(MOCK_CHAIN.id), 5)).to.be.true;
    });
    it('Should get next account and increment index', async () => {
        const mockWallet = ethers_1.HDNodeWallet.fromPhrase(MOCK_MNEMONIC);
        getEphemeralKeyIndexStub.resolves(5);
        getEphemeralWalletStub.resolves(mockWallet);
        setEphemeralKeyIndexStub.resolves();
        const account = await manager.getNextAccount(BigInt(MOCK_CHAIN.id));
        expect(account.address).to.equal(mockWallet.address);
        expect(incrementEphemeralKeyIndexStub.calledWith(BigInt(MOCK_CHAIN.id))).to.be
            .true;
        expect(setEphemeralKeyIndexStub.calledWith(BigInt(MOCK_CHAIN.id), 6)).to.be.true;
        expect(getEphemeralWalletStub.calledWith(MOCK_ENCRYPTION_KEY, BigInt(MOCK_CHAIN.id), 6)).to.be.true;
    });
    it('Should scan history and recover index', async () => {
        const mockWallet0 = ethers_1.HDNodeWallet.fromPhrase(MOCK_MNEMONIC, undefined, "m/44'/60'/0'/7702/1'/0");
        const mockWallet1 = ethers_1.HDNodeWallet.fromPhrase(MOCK_MNEMONIC, undefined, "m/44'/60'/0'/7702/1'/1");
        const mockWallet2 = ethers_1.HDNodeWallet.fromPhrase(MOCK_MNEMONIC, undefined, "m/44'/60'/0'/7702/1'/2");
        getEphemeralWalletStub.withArgs(MOCK_ENCRYPTION_KEY, BigInt(MOCK_CHAIN.id), 0).resolves(mockWallet0);
        getEphemeralWalletStub.withArgs(MOCK_ENCRYPTION_KEY, BigInt(MOCK_CHAIN.id), 1).resolves(mockWallet1);
        getEphemeralWalletStub.withArgs(MOCK_ENCRYPTION_KEY, BigInt(MOCK_CHAIN.id), 2).resolves(mockWallet2);
        // Default resolve for other calls (like gap scanning)
        getEphemeralWalletStub.resolves(mockWallet2);
        // Mock history with unshield to index 1
        getTransactionHistoryStub.resolves([
            {
                unshieldTokenAmounts: [
                    { recipientAddress: mockWallet1.address },
                ],
            },
        ]);
        getEphemeralKeyIndexStub.resolves(0); // Stored index is 0 (outdated)
        setEphemeralKeyIndexStub.resolves();
        const recoveredIndex = await manager.scanHistoryForEphemeralIndex(MOCK_CHAIN);
        expect(recoveredIndex).to.equal(2); // Should be index 1 + 1
        expect(setEphemeralKeyIndexIfGreaterStub.calledWith(BigInt(MOCK_CHAIN.id), 2)).to.be.true;
        expect(setEphemeralKeyIndexStub.calledWith(BigInt(MOCK_CHAIN.id), 2)).to.be.true;
    });
    it('Should not update index if stored is higher', async () => {
        const mockWallet0 = ethers_1.HDNodeWallet.fromPhrase(MOCK_MNEMONIC, undefined, "m/44'/60'/0'/7702/1'/0");
        const mockWalletRandom = ethers_1.HDNodeWallet.createRandom();
        getEphemeralWalletStub.resolves(mockWalletRandom); // Default for non-matching indices
        getEphemeralWalletStub.withArgs(MOCK_ENCRYPTION_KEY, BigInt(MOCK_CHAIN.id), 0).resolves(mockWallet0);
        getTransactionHistoryStub.resolves([
            {
                unshieldTokenAmounts: [
                    { recipientAddress: mockWallet0.address },
                ],
            },
        ]);
        getEphemeralKeyIndexStub.resolves(5); // Stored index is 5 (higher)
        setEphemeralKeyIndexStub.resolves();
        const recoveredIndex = await manager.scanHistoryForEphemeralIndex(MOCK_CHAIN);
        // The scan proposes index 0 + 1 = 1, which does not beat the stored 5, so the stored
        // index is kept and returned.
        expect(setEphemeralKeyIndexIfGreaterStub.calledWith(BigInt(MOCK_CHAIN.id), 1)).to.be.true;
        expect(recoveredIndex).to.equal(5);
        expect(setEphemeralKeyIndexStub.called).to.be.false; // Should not update
    });
});
//# sourceMappingURL=ephemeral-key-manager.test.js.map