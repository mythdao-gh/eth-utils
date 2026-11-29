import { test } from "node:test";
import assert from "node:assert";
import { uniV2Provider, bridgeLeg, settleLeg, composeRoute } from "../dist/core/route.js";

test("uniV2Provider quotes approve+swap steps", async () => {
  const p = uniV2Provider("0xROUTER", "0xWETH");
  const q = await p.quote({ chainId: 1, tokenIn: "0xUSDC", tokenOut: "native", amountIn: "1000", to: "0xME" });
  assert.equal(q.venue, "univ2");
  assert.equal(q.steps.length, 2);
  assert.equal(q.steps[0].to, "0xUSDC");           // approve
  assert.equal(q.steps[1].to, "0xROUTER");          // swap
  assert.equal(q.steps[1].data.$abi.includes("swapExactTokensForETH"), true);
});

test("bridgeLeg is deposit+await (the multi-chain shape)", () => {
  const legs = bridgeLeg({ sourceChain: 8453, destChain: 1, bridge: "0xB", bridgeEth: "0xBE", token: "0xUSDC", amount: "1000", recipient: "0xCOLD" });
  assert.equal(legs.length, 2);
  assert.equal(legs[0].kind, "call"); assert.equal(legs[0].chain, 8453);
  assert.equal(legs[1].kind, "await"); assert.equal(legs[1].chain, 1);
});

test("composeRoute: swap + bridge + settle, settle last", async () => {
  const swap = await uniV2Provider("0xR", "0xWETH").quote({ chainId: 8453, tokenIn: "0xT", tokenOut: "native", amountIn: "1", to: "0xME" });
  const route = composeRoute({
    swaps: [swap],
    bridges: bridgeLeg({ sourceChain: 8453, destChain: 1, bridge: "0xB", bridgeEth: "0xBE", token: "0xT", amount: "1", recipient: "0xCOLD" }),
    settle: { destChain: 1, destination: "0xCOLD", token: "0xT", amount: "1" },
  });
  assert.equal(route.at(-1).data.args[0], "0xCOLD");  // settle to the cold wallet
  assert.equal(route.at(-1).data.$abi, "transfer(address,uint256)");
  assert.ok(route.length === 2 + 2 + 1);
});
