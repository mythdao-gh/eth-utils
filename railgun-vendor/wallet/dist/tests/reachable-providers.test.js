"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.keepReachableProviders = exports.probeBlockNumber = void 0;
const ethers_1 = require("ethers");
const PROBE_TIMEOUT_MS = 3000;
/**
 * Ask an RPC for its block number once: no retry when it is rate-limited.
 */
const probeBlockNumber = async (providerURL, getUrl) => {
    const request = new ethers_1.FetchRequest(providerURL);
    request.timeout = PROBE_TIMEOUT_MS;
    request.setThrottleParams({ maxAttempts: 1 });
    request.body = { jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] };
    if (getUrl) {
        request.getUrlFunc = getUrl;
    }
    const response = await request.send();
    response.assertOk();
    if (typeof response.bodyJson.result !== 'string') {
        throw new Error('RPC did not return a block number.');
    }
};
exports.probeBlockNumber = probeBlockNumber;
const answersInTime = async (probe, providerURL, timeoutMs) => {
    let timer;
    const timedOut = new Promise(resolve => {
        timer = setTimeout(() => resolve(false), timeoutMs);
    });
    const answered = probe(providerURL).then(() => true, () => false);
    try {
        return await Promise.race([answered, timedOut]);
    }
    finally {
        clearTimeout(timer);
    }
};
/**
 * ethers' FallbackProvider waits for a first block number from every provider before it
 * answers any request, and retries a rate-limited provider with backoff. One public RPC
 * that hangs or returns 429 therefore stalls loadProvider, even when the others meet
 * quorum. Drop the providers that do not answer, so a test only loads the ones that do.
 */
const keepReachableProviders = async (config, probe = exports.probeBlockNumber, timeoutMs = PROBE_TIMEOUT_MS) => {
    const answered = await Promise.all(config.providers.map(({ provider }) => answersInTime(probe, provider, timeoutMs)));
    const providers = config.providers.filter((_, index) => answered[index]);
    if (providers.length === 0) {
        // Provider URLs can embed an API key, so the message leaves them out.
        throw new Error(`No RPC for chain ${config.chainId} answered a block number request.`);
    }
    return { ...config, providers };
};
exports.keepReachableProviders = keepReachableProviders;
//# sourceMappingURL=reachable-providers.test.js.map