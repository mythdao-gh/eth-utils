/**
 * A scriptable context for consumer tests: records the calls it was asked to
 * execute and replays a configurable event stream.
 */
export class MockContext {
    kind;
    chainId;
    executed = [];
    supportReport;
    quoteResult;
    events;
    result;
    constructor(options = {}) {
        this.kind = options.kind ?? "mock";
        this.chainId = options.chainId ?? 1;
        this.supportReport = options.supportReport ?? { supported: true, blockers: [] };
        this.quoteResult = options.quote ?? {
            gas: 0n,
            nativeCost: 0n,
            contextFees: [],
            notes: [],
        };
        this.events = options.events ?? [
            { phase: "prepared" },
            { phase: "submitted", txHash: "0xdeadbeef" },
            { phase: "confirmed", txHash: "0xdeadbeef" },
        ];
        this.result = options.result ?? {
            txHashes: ["0xdeadbeef"],
            receipts: [],
        };
    }
    async supports(_calls) {
        return this.supportReport;
    }
    async quote(_calls) {
        return this.quoteResult;
    }
    async *execute(calls, _opts) {
        this.executed.push(calls);
        for (const event of this.events) {
            yield event;
            if (event.phase === "failed")
                throw event.error;
        }
        return this.result;
    }
    /** Mocked funding primitive (see FundingSource / runPrivateDeploy). */
    async *fund(_to, _amount) {
        for (const event of this.events) {
            yield event;
            if (event.phase === "failed")
                throw event.error;
        }
        return this.result;
    }
    async buildNativeShield(amount, _from) {
        return {
            to: "0x9999999999999999999999999999999999999999",
            data: "0x",
            value: amount,
        };
    }
}
export function mockContextFactory(options = {}) {
    return {
        kind: options.kind ?? "mock",
        chains: options.chainId !== undefined ? [options.chainId] : [],
        async create() {
            return new MockContext(options);
        },
    };
}
