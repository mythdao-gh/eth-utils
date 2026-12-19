import type { ContextDeps, ContextDescriptor, ContextFactory, InteractionContext } from "./types.js";
export declare function registerContext(factory: ContextFactory): void;
/** Test helper: clears all registered contexts. */
export declare function resetContexts(): void;
export declare function availableContexts(chainId: number): ContextDescriptor[];
export declare function resolveContext(kind: string, chainId: number, deps: ContextDeps): Promise<InteractionContext>;
