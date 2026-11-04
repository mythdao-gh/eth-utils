#!/usr/bin/env node
import { runLaunch } from "./launch.js";
import { loadSigner } from "./signer.js";

const args = process.argv.slice(2);
const get = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const spec = args[0] && !args[0].startsWith("--") ? args[0] : get("spec");
if (!spec) {
  console.error("usage: launch <spec.json> [--rpc URL] [--param k=v]... [--dry-run]");
  process.exit(2);
}
const params = {};
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--param") {
    const [k, v] = args[i + 1].split("=");
    params[k] = v;
    i++;
  }
}
const { wallet, via, address } = await loadSigner({});
console.log(`signer: ${address} (${via})`);
await runLaunch(spec, { rpcUrl: get("rpc"), wallet, params, dryRun: args.includes("--dry-run") });
