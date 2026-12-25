"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.redactWrites = void 0;
/**
 * Replace `secret` in everything written to `stream`. RPC errors from ethers carry the
 * request URL, so a provider URL that embeds an API key would otherwise reach test output.
 */
const redactWrites = (stream, secret) => {
    if (secret.length === 0) {
        return;
    }
    const write = stream.write.bind(stream);
    // eslint-disable-next-line no-param-reassign
    stream.write = ((chunk, ...args) => {
        const text = typeof chunk === 'string' || chunk instanceof Uint8Array ? Buffer.from(chunk).toString() : undefined;
        return write(text !== undefined ? text.split(secret).join('[REDACTED]') : chunk, ...args);
    });
};
exports.redactWrites = redactWrites;
//# sourceMappingURL=redact-output.test.js.map