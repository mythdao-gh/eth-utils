"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const chai_1 = require("chai");
const ethers_1 = require("ethers");
const engine_1 = require("@railgun-community/engine");
const relay_adapt_7702_execution_1 = require("../relay-adapt-7702-execution");
describe('relay-adapt-7702-execution', () => {
    const actionData = {
        requireSuccess: true,
        minGasLimit: 0n,
        calls: [],
    };
    const signature = '0x1234';
    const ephemeralAddress = '0x0000000000000000000000000000000000000001';
    const createProvider = (getCode, call) => ({
        getCode,
        call,
    });
    it('should return undefined nonce for legacy pre-execute-nonce execution', async () => {
        const provider = createProvider(async () => {
            throw new Error('getCode should not be called');
        });
        const nonce = await (0, relay_adapt_7702_execution_1.getRelayAdapt7702ExecuteNonce)(provider, ephemeralAddress, engine_1.RelayAdapt7702ExecutionType.LegacyPreExecuteNonce);
        (0, chai_1.expect)(nonce).to.be.undefined;
    });
    it('should return on-chain execute nonce when nonce call succeeds', async () => {
        const iface = new ethers_1.Interface(engine_1.ABIRelayAdapt7702);
        const provider = createProvider(async () => '0x7702', async () => iface.encodeFunctionResult('nonce', [7n]));
        const nonce = await (0, relay_adapt_7702_execution_1.getRelayAdapt7702ExecuteNonce)(provider, ephemeralAddress, engine_1.RelayAdapt7702ExecutionType.ExecuteWithNonce);
        (0, chai_1.expect)(nonce).to.equal(7n);
    });
    it('should return zero nonce for fresh no-code ephemeral account', async () => {
        const provider = createProvider(async () => '0x', async () => {
            throw new Error('nonce should not be called');
        });
        const nonce = await (0, relay_adapt_7702_execution_1.getRelayAdapt7702ExecuteNonce)(provider, ephemeralAddress, engine_1.RelayAdapt7702ExecutionType.ExecuteWithNonce);
        (0, chai_1.expect)(nonce).to.equal(0n);
    });
    it('should return zero nonce when nonce call returns empty data', async () => {
        const badDataError = new Error('could not decode result data (value="0x", info={ "method": "nonce", "signature": "nonce()" })');
        badDataError.code = 'BAD_DATA';
        const provider = createProvider(async () => '0x7702', async () => {
            throw badDataError;
        });
        const nonce = await (0, relay_adapt_7702_execution_1.getRelayAdapt7702ExecuteNonce)(provider, ephemeralAddress, engine_1.RelayAdapt7702ExecutionType.ExecuteWithNonce);
        (0, chai_1.expect)(nonce).to.equal(0n);
    });
    it('should rethrow non-empty nonce read errors', async () => {
        const providerError = new Error('provider unavailable');
        const provider = createProvider(async () => '0x7702', async () => {
            throw providerError;
        });
        let thrownError;
        try {
            await (0, relay_adapt_7702_execution_1.getRelayAdapt7702ExecuteNonce)(provider, ephemeralAddress, engine_1.RelayAdapt7702ExecutionType.ExecuteWithNonce);
        }
        catch (err) {
            thrownError = err;
        }
        (0, chai_1.expect)(thrownError).to.equal(providerError);
    });
    it('should encode current nonce-aware execute calldata', () => {
        const data = (0, relay_adapt_7702_execution_1.encodeRelayAdapt7702Execute)([], actionData, signature, {
            executionType: engine_1.RelayAdapt7702ExecutionType.ExecuteWithNonce,
            executeNonce: 7n,
        });
        const parsed = new ethers_1.Interface(engine_1.ABIRelayAdapt7702).parseTransaction({ data });
        (0, chai_1.expect)(parsed?.name).to.equal('execute');
        (0, chai_1.expect)(parsed?.args[2]).to.equal(7n);
        (0, chai_1.expect)(parsed?.args[3]).to.equal(signature);
    });
    it('should encode legacy pre-execute-nonce calldata', () => {
        const data = (0, relay_adapt_7702_execution_1.encodeRelayAdapt7702Execute)([], actionData, signature, {
            executionType: engine_1.RelayAdapt7702ExecutionType.LegacyPreExecuteNonce,
        });
        const parsed = new ethers_1.Interface(engine_1.ABIRelayAdapt7702_Legacy_PreExecuteNonce).parseTransaction({ data });
        (0, chai_1.expect)(parsed?.name).to.equal('execute');
        (0, chai_1.expect)(parsed?.args[2]).to.equal(signature);
    });
    // Binding guard: the execute nonce that is SIGNED must equal the one that is ENCODED, at a
    // nonce > 0 (the production steady state — the ephemeral account is reused). The existing
    // encode test only checks the encoded side; a regression that signed one nonce and encoded
    // another would revert on-chain (signature recovers to the wrong address) yet still pass an
    // encode-only assertion. This drives the real sign + encode primitives with one shared
    // executionDetails and proves they agree — and that the agreement is nonce-sensitive.
    it('binds the signed execute nonce to the encoded calldata nonce (nonce > 0)', async () => {
        const signer = ethers_1.Wallet.createRandom();
        const chainId = 1n;
        const executeNonce = 7n;
        const executionDetails = {
            executionType: engine_1.RelayAdapt7702ExecutionType.ExecuteWithNonce,
            executeNonce,
        };
        const executionSignature = await engine_1.RelayAdapt7702Helper.signExecutionAuthorization(signer, [], actionData, chainId, executionDetails);
        // Encode with the SAME executionDetails object the signature was produced from.
        const data = (0, relay_adapt_7702_execution_1.encodeRelayAdapt7702Execute)([], actionData, executionSignature, executionDetails);
        const parsed = new ethers_1.Interface(engine_1.ABIRelayAdapt7702).parseTransaction({ data });
        (0, chai_1.expect)(parsed?.args[2]).to.equal(executeNonce); // encoded nonce == 7
        const domain = {
            name: 'RelayAdapt7702',
            version: '1',
            chainId,
            verifyingContract: signer.address,
        };
        const types = { Execute: [{ name: 'payloadHash', type: 'bytes32' }] };
        // Recovering over the nonce-7 payload returns the signer -> it was SIGNED over nonce 7.
        (0, chai_1.expect)((0, ethers_1.verifyTypedData)(domain, types, { payloadHash: engine_1.RelayAdapt7702Helper.getExecutePayloadHash([], actionData, executionDetails) }, executionSignature)).to.equal(signer.address);
        // ...and the binding is nonce-sensitive: recovering over nonce 0 must NOT match, so a
        // sign-0/encode-7 divergence would be caught (on-chain it would revert).
        (0, chai_1.expect)((0, ethers_1.verifyTypedData)(domain, types, {
            payloadHash: engine_1.RelayAdapt7702Helper.getExecutePayloadHash([], actionData, {
                executionType: engine_1.RelayAdapt7702ExecutionType.ExecuteWithNonce,
                executeNonce: 0n,
            }),
        }, executionSignature)).to.not.equal(signer.address);
    });
});
//# sourceMappingURL=relay-adapt-7702-execution.test.js.map