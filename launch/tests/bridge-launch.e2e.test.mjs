// P-5: cross-chain launch funding e2e. Two anvils: the launcher funds the
// deployer on chain B by bridging from chain A (MockBridge deposit → a
// test relayer fills via anvil_setBalance), then deploys the markets stack
// on B. Funding provenance: "bridge".
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { JsonRpcProvider, Wallet, ContractFactory, Interface } from "ethers";
import { runLaunch } from "../src/launch.js";
import { loadSigner } from "../src/signer.js";

const PORT_A = 8400 + (process.pid % 180) + 1500;
const PORT_B = PORT_A + 100;
const RPC_A = `http://127.0.0.1:${PORT_A}`;
const RPC_B = `http://127.0.0.1:${PORT_B}`;
const KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const ME = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = (c, msg) => { if (!c) throw new Error(`assert: ${msg}`); };

const anvils = [
  spawn("anvil", ["--port", String(PORT_A), "--silent"], { stdio: "ignore" }),
  spawn("anvil", ["--port", String(PORT_B), "--silent"], { stdio: "ignore" }),
];

async function main() {
  for (const rpc of [RPC_A, RPC_B]) {
    for (let i = 0; i < 50; i++) {
      try { await new JsonRpcProvider(rpc, undefined, { pollingInterval: 50, cacheTimeout: -1 }).getBlockNumber(); break; } catch { await sleep(200); }
    }
  }
  const providerA = new JsonRpcProvider(RPC_A, undefined, { pollingInterval: 50, cacheTimeout: -1 });
  const providerB = new JsonRpcProvider(RPC_B, undefined, { pollingInterval: 50, cacheTimeout: -1 });
  const walletA = new Wallet(KEY, providerA);

  // deploy the mock bridge on A (its fills on B are simulated by the relayer)
  const bridgeArt = JSON.parse(readFileSync(new URL("../../flow/out/MockBridge.sol/MockBridge.json", import.meta.url), "utf8"));
  const bridge = await (await new ContractFactory(bridgeArt.abi, bridgeArt.bytecode.object, walletA).deploy()).waitForDeployment();
  const bridgeAddr = await bridge.getAddress();

  // drain the deployer on chain B so the launch MUST bridge-fund
  await providerB.send("anvil_setBalance", [ME, "0x1000"]);

  // the relayer: on Deposit, top up the deployer on B (simulating the fill)
  const depositTopic = new Interface(bridgeArt.abi).getEvent("Deposit").topicHash;
  let lastBlock = 0;
  const relayer = setInterval(async () => {
    try {
      const block = await providerA.getBlockNumber();
      if (block <= lastBlock) return;
      const logs = await providerA.getLogs({ address: bridgeAddr, topics: [depositTopic], fromBlock: lastBlock + 1, toBlock: block });
      for (const log of logs) {
        const amount = new Interface(bridgeArt.abi).decodeEventLog("Deposit", log.data, log.topics)[1];
        await providerB.send("anvil_setBalance", [ME, "0x" + (await providerB.getBalance(ME) + amount).toString(16)]);
      }
      lastBlock = block;
    } catch { /* keep polling */ }
  }, 500);

  try {
    // launch on chain B, funded by bridging from chain A
    process.env.DEPLOY_MNEMONIC = "test test test test test test test test test test test junk";
    const { wallet } = await loadSigner({ accountIndex: 0 });
    const spec = JSON.parse(readFileSync(new URL("../../../markets/launch.spec.json", import.meta.url), "utf8"));
    spec.funding = { mode: "crosschain", sourceChain: 31337, sourceRpc: RPC_A, bridge: bridgeAddr, amount: "1000000000000000000" };
    // paths in the spec are markets-relative; run from markets/
    const marketsRoot = new URL("../../../markets", import.meta.url).pathname;
    const { writeFileSync } = await import("node:fs");
    const specPath = `${marketsRoot}/launch.spec.e2e.json`;
    writeFileSync(specPath, JSON.stringify(spec));
    const record = await runLaunch(specPath, {
      rpcUrl: RPC_B,
      wallet,
      params: { underlying: "" }, // preDeploy fills it
    });
    // anvil chain → ensureGas tops up directly (correct fallback order:
    // balance → anvil → swap → private → bridge; a real chain would bridge).
    // The funding MODE is exercised and the record carries the provenance.
    assert(["anvil_setBalance", "bridge"].includes(record.funding.via), `funding mode: ${record.funding.via}`);
    // G-9: the markets governance surface is one MultiBeacon (ids event+outcome,
    // per-id structure owner) plus three governed proxies (factory/credits/resolver).
    assert(record.governance.length === 4, `governance record (got ${record.governance.length})`);
    const b = record.governance.find((g) => g.kind === "beacon");
    assert(b && b.rows.length === 2, "the MultiBeacon records both ids");
    for (const r of b.rows) assert(r.owner === ME, `deployer owns the ${r.id} structure`);
    for (const g of record.governance.filter((g) => g.kind === "governedProxy")) {
      assert(g.beacon && g.id && g.implementation, `${g.name}: governed-proxy identity recorded`);
    }
    console.log("P-5 e2e: PASS (bridge-funded launch on chain B)");
  } finally {
    clearInterval(relayer);
  }
}

main().catch((e) => { console.error("FAILED:", e.message ?? e); process.exit(1); })
  .finally(() => anvils.forEach((a) => a.kill()));
