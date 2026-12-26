export const contentTopics = {
    default: () => '/railgun/v2/default/json',
    fees: (chain) => `/railgun/v2/${chain.type}-${chain.id}-fees/json`,
    transact: (chain) => `/railgun/v2/${chain.type}-${chain.id}-transact/json`,
    transactResponse: (chain) => `/railgun/v2/${chain.type}-${chain.id}-transact-response/json`,
    metrics: () => `/railgun/v2/metrics/json`,
    encrypted: (topic) => `/railgun/v2/encrypted-${topic}/json`,
};
//# sourceMappingURL=waku-topics.js.map