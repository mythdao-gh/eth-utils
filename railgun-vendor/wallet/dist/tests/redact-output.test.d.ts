type Writable = {
    write: (chunk: never, ...args: never[]) => boolean;
};
/**
 * Replace `secret` in everything written to `stream`. RPC errors from ethers carry the
 * request URL, so a provider URL that embeds an API key would otherwise reach test output.
 */
export declare const redactWrites: (stream: Writable, secret: string) => void;
export {};
