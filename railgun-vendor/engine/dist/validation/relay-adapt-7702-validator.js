"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RelayAdapt7702Validator = void 0;
const ethers_1 = require("ethers");
const relay_adapt_7702_signature_1 = require("../transaction/relay-adapt-7702-signature");
class RelayAdapt7702Validator {
    static validateAuthorization(authorization, expectedContractAddress, expectedChainId, expectedSigner) {
        if (authorization.address.toLowerCase() !== expectedContractAddress.toLowerCase()) {
            throw new Error('Authorization contract address mismatch');
        }
        if (authorization.chainId !== BigInt(expectedChainId)) {
            throw new Error('Authorization chain ID mismatch');
        }
        // Reconstruct payload
        const rlpEncoded = (0, ethers_1.encodeRlp)([
            authorization.chainId === 0n ? new Uint8Array(0) : (0, ethers_1.toBeHex)(authorization.chainId),
            authorization.address,
            authorization.nonce === 0n ? new Uint8Array(0) : (0, ethers_1.toBeHex)(authorization.nonce)
        ]);
        const payload = new Uint8Array([0x05, ...(0, ethers_1.getBytes)(rlpEncoded)]);
        const hash = (0, ethers_1.keccak256)(payload);
        // Recover address. ethers rejects non-canonical (high-s, malleable) signatures here.
        const recovered = (0, ethers_1.recoverAddress)(hash, authorization.signature);
        if (expectedSigner != null && recovered.toLowerCase() !== expectedSigner.toLowerCase()) {
            throw new Error('Authorization signer mismatch');
        }
        return recovered;
    }
    static validateExecution(transactions, actionData, signature, chainId, expectedSigner, executionDetails) {
        const domain = {
            name: 'RelayAdapt7702',
            version: '1',
            chainId,
            verifyingContract: expectedSigner,
        };
        const types = {
            Execute: [{ name: 'payloadHash', type: 'bytes32' }],
        };
        const recoveredAddress = (0, ethers_1.verifyTypedData)(domain, types, {
            payloadHash: (0, relay_adapt_7702_signature_1.getExecutePayloadHash)(transactions, actionData, executionDetails),
        }, signature);
        if (recoveredAddress.toLowerCase() !== expectedSigner.toLowerCase()) {
            throw new Error('Execution signature signer mismatch');
        }
    }
}
exports.RelayAdapt7702Validator = RelayAdapt7702Validator;
//# sourceMappingURL=relay-adapt-7702-validator.js.map