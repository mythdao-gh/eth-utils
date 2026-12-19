// M-6: the bridge+swap example flow executed across two local chains.
// Chain A (31337): deposit into the mock bridge. A test-side relayer
// carries the fill to chain B (31338). The flow awaits the Filled event
// matched on the deposit's tx hash (<step:0.tx>), then swaps on B.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { JsonRpcProvider, Wallet, ContractFactory, Interface, NonceManager } from "ethers";
import { executeFlow } from "@mythdao/contract-api";

const KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const ME = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const CHAIN_A = 31337;
const CHAIN_B = 31338;
const PORT_A = 8400 + (process.pid % 180);
const PORT_B = PORT_A + 1000;

const ART = (name) =>
  JSON.parse(
    readFileSync(new URL(`../../flow/out/MockBridge.sol/${name}.json`, import.meta.url), "utf8"),
  );

const anvils = [];
let hostA, hostB, bridgeA, bridgeB, swapperB, relayer;

function ethersHost(provider, wallet) {
  return {
    async sendTransaction(tx) {
      const resp = await wallet.sendTransaction({ to: tx.to, data: tx.data, value: tx.value });
      await resp.wait();
      return resp.hash;
    },
    async signTypedData(domain, types, message) {
      return wallet.signTypedData(domain, types, message);
    },
    async getLogs(filter) {
      return provider_logs(wallet.provider, filter);
    },
  };
}
async function provider_logs(provider, filter) {
  return provider.getLogs({ address: filter.address, topics: filter.topics });
}

async function waitChainId(port, want) {
  for (let i = 0; i < 100; i++) {
    try {
      const p = new JsonRpcProvider(`http://127.0.0.1:${port}`, undefined, { pollingInterval: 50, cacheTimeout: -1 });
      const n = await p.getNetwork();
      if (Number(n.chainId) === want) return p;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`anvil on ${port} never came up with chainId ${want}`);
}

// NOTE: this anvil build's eth_getTransactionCount(..., "pending") is stale,
// and ethers uses "pending" for nonce lookup — NonceManager (local cache)
// routes around it. All sends must go through these managed wallets.
const wallets = new Map();
function walletFor(provider) {
  if (!wallets.has(provider)) wallets.set(provider, new NonceManager(new Wallet(KEY, provider)));
  return wallets.get(provider);
}

async function deploy(provider, name, args = []) {
  const art = ART(name);
  const f = new ContractFactory(art.abi, art.bytecode.object, walletFor(provider));
  const c = await f.deploy(...args);
  await c.waitForDeployment();
  return c;
}

before(async () => {
  for (const [port, chain] of [[PORT_A, CHAIN_A], [PORT_B, CHAIN_B]]) {
    anvils.push(spawn("anvil", ["--port", String(port), "--chain-id", String(chain), "--silent"]));
  }
  const pA = await waitChainId(PORT_A, CHAIN_A);
  const pB = await waitChainId(PORT_B, CHAIN_B);
  hostA = ethersHost(pA, walletFor(pA));
  hostB = ethersHost(pB, walletFor(pB));
  bridgeA = await deploy(pA, "MockBridge");
  bridgeB = await deploy(pB, "MockBridge");
  swapperB = await deploy(pB, "MockSwapper");

  // the relayer: watch deposits on A, fill on B keyed by the source tx hash
  const depositTopic = new Interface(ART("MockBridge").abi).getEvent("Deposit").topicHash;
  let stopped = false;
  relayer = (async () => {
    let lastBlock = 0;
    while (!stopped) {
      const block = await pA.getBlockNumber();
      if (block > lastBlock) {
        const logs = await pA.getLogs({
          address: await bridgeA.getAddress(),
          topics: [depositTopicOrNull(depositTopic)],
          fromBlock: lastBlock + 1,
          toBlock: block,
        });
        for (const log of logs) {
          const tx = await walletFor(pB).sendTransaction({
            to: await bridgeB.getAddress(),
            data: new Interface(ART("MockBridge").abi).encodeFunctionData("fill", [log.transactionHash]),
          });
          await tx.wait();
        }
        lastBlock = block;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
  })();
  relayer.catch(() => {});
  globalThis.__stopRelayer = () => { stopped = true; };
});
function depositTopicOrNull(t) { return t; }

after(() => {
  globalThis.__stopRelayer?.();
  for (const a of anvils) a.kill();
});

test("bridge+swap flow across two chains", async () => {
  const FILLED = new Interface(ART("MockBridge").abi).getEvent("Filled").topicHash;
  const flow = [
    { kind: "call", chain: CHAIN_A, to: await bridgeA.getAddress(), data: { $abi: "deposit(uint256)", args: ["<amount>"] } },
    { kind: "await", chain: CHAIN_B, event: { emitter: await bridgeB.getAddress(), topic0: FILLED, match: { topic1: "<step:0.tx>" } }, timeout: 60 },
    { kind: "call", to: await swapperB.getAddress(), data: { $abi: "swapToUSDC(address,uint256)", args: ["<me>", "<amount>"] } },
  ];
  const events = [];
  const gen = executeFlow(flow, { me: ME, amounts: { "": 25n } }, { [CHAIN_A]: hostA, [CHAIN_B]: hostB }, { pollIntervalMs: 100 });
  let r = await gen.next();
  while (!r.done) { events.push(r.value); r = await gen.next(); }
  const results = r.value;

  assert.equal(results.length, 3);
  assert.ok(events.some((e) => e.type === "awaiting" && e.chain === CHAIN_B));
  assert.ok(events.some((e) => e.type === "awaited"));
  assert.equal(await bridgeA.deposits(), 25n);
  assert.equal(await swapperB.swapped(ME), 25n);
});
