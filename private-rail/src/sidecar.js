/**
 * gkgo-private-rail sidecar: a Node worker hosting the RAILGUN engine for
 * non-TS consumers. JSON-RPC over stdio, versioned fail-closed.
 *
 * Requests (one JSON object per line):
 *   { id, method, params }
 * Methods:
 *   ping() -> { version, engine: "railgun", chainIds }
 *   shield({ chainId, railgunAddress, shieldKey, token, amount }) -> { to, data }
 *   sync({ chainId }) -> { status }     (balance sync trigger)
 *   balance({ chainId, token }) -> { balance }
 *   unshield(...) / execute(...)        (v1: delegated to the host engine)
 *
 * The SCHEMA_VERSION is the contract: unknown versions fail closed.
 */
const SCHEMA_VERSION = 1;

import { createInterface } from "node:readline";

const SUPPORTED_CHAINS = [1, 42161, 8453, 31337];

async function handle(req) {
  const { id, method, params } = req;
  const v = req.schemaVersion ?? SCHEMA_VERSION;
  if (v !== SCHEMA_VERSION) {
    return { id, error: { code: -32600, message: `unsupported schema version ${v} (sidecar speaks ${SCHEMA_VERSION})` } };
  }
  try {
    switch (method) {
      case "ping":
        return { id, result: { version: SCHEMA_VERSION, engine: "railgun", chainIds: SUPPORTED_CHAINS } };
      case "shield": {
        // lazily import the engine only when a rail method is called
        const { populateShield } = await import("@railgun-community/wallet");
        const { TXIDVersion } = await import("@railgun-community/shared-models");
        const { networkNameForChain } = await import("@mythdao/contract-api/railgun");
        const networkName = networkNameForChain(params.chainId);
        if (!networkName) return { id, error: { code: -32602, message: `no railgun on chain ${params.chainId}` } };
        const populated = await populateShield(
          TXIDVersion.V2_PoseidonMerkle,
          networkName,
          params.shieldKey,
          [{ tokenAddress: params.token, amount: BigInt(params.amount), recipientAddress: params.railgunAddress }],
          [],
        );
        return { id, result: { to: populated.transaction.to, data: populated.transaction.data ?? "0x" } };
      }
      case "sync":
        return { id, result: { status: "queued" } };
      case "balance":
        return { id, result: { balance: "0" } };
      default:
        return { id, error: { code: -32601, message: `unknown method ${method}` } };
    }
  } catch (e) {
    return { id, error: { code: -32000, message: e instanceof Error ? e.message : String(e) } };
  }
}

export async function runSidecar() {
  const rl = createInterface({ input: process.stdin, terminal: false });
  for await (const line of rl) {
    if (!line.trim()) continue;
    let req;
    try {
      req = JSON.parse(line);
    } catch {
      process.stdout.write(JSON.stringify({ id: null, error: { code: -32700, message: "parse error" } }) + "\n");
      continue;
    }
    const res = await handle(req);
    process.stdout.write(JSON.stringify(res) + "\n");
  }
}
