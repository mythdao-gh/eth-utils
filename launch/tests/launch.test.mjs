import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSigner } from "../src/signer.js";
import { swapCalldata } from "../src/fund.js";

test("mnemonic derives the expected account (anvil dev mnemonic)", async () => {
  process.env.DEPLOY_MNEMONIC = "test test test test test test test test test test test junk";
  delete process.env.DEPLOY_KEY;
  const { wallet, via, address } = await loadSigner({ accountIndex: 0 });
  assert.equal(address, "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266");
  assert.equal(via, "mnemonic (account 0)");
  // account index 1
  const s1 = await loadSigner({ accountIndex: 1 });
  assert.equal(s1.address, "0x70997970C51812dc3A010C7d01b50e0d17dc79C8");
  void wallet;
});

test("bad mnemonic throws", async () => {
  process.env.DEPLOY_MNEMONIC = "not a real mnemonic phrase at all";
  await assert.rejects(() => loadSigner({}), /invalid|checksum|word/i);
});

test("DEPLOY_KEY takes precedence", async () => {
  process.env.DEPLOY_KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
  process.env.DEPLOY_MNEMONIC = "test test test test test test test test test test test junk";
  const { via, address } = await loadSigner({});
  assert.equal(via, "DEPLOY_KEY");
  assert.equal(address, "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266");
  delete process.env.DEPLOY_KEY;
});

test("swapCalldata builds UniV2 swapExactTokensForETH", () => {
  const data = swapCalldata({
    token: "0x2222222222222222222222222222222222222222",
    weth: "0x1111111111111111111111111111111111111111",
    amountIn: 1000n,
    minOut: 5n,
    to: "0x3333333333333333333333333333333333333333",
    deadline: 99n,
  });
  assert.ok(data.startsWith("0x18cbafe5"), "swapExactTokensForETH selector");
});

test("spec.funding modes surface in ensureGas's error guidance", async () => {
  const { ensureGas } = await import("../src/fund.js");
  const provider = {
    getBalance: async () => 0n,
    getNetwork: async () => ({ chainId: 1n }),
    send: async () => { throw new Error("not anvil"); },
  };
  await assert.rejects(
    () => ensureGas(provider, { address: "0x2222222222222222222222222222222222222222" }, { minWei: 1n }),
    /Configure spec\.swap|spec\.funding/,
  );
});
