const factories = new Map();
export function registerContext(factory) {
    if (factories.has(factory.kind)) {
        throw new Error(`A context factory named "${factory.kind}" is already registered.`);
    }
    factories.set(factory.kind, factory);
}
/** Test helper: clears all registered contexts. */
export function resetContexts() {
    factories.clear();
}
export function availableContexts(chainId) {
    return [...factories.values()]
        .filter((f) => f.chains.length === 0 || f.chains.includes(chainId))
        .map((f) => ({ kind: f.kind, chains: f.chains }));
}
export async function resolveContext(kind, chainId, deps) {
    const factory = factories.get(kind);
    if (!factory) {
        throw new Error(`No context factory named "${kind}" is registered (have: ${[...factories.keys()].join(", ") || "none"}).`);
    }
    if (factory.chains.length > 0 && !factory.chains.includes(chainId)) {
        throw new Error(`Context "${kind}" is not available on chain ${chainId}.`);
    }
    return factory.create(deps);
}
