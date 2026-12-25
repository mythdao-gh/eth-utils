"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getTestTXIDVersion = exports.isLiveScanTest = exports.isV2Test = void 0;
const engine_1 = require("@railgun-community/engine");
const isV2Test = () => {
    return process.env.V2_TEST === '1';
};
exports.isV2Test = isV2Test;
/**
 * Tests that scan a live network's full merkletree history are opt-in: they
 * take minutes and fail whenever a public RPC lags the head block. Enable them
 * with `npm run test-V2-live-scan`, or RUN_LIVE_SCAN_TESTS=1.
 */
const isLiveScanTest = () => {
    return process.env.RUN_LIVE_SCAN_TESTS === '1';
};
exports.isLiveScanTest = isLiveScanTest;
const getTestTXIDVersion = () => {
    if ((0, exports.isV2Test)()) {
        return engine_1.TXIDVersion.V2_PoseidonMerkle;
    }
    return engine_1.TXIDVersion.V3_PoseidonMerkle;
};
exports.getTestTXIDVersion = getTestTXIDVersion;
//# sourceMappingURL=helper.test.js.map