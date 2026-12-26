"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const chai_1 = require("chai");
const redact_output_test_1 = require("../redact-output.test");
describe('redact-output', () => {
    it('removes the secret from string and buffer writes', () => {
        const written = [];
        const stream = {
            write: (chunk) => {
                written.push(chunk);
                return true;
            },
        };
        (0, redact_output_test_1.redactWrites)(stream, 'sentinel-key');
        stream.write('server response 401 (requestUrl="https://rpc/v2/sentinel-key", x=sentinel-key)');
        stream.write(Buffer.from('url https://rpc/v2/sentinel-key'));
        (0, chai_1.expect)(written).to.deep.equal([
            'server response 401 (requestUrl="https://rpc/v2/[REDACTED]", x=[REDACTED])',
            'url https://rpc/v2/[REDACTED]',
        ]);
    });
});
//# sourceMappingURL=redact-output.test.js.map