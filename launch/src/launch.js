/**
 * The launch driver: spec → chain verify → fund → deploy (forge script) →
 * config merge → site build → IPFS publish → governance record.
 * Fully autonomous when DEPLOY_MNEMONIC/DEPLOY_KEY and the spec's params
 * are set; prompts only for what's missing.
 */
import { execFileSync, execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { JsonRpcProvider, Contract, ContractFactory } from "ethers";
import { ensureGas } from "./fund.js";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const IPFS_PUBLISH = path.resolve(ROOT, "../contract-api/scripts/ipfs-publish.mjs");

function template(value, params) {
  if (typeof value !== "string") return value;
  return value.replace(/\$\{(\w+)\}/g, (_, k) => {
    if (!(k in params)) throw new Error(`spec references unset param ${k}`);
    return String(params[k]);
  });
}

/**
 * @param specPath path to the launch spec JSON
 * @param opts { rpcUrl?, wallet (connected later), params? overrides, dryRun? }
 */
export async function runLaunch(specPath, opts) {
  const spec = JSON.parse(readFileSync(specPath, "utf8"));
  const specDir = path.dirname(specPath);
  const params = { ...(spec.params ?? {}), ...(opts.params ?? {}) };
  const rpcUrl = opts.rpcUrl ?? spec.rpcUrl;
  if (!rpcUrl) throw new Error("no rpcUrl (spec or --rpc)");
  const provider = new JsonRpcProvider(rpcUrl);
  const wallet = opts.wallet.connect(provider);
  const net = await provider.getNetwork();
  if (spec.chainId && Number(net.chainId) !== spec.chainId)
    throw new Error(`chain mismatch: spec wants ${spec.chainId}, RPC is ${net.chainId}`);
  console.log(`chain ${net.chainId} · deployer ${wallet.address}`);

  // 0. adopt a prior completed launch (single-auth idempotency) unless forced
  if (!opts.force && !opts.dryRun && spec.chainId) {
    try {
      const prior = JSON.parse(readFileSync(launchRecordPath(specDir, spec.chainId), "utf8"));
      if (prior?.ok) {
        console.log(`launch: prior completed launch for chain ${spec.chainId} (${prior.recordedAt}) — adopting; --force to redeploy`);
        return prior;
      }
    } catch { /* no prior record — proceed */ }
  }

  // 1. fund
  if (opts.dryRun) {
    console.log("[dry-run] would ensureGas + deploy + build + publish");
  }
  const funding = await ensureGas(provider, wallet, {
    minWei: spec.gasBudgetWei ? BigInt(spec.gasBudgetWei) : undefined,
    swap: spec.swap,
    funding: spec.funding,
  });
  console.log(`funded via ${funding.via} (${funding.balance} wei)`);
  if (opts.dryRun) return { chainId: Number(net.chainId), deployer: wallet.address, funding, dryRun: true };

  // 1.5 pre-deploy mocks on local chains (params named by the spec)
  for (const pre of spec.preDeploy ?? []) {
    if (params[pre.name]) continue; // explicit param wins
    const art = JSON.parse(readFileSync(path.join(specDir, pre.artifact), "utf8"));
    const f = new ContractFactory(art.abi, art.bytecode.object, wallet);
    const c = await f.deploy(...(pre.args ?? []));
    await c.waitForDeployment();
    params[pre.name] = await c.getAddress();
    console.log(`pre-deployed ${pre.name} at ${params[pre.name]}`);
  }

  // 2. deploy
  const env = { ...process.env };
  for (const [k, v] of Object.entries(spec.deploy?.env ?? {})) {
    env[k] = template(v, { ...params, WALLET_PRIVATE_KEY: wallet.privateKey, WALLET_ADDRESS: wallet.address });
  }
  execFileSync("forge", ["script", spec.deploy.forgeScript, "--rpc-url", rpcUrl, "--broadcast", "--private-key", wallet.privateKey], {
    cwd: specDir, env, stdio: "inherit",
  });

  // 3. config merge
  const cm = spec.configMerge;
  const deployed = JSON.parse(readFileSync(path.join(specDir, cm.from), "utf8"));
  const cfgPath = path.join(specDir, cm.into);
  const cfg = existsSync(cfgPath) ? JSON.parse(readFileSync(cfgPath, "utf8")) : {};
  Object.assign(cfg, deployed);
  cfg.rpcUrl = rpcUrl;
  cfg.chainId = Number(net.chainId);

  // 4. governance surface (read on-chain owners; the dApp renders this)
  //
  // G-9: three kinds —
  //   ownable        → owner() / transferOwnership
  //   beacon         → a MultiBeacon: per-id implementation + the structure's
  //                    owner (the structure decides swaps; there is no
  //                    UpgradeableBeacon owner()/upgradeTo() any more)
  //   governedProxy  → the proxy's identity: beacon, id, implementation
  const governance = [];
  for (const g of spec.governance ?? []) {
    const address = cfg[g.configKey];
    if (!address) throw new Error(`governance entry ${g.name}: config key ${g.configKey} missing`);
    if (g.kind === "beacon") {
      const b = new Contract(address, [
        "function structureOf(bytes32) view returns (address)",
        "function implementation(bytes32) view returns (address)",
      ], provider);
      const ids = (g.ids ?? []).map((key) => cfg[key]).filter(Boolean);
      const rows = [];
      for (const id of ids) {
        const structure = await b.structureOf(id);
        const s = new Contract(structure, ["function owner() view returns (address)"], provider);
        rows.push({ id, structure, owner: await s.owner(), implementation: await b.implementation(id) });
      }
      governance.push({ name: g.name, address, kind: "beacon", ids, rows });
      continue;
    }
    if (g.kind === "governedProxy") {
      const p = new Contract(address, [
        "function beacon() view returns (address)",
        "function id() view returns (bytes32)",
        "function implementation() view returns (address)",
      ], provider);
      governance.push({
        name: g.name, address, kind: "governedProxy",
        beacon: await p.beacon(), id: await p.id(), implementation: await p.implementation(),
      });
      continue;
    }
    const c = new Contract(address, ["function owner() view returns (address)"], provider);
    governance.push({ name: g.name, address, kind: g.kind, owner: await c.owner() });
  }
  cfg.governance = governance;
  writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));

  // 5. build the dApp
  if (spec.buildCommand) {
    const [cmd, ...args] = spec.buildCommand.split(" ");
    execFileSync(cmd, args, { cwd: path.join(specDir, spec.buildCwd ?? "."), stdio: "inherit", shell: false });
  }

  // 6. IPFS publish (soft-fail with instructions)
  let cid = null;
  if (spec.publishDir) {
    try {
      const out = execSync(
        `node ${JSON.stringify(IPFS_PUBLISH)} ${JSON.stringify(path.join(specDir, spec.publishDir))} --name ${spec.name}`,
        { encoding: "utf8" },
      );
      const m = out.match(/bafy[a-z0-9]+|Qm[a-zA-Z0-9]{44}/);
      cid = m ? m[0] : null;
    } catch {
      console.log(`IPFS publish unavailable — publish later: node ${IPFS_PUBLISH} ${spec.publishDir}`);
    }
  }

  // 7. launch record
  const record = {
    name: spec.name, chainId: Number(net.chainId), deployer: wallet.address,
    funding: { via: funding.via, balance: String(funding.balance ?? 0) }, cid, governance, config: cfgPath, at: new Date().toISOString(),
  };
  const recordsDir = path.join(specDir, "launch");
  mkdirSync(recordsDir, { recursive: true });
  writeFileSync(
    path.join(recordsDir, `launch-${net.chainId}.json`),
    JSON.stringify(record, (k, v) => (typeof v === "bigint" ? v.toString() : v), 2),
  );
  console.log(`launched: ${spec.name} on ${net.chainId}${cid ? ` · ipfs ${cid}` : ""}`);
  return record;
}

function launchRecordPath(specDir, chainId) {
  return path.join(specDir, "launch", `launch-${chainId}.json`);
}
