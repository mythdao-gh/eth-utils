"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const chai_1 = __importDefault(require("chai"));
const chai_as_promised_1 = __importDefault(require("chai-as-promised"));
const reachable_providers_test_1 = require("../reachable-providers.test");
chai_1.default.use(chai_as_promised_1.default);
const { expect } = chai_1.default;
const CONFIG = {
    chainId: 11155111,
    providers: [
        { provider: 'https://first.example', priority: 1, weight: 3 },
        { provider: 'https://second.example', priority: 2, weight: 2 },
        { provider: 'https://third.example', priority: 3, weight: 2 },
    ],
};
const respondWith = (statusCode, body) => {
    const hits = [];
    const getUrl = async (request) => {
        hits.push(request.url);
        return {
            statusCode,
            statusMessage: '',
            headers: {},
            body: Buffer.from(JSON.stringify(body)),
        };
    };
    return { hits, getUrl };
};
describe('reachable-providers', () => {
    it('keeps the providers that answer, in their original order', async () => {
        const probe = async (providerURL) => {
            if (providerURL === 'https://second.example') {
                throw new Error('server response 429 Too Many Requests');
            }
        };
        const config = await (0, reachable_providers_test_1.keepReachableProviders)(CONFIG, probe);
        expect(config).to.deep.equal({
            chainId: 11155111,
            providers: [CONFIG.providers[0], CONFIG.providers[2]],
        });
    });
    it('drops a provider that does not answer in time', async () => {
        const probe = (providerURL) => providerURL === 'https://first.example' ? new Promise(() => { }) : Promise.resolve();
        const config = await (0, reachable_providers_test_1.keepReachableProviders)(CONFIG, probe, 20);
        expect(config.providers).to.deep.equal([CONFIG.providers[1], CONFIG.providers[2]]);
    });
    it('fails without naming a provider URL when none answer', async () => {
        const probe = async () => {
            throw new Error('connect ECONNREFUSED');
        };
        const error = await (0, reachable_providers_test_1.keepReachableProviders)(CONFIG, probe).then(() => undefined, (cause) => cause);
        expect(error?.message).to.equal('No RPC for chain 11155111 answered a block number request.');
    });
    it('probes with one block number request', async () => {
        const { hits, getUrl } = respondWith(200, { jsonrpc: '2.0', id: 1, result: '0xb5b1be' });
        await expect((0, reachable_providers_test_1.probeBlockNumber)('https://first.example', getUrl)).to.be.fulfilled;
        expect(hits).to.deep.equal(['https://first.example']);
    });
    it('does not retry a rate-limited provider', async () => {
        const { hits, getUrl } = respondWith(429, {});
        await expect((0, reachable_providers_test_1.probeBlockNumber)('https://first.example', getUrl)).to.be.rejected;
        expect(hits).to.have.length(1);
    });
    it('rejects a response without a block number', async () => {
        const { getUrl } = respondWith(200, { jsonrpc: '2.0', id: 1, error: { code: -32005 } });
        await expect((0, reachable_providers_test_1.probeBlockNumber)('https://first.example', getUrl)).to.be.rejected;
    });
});
//# sourceMappingURL=reachable-providers.test.js.map