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
const engine_1 = require("@railgun-community/engine");
const shared_models_1 = require("@railgun-community/shared-models");
const chai_1 = __importDefault(require("chai"));
const chai_as_promised_1 = __importDefault(require("chai-as-promised"));
const sinon_1 = __importDefault(require("sinon"));
const quick_sync_events_1 = require("../../quick-sync-events");
const graphV2 = __importStar(require("../quick-sync-events-graph-v2"));
const quick_sync_events_rainder_v2_1 = require("../quick-sync-events-rainder-v2");
chai_1.default.use(chai_as_promised_1.default);
const { expect } = chai_1.default;
const BASE_INDEXER_ENDPOINT = 'https://base-indexer.railgun.org/graphql';
const BASE_CHAIN = shared_models_1.NETWORK_CONFIG[shared_models_1.NetworkName.Base].chain;
const STARTING_BLOCK = 50224711;
const SHIELD_TXID = '0xad4d7f55af51cc42801079627db689189565476b5878cdba8f8a45eedd606187';
const TRANSACT_TXID = '0x5b1f2c7a3e9d40e6a8c1b2d3e4f5061728394a5b6c7d8e9f0a1b2c3d4e5f6071';
const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const word = (byte) => `0x${byte.repeat(32)}`;
const shieldCommitment = (treePosition, hash, fee) => ({
    __typename: 'RailgunShieldCommitment',
    fee,
    encryptedBundle: [word('87'), word('84'), word('eb')],
    hash,
    preimage: {
        npk: '0x146ee01e1f7be1173caff3742ac79e16109d34c59d1230e4461126a9181abb2f',
        token: { tokenAddress: USDC, tokenSubID: '0x0', tokenType: 'ERC20' },
        value: '249375',
    },
    shieldKey: '0x62305405cf8bfb3d7cdc2db54d3ee188fde9c4a5657363d87e1fac3be5478dd1',
    treeNumber: '0',
    treePosition,
});
// Wire format served by rainder's read API: 0x-hex hashes and token sub IDs,
// millisecond timestamps, decimal-string tree positions, numeric log indexes.
const shieldBlock = {
    number: '51052256',
    timestamp: '1788893859000',
    transactions: [
        {
            hash: SHIELD_TXID,
            actions: [
                [
                    {
                        __typename: 'RailgunShield',
                        batchStartTreePosition: '0',
                        commitment: shieldCommitment('0', '0x235191db65dbf85f996846ffa89b7a533b74b7cb714958d834e246b12d20956e', null),
                    },
                    {
                        __typename: 'RailgunShield',
                        batchStartTreePosition: '0',
                        commitment: shieldCommitment('1', word('0a'), '623'),
                    },
                ],
            ],
        },
    ],
};
const transactBlock = {
    number: '51052300',
    timestamp: '1788893947000',
    transactions: [
        {
            hash: TRANSACT_TXID,
            actions: [
                [
                    {
                        __typename: 'RailgunUnshield',
                        amount: '100000',
                        eventLogIndex: 7,
                        fee: '250',
                        to: '0x1111111111111111111111111111111111111111',
                        token: {
                            tokenAddress: USDC,
                            tokenSubID: '0x0',
                            tokenType: 'ERC20',
                        },
                    },
                ],
                [
                    {
                        __typename: 'RailgunTransaction',
                        utxoBatchStartPositionOut: '2',
                        utxoTreeIn: '0',
                        nullifiers: [word('31'), word('32')],
                        commitments: [2, 3].map(treePosition => ({
                            __typename: 'RailgunTransactCommitment',
                            annotationData: '0xabcdef',
                            blindedReceiverViewingKey: word('42'),
                            blindedSenderViewingKey: word('43'),
                            ciphertext: {
                                data: [word('44'), word('45'), word('46')],
                                iv: '0x45454545454545454545454545454545',
                                tag: '0x46464646464646464646464646464646',
                            },
                            hash: word(`${treePosition}${treePosition}`),
                            memo: ['0x'],
                            treeNumber: '0',
                            treePosition: String(treePosition),
                        })),
                    },
                ],
            ],
        },
    ],
};
const page = (blocks, endCursor, hasNextPage) => new Response(JSON.stringify({
    data: {
        evmBlocksConnection: {
            edges: blocks.map(node => ({ node })),
            pageInfo: { endCursor, hasNextPage },
        },
    },
}));
const requestVariables = (fetchStub, call) => JSON.parse(fetchStub.getCall(call).args[1].body)
    .variables;
describe('quick-sync-events-rainder-v2', () => {
    let fetchStub;
    beforeEach(() => {
        fetchStub = sinon_1.default.stub(globalThis, 'fetch');
    });
    afterEach(() => {
        sinon_1.default.restore();
    });
    it('Should page through the BASE indexer and project every event family', async () => {
        fetchStub.onCall(0).resolves(page([shieldBlock], '1', true));
        fetchStub.onCall(1).resolves(page([transactBlock], '2', false));
        const events = await (0, quick_sync_events_rainder_v2_1.quickSyncEventsRainderV2)(STARTING_BLOCK);
        expect(fetchStub.callCount).to.equal(2);
        expect(fetchStub.firstCall.args[0]).to.equal(BASE_INDEXER_ENDPOINT);
        expect(requestVariables(fetchStub, 0)).to.deep.equal({
            first: 5000,
            from: '50224711',
        });
        expect(requestVariables(fetchStub, 1)).to.deep.equal({
            first: 5000,
            after: '1',
            from: '50224711',
        });
        const [shieldBatch, transactBatch] = events.commitmentEvents;
        expect(events.commitmentEvents).to.have.length(2);
        expect(shieldBatch.txid).to.equal(SHIELD_TXID.slice(2));
        expect(shieldBatch.startPosition).to.equal(0);
        expect(shieldBatch.blockNumber).to.equal(51052256);
        const [shield, shieldWithFee] = shieldBatch.commitments;
        expect(shield.commitmentType).to.equal(engine_1.CommitmentType.ShieldCommitment);
        expect(shield.hash).to.equal('235191db65dbf85f996846ffa89b7a533b74b7cb714958d834e246b12d20956e');
        expect(shield.timestamp).to.equal(1788893859);
        expect(shield.utxoTree).to.equal(0);
        expect(shield.utxoIndex).to.equal(0);
        expect(shield.preImage.value).to.equal(249375n.toString(16).padStart(32, '0'));
        expect(shield).to.not.have.property('fee');
        expect(shieldWithFee.fee).to.equal('623');
        expect(shieldWithFee.utxoIndex).to.equal(1);
        expect(transactBatch.startPosition).to.equal(2);
        const transacts = transactBatch.commitments;
        expect(transacts.map(c => c.commitmentType)).to.deep.equal([
            engine_1.CommitmentType.TransactCommitmentV2,
            engine_1.CommitmentType.TransactCommitmentV2,
        ]);
        expect(transacts.map(c => c.utxoIndex)).to.deep.equal([2, 3]);
        expect(transacts[0].hash).to.equal('22'.repeat(32));
        expect(transacts[0].timestamp).to.equal(1788893947);
        expect(transacts[0].ciphertext.memo).to.equal('0x');
        expect(transacts[0].ciphertext.annotationData).to.equal('0xabcdef');
        expect(transacts[0].ciphertext.ciphertext.iv).to.equal('45'.repeat(16));
        expect(transacts[0].ciphertext.blindedSenderViewingKey).to.equal('43'.repeat(32));
        expect(events.nullifierEvents).to.deep.equal(['31', '32'].map(byte => ({
            txid: TRANSACT_TXID.slice(2),
            nullifier: byte.repeat(32),
            treeNumber: 0,
            blockNumber: 51052300,
            spentRailgunTxid: undefined,
        })));
        expect(events.unshieldEvents).to.have.length(1);
        expect(events.unshieldEvents[0]).to.include({
            txid: TRANSACT_TXID.slice(2),
            timestamp: 1788893947,
            eventLogIndex: 7,
            toAddress: '0x1111111111111111111111111111111111111111',
            tokenAddress: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
            tokenSubID: '0',
            amount: '0x186a0',
            fee: '0xfa',
            blockNumber: 51052300,
        });
    });
    it('Should reject when the BASE indexer returns GraphQL errors', async () => {
        fetchStub.resolves(new Response(JSON.stringify({ errors: [{ message: 'boom' }] })));
        await expect((0, quick_sync_events_rainder_v2_1.quickSyncEventsRainderV2)(STARTING_BLOCK)).to.be.rejectedWith('BASE indexer returned errors: [{"message":"boom"}]');
    });
    it('Should time out a hung BASE indexer request', async () => {
        const clock = sinon_1.default.useFakeTimers({
            toFake: ['setTimeout', 'clearTimeout'],
        });
        fetchStub.returns(new Promise(() => { }));
        const sync = (0, quick_sync_events_rainder_v2_1.quickSyncEventsRainderV2)(STARTING_BLOCK);
        const assertion = expect(sync).to.be.rejectedWith('Timeout querying BASE indexer for QuickSync of RAILGUN Events');
        await clock.tickAsync(20000);
        await assertion;
    });
    it('Should route BASE V2 quick-sync to the indexer and other networks to Subsquid', async () => {
        fetchStub.resolves(page([], '', false));
        const subsquidStub = sinon_1.default
            .stub(graphV2, 'quickSyncEventsGraphV2')
            .resolves({
            commitmentEvents: [],
            unshieldEvents: [],
            nullifierEvents: [],
        });
        await (0, quick_sync_events_1.quickSyncEventsGraph)(engine_1.TXIDVersion.V2_PoseidonMerkle, BASE_CHAIN, STARTING_BLOCK);
        expect(fetchStub.calledOnceWith(BASE_INDEXER_ENDPOINT)).to.equal(true);
        expect(subsquidStub.called).to.equal(false);
        const ethereumChain = shared_models_1.NETWORK_CONFIG[shared_models_1.NetworkName.Ethereum].chain;
        await (0, quick_sync_events_1.quickSyncEventsGraph)(engine_1.TXIDVersion.V2_PoseidonMerkle, ethereumChain, STARTING_BLOCK);
        expect(subsquidStub.calledOnceWith(ethereumChain, STARTING_BLOCK)).to.equal(true);
        expect(fetchStub.callCount).to.equal(1);
    });
});
//# sourceMappingURL=quick-sync-events-rainder-v2.test.js.map