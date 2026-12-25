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
const chai_1 = require("chai");
const sinon_1 = __importDefault(require("sinon"));
const ethers_1 = require("ethers");
const engine_1 = require("@railgun-community/engine");
const shared_models_1 = require("@railgun-community/shared-models");
const tx_shield_base_token_7702_1 = require("../tx-shield-base-token-7702");
const ephemeral_account_1 = require("../../railgun/wallets/ephemeral-account");
const RelayAdapt7702Execution = __importStar(require("../../railgun/wallets/relay-adapt-7702-execution"));
const BYTES32 = `0x${'00'.repeat(32)}`;
const MOCK_SHIELD_REQUEST = {
    preimage: {
        npk: BYTES32,
        token: { tokenType: 0, tokenAddress: `0x${'00'.repeat(20)}`, tokenSubID: 0n },
        value: 1000n,
    },
    ciphertext: {
        encryptedBundle: [BYTES32, BYTES32, BYTES32],
        shieldKey: BYTES32,
    },
};
describe('tx-shield-base-token-7702', () => {
    afterEach(() => {
        sinon_1.default.restore();
    });
    // Regression guard for the shield-path authorization-nonce fix. The EIP-7702 authorization
    // nonce must equal the ephemeral EOA's current account nonce; the shield path used to hardcode
    // 0 (stale on a reused ephemeral account -> the authorization is skipped on-chain -> a silent
    // no-op shield). It must now read the live account nonce, matching the cross-contract/unshield
    // paths. Everything except that read is stubbed so the assertion is unambiguous.
    it('reads the ephemeral EOA account nonce live for the 7702 authorization (not a hardcoded 0)', async () => {
        const LIVE_NONCE = 5;
        const getTransactionCount = sinon_1.default.stub().resolves(LIVE_NONCE);
        const fakeProvider = { getTransactionCount };
        const ephemeralAccount = new ephemeral_account_1.EphemeralAccount(ethers_1.HDNodeWallet.createRandom().connect(fakeProvider));
        // Isolate from the execute-nonce read and real EIP-712 signing.
        sinon_1.default.stub(RelayAdapt7702Execution, 'getRelayAdapt7702ExecutionDetails').resolves({
            executionType: engine_1.RelayAdapt7702ExecutionType.ExecuteWithNonce,
            executeNonce: 3n,
        });
        const signAuthStub = sinon_1.default.stub(engine_1.RelayAdapt7702Helper, 'signEIP7702Authorization').resolves({});
        sinon_1.default.stub(engine_1.RelayAdapt7702Helper, 'signExecutionAuthorization').resolves(`0x${'11'.repeat(65)}`);
        await (0, tx_shield_base_token_7702_1.createShieldBaseTokenTransaction7702)(engine_1.TXIDVersion.V2_PoseidonMerkle, shared_models_1.NetworkName.Ethereum, MOCK_SHIELD_REQUEST, ephemeralAccount);
        // The account nonce is read live for the ephemeral address...
        (0, chai_1.expect)(getTransactionCount.calledOnceWithExactly(ephemeralAccount.address, 'latest')).to.equal(true);
        // ...and threaded into the authorization as its nonce (4th arg), not a literal 0.
        (0, chai_1.expect)(signAuthStub.calledOnce).to.equal(true);
        (0, chai_1.expect)(signAuthStub.firstCall.args[3]).to.equal(LIVE_NONCE);
        (0, chai_1.expect)(signAuthStub.firstCall.args[3]).to.not.equal(0);
    });
});
//# sourceMappingURL=tx-shield-base-token-7702.test.js.map