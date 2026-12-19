import { test } from "node:test";
import assert from "node:assert/strict";
import { RailgunRail, railForChain } from "@mythdao/contract-api";

test("PrivateRail interface: supported chains", () => {
  const rail = new RailgunRail({ chainId: 1 });
  assert.equal(rail.name, "RAILGUN");
  assert.equal(rail.supported(1), true);
  assert.equal(rail.supported(999999), false);
  assert.ok(railForChain({ chainId: 1 }));
  assert.equal(railForChain({ chainId: 999999 }), null);
});

test("shield requires host credentials", async () => {
  const rail = new RailgunRail({ chainId: 1 });
  await assert.rejects(() => rail.shield("0x2222222222222222222222222222222222222222", 1n), /needs railgunAddress/);
});
