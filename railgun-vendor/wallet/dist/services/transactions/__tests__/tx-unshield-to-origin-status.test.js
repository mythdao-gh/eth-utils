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
const Wallets = __importStar(require("../../railgun/wallets/wallets"));
const poi_required_1 = require("../../poi/poi-required");
const StatusModule = __importStar(require("../tx-unshield-to-origin-status"));
const tx_unshield_to_origin_status_1 = require("../tx-unshield-to-origin-status");
const tx_generator_1 = require("../tx-generator");
const tx_unshield_to_origin_ownership_1 = require("../tx-unshield-to-origin-ownership");
chai_1.default.use(chai_as_promised_1.default);
const { expect } = chai_1.default;
const NETWORK = shared_models_1.NetworkName.Ethereum;
const TXID_VERSION = shared_models_1.TXIDVersion.V2_PoseidonMerkle;
const WALLET_ID = 'mock-railgun-wallet-id';
const SHIELD_TXID = `0x${'ab'.repeat(32)}`;
const TOKEN = `0x${'12'.repeat(20)}`;
const RECIPIENT = `0x${'34'.repeat(20)}`;
const OTHER_RECIPIENT = `0x${'56'.repeat(20)}`;
const OTHER_TXID = `0x${'cd'.repeat(32)}`;
/** The wallet's notes; each carries the POI bucket the stubbed `POI.getBalanceBucket` reports. */
let notes;
let poiRequired;
let refresh;
const txo = ({ txid = SHIELD_TXID, commitmentType = engine_1.CommitmentType.ShieldCommitment, spent = false, bucket = engine_1.WalletBalanceBucket.ShieldPending, }) => ({
    txid,
    commitmentType,
    spendtxid: spent ? OTHER_TXID : false,
    bucket,
});
const status = () => (0, tx_unshield_to_origin_status_1.getUnshieldToOriginStatus)(TXID_VERSION, NETWORK, WALLET_ID, SHIELD_TXID);
describe('tx-unshield-to-origin-status', () => {
    beforeEach(() => {
        notes = [];
        poiRequired = true;
        refresh = sinon_1.default.stub().resolves();
        sinon_1.default.stub(poi_required_1.POIRequired, 'isRequiredForNetwork').callsFake(async () => poiRequired);
        sinon_1.default.stub(Wallets, 'walletForID').returns({
            refreshReceivePOIsAllTXOs: refresh,
            TXOs: async () => notes.map(txo),
        });
        sinon_1.default.stub(engine_1.POI, 'getBalanceBucket').callsFake((note) => note.bucket);
    });
    afterEach(() => {
        sinon_1.default.restore();
    });
    it('Should report a shield waiting for its Private POI as pending, refreshing POIs first', async () => {
        notes = [{}, {}];
        expect(await status()).to.equal(tx_unshield_to_origin_status_1.UnshieldToOriginStatus.Pending);
        expect(refresh.calledOnce).to.equal(true);
    });
    it('Should report a shield with any blocked note as blocked', async () => {
        notes = [{}, { bucket: engine_1.WalletBalanceBucket.ShieldBlocked }];
        expect(await status()).to.equal(tx_unshield_to_origin_status_1.UnshieldToOriginStatus.Blocked);
    });
    it('Should report a shield as valid once any of its notes is spendable', async () => {
        // Unshield-to-origin spends every unspent note of the shield, so one spendable note rules it out.
        notes = [{}, { bucket: engine_1.WalletBalanceBucket.Spendable }];
        expect(await status()).to.equal(tx_unshield_to_origin_status_1.UnshieldToOriginStatus.Valid);
    });
    it('Should ignore spent notes when the shield still has pending ones', async () => {
        notes = [{ spent: true, bucket: engine_1.WalletBalanceBucket.Spent }, {}];
        expect(await status()).to.equal(tx_unshield_to_origin_status_1.UnshieldToOriginStatus.Pending);
    });
    it('Should report a shield whose notes are all spent as spent', async () => {
        notes = [{ spent: true, bucket: engine_1.WalletBalanceBucket.Spent }];
        expect(await status()).to.equal(tx_unshield_to_origin_status_1.UnshieldToOriginStatus.Spent);
    });
    it('Should report none for a shield that created no notes for the wallet', async () => {
        // A note from another transaction, and a transact note from the shield transaction itself.
        notes = [
            { txid: OTHER_TXID },
            { commitmentType: engine_1.CommitmentType.TransactCommitmentV2 },
        ];
        expect(await status()).to.equal(tx_unshield_to_origin_status_1.UnshieldToOriginStatus.None);
    });
    it('Should match the shield txid whatever its formatting', async () => {
        notes = [{ txid: SHIELD_TXID.slice(2).toUpperCase() }];
        expect(await status()).to.equal(tx_unshield_to_origin_status_1.UnshieldToOriginStatus.Pending);
    });
    it('Should read legacy shield notes', async () => {
        notes = [{ commitmentType: engine_1.CommitmentType.LegacyGeneratedCommitment }];
        expect(await status()).to.equal(tx_unshield_to_origin_status_1.UnshieldToOriginStatus.Pending);
    });
    it('Should report valid, without refreshing, where Private POI is not required', async () => {
        poiRequired = false;
        notes = [{}];
        expect(await status()).to.equal(tx_unshield_to_origin_status_1.UnshieldToOriginStatus.Valid);
        expect(refresh.called).to.equal(false);
    });
    it('Should fail rather than use the statuses the wallet holds when the refresh fails', async () => {
        // The held statuses may be stale: a shield whose notes have since become spendable must not
        // pass as pending.
        refresh.rejects(new Error('POI node unreachable'));
        notes = [{ bucket: engine_1.WalletBalanceBucket.ShieldBlocked }];
        await expect(status()).to.eventually.be.rejectedWith(/Could not refresh the Private POI statuses .* POI node unreachable/);
        await expect((0, tx_unshield_to_origin_status_1.assertUnshieldToOriginAvailable)(TXID_VERSION, NETWORK, WALLET_ID, SHIELD_TXID)).to.eventually.be.rejectedWith(/Could not refresh the Private POI statuses/);
    });
    it('Should allow unshield-to-origin only for a pending or blocked shield', async () => {
        const assert = () => (0, tx_unshield_to_origin_status_1.assertUnshieldToOriginAvailable)(TXID_VERSION, NETWORK, WALLET_ID, SHIELD_TXID);
        notes = [{}];
        await assert();
        notes = [{ bucket: engine_1.WalletBalanceBucket.ShieldBlocked }];
        await assert();
        for (const [walletNotes, expected] of [
            [[{ bucket: engine_1.WalletBalanceBucket.Spendable }], tx_unshield_to_origin_status_1.UnshieldToOriginStatus.Valid],
            [[{ spent: true }], tx_unshield_to_origin_status_1.UnshieldToOriginStatus.Spent],
            [[], tx_unshield_to_origin_status_1.UnshieldToOriginStatus.None],
        ]) {
            notes = walletNotes;
            // eslint-disable-next-line no-await-in-loop
            const err = await assert().catch((e) => e);
            expect(err).to.be.instanceOf(tx_unshield_to_origin_status_1.UnshieldToOriginUnavailableError);
            expect(err.status).to.equal(expected);
        }
    });
    describe('proof generation', () => {
        // Recipients as the resolver returns them for this wallet and shield.
        const resolved = (shieldTxid = SHIELD_TXID) => {
            const erc20 = [
                { tokenAddress: TOKEN, amount: 1n, recipientAddress: RECIPIENT },
            ];
            const nft = [];
            (0, tx_unshield_to_origin_ownership_1.markResolvedRecipients)(NETWORK, WALLET_ID, shieldTxid, erc20, nft);
            return { erc20, nft };
        };
        const generate = (originShieldTxid, { erc20, nft } = resolved()) => (0, tx_generator_1.generateProofTransactions)(shared_models_1.ProofType.Unshield, NETWORK, WALLET_ID, TXID_VERSION, 'mock-encryption-key', false, // showSenderAddressToRecipient
        undefined, // memoText
        erc20, nft, undefined, // broadcasterFeeERC20AmountRecipient
        true, // sendWithPublicWallet
        undefined, // relayAdaptID
        true, // useDummyProof
        undefined, // overallBatchMinGasPrice
        () => { }, // progressCallback
        originShieldTxid);
        beforeEach(() => {
            sinon_1.default.stub(Wallets, 'fullWalletForID').returns({
                id: WALLET_ID,
            });
        });
        it('Should refuse an unshield-to-origin proof once the shield is no longer pending or blocked', async () => {
            notes = [{ bucket: engine_1.WalletBalanceBucket.Spendable }];
            await expect(generate(SHIELD_TXID)).to.eventually.be.rejectedWith(tx_unshield_to_origin_status_1.UnshieldToOriginUnavailableError);
        });
        it('Should refuse unshield-to-origin recipients the SDK did not resolve', async () => {
            notes = [{}];
            const appBuilt = {
                erc20: [{ tokenAddress: TOKEN, amount: 1n, recipientAddress: RECIPIENT }],
                nft: [],
            };
            await expect(generate(SHIELD_TXID, appBuilt)).to.eventually.be.rejectedWith(/pays only the recipients the SDK resolves/);
        });
        it('Should refuse recipients resolved for another shield', async () => {
            notes = [{}];
            await expect(generate(SHIELD_TXID, resolved(OTHER_TXID))).to.eventually.be.rejectedWith(/pays only the recipients the SDK resolves/);
        });
        it('Should not let resolved recipients be changed', () => {
            const { erc20 } = resolved();
            expect(() => {
                erc20[0].recipientAddress = OTHER_RECIPIENT;
            }).to.throw(TypeError);
            expect(() => erc20.push(erc20[0])).to.throw(TypeError);
        });
        it('Should not apply the gate to other proofs', async () => {
            const gate = sinon_1.default.spy(StatusModule, 'assertUnshieldToOriginAvailable');
            await generate(undefined).catch(() => undefined);
            expect(gate.called).to.equal(false);
            await generate(SHIELD_TXID).catch(() => undefined);
            expect(gate.calledOnce).to.equal(true);
        });
    });
});
//# sourceMappingURL=tx-unshield-to-origin-status.test.js.map