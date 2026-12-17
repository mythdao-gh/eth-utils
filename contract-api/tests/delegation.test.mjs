import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { encodeRedemption, nativeGrantProvider, NATIVE_TRANSFER_PERMISSION } from "../dist/core/delegation.js";

const from = `0x${"11".repeat(20)}`;
const to = `0x${"22".repeat(20)}`;
const recipient = `0x${"33".repeat(20)}`;
const context = `0x${"aa".repeat(32)}`;
const draft = { chainId: "0x7a69", from, to, permission: {
  type: NATIVE_TRANSFER_PERMISSION, isAdjustmentAllowed: true, data: { recipient, allowance: "0x64" },
}, rules: [{ type: "expiry", data: { timestamp: 120 } }] };
const request = (params) => ({ method: "wallet_requestExecutionPermissions", params });
const list = { method: "wallet_getGrantedExecutionPermissions" };
const revoke = { method: "wallet_revokeExecutionPermission", params: [{ permissionContext: context }] };

function fixture() {
  const stored = new Map();
  let validity = true;
  let writes = 0;
  const backend = { account: from, chainId: "0x7a69", now: async () => 60, available: async () => true,
    issue: async () => { ++writes; return { context, delegationManager: from }; },
    notRevoked: async () => validity, revoke: async () => { validity = false; },
  };
  const ui = { approve: async () => ({ allowance: "0x32", expiry: 110 }), confirmAdjustment: async () => true,
    confirmRevocation: async () => true };
  const store = { list: async (origin) => stored.get(origin) ?? [],
    put: async (origin, grant) => stored.set(origin, [grant]), remove: async (origin) => stored.delete(origin) };
  const provider = (origin = "https://app.example") => nativeGrantProvider(origin, backend, ui, store);
  return { backend, ui, provider, writes: () => writes };
}

test("issue a narrower grant and scope listing and revocation to its requesting origin", async () => {
  const { provider } = fixture();
  const a = provider(), b = provider("https://other.example");
  const [grant] = await a(request([draft]));
  assert.deepEqual(grant, { ...draft, permission: { ...draft.permission, data: { recipient, allowance: "0x32" } },
    rules: [{ type: "expiry", data: { timestamp: 110 } }], context, delegationManager: from, dependencies: [] });
  assert.deepEqual(await a(list), [grant]);
  assert.deepEqual(await b(list), []);
  await assert.rejects(b(revoke), { code: 4100 });
  assert.equal(await a(revoke), null);
  assert.deepEqual(await a(list), []);
});

test("refuse widening, non-adjustable changes, and partial multi-item grants", async () => {
  const f = fixture();
  const a = f.provider();
  await assert.rejects(a(request([draft, draft])), { code: -32602 });
  await assert.rejects(a(request([{ ...draft, from: to }])), { code: 4100 });
  await assert.rejects(a(request([{ ...draft, permission: { ...draft.permission, isAdjustmentAllowed: false } }])), { code: 4001 });
  f.ui.approve = async () => ({ allowance: "0x65" });
  await assert.rejects(a(request([draft])), { code: -32602 });
  f.ui.approve = async () => ({ expiry: 121 });
  await assert.rejects(a(request([draft])), { code: -32602 });
  assert.equal(f.writes(), 0);
});

test("no discovery or issuance on unsupported account; unsupported params are not silently coerced", async () => {
  const f = fixture();
  const a = f.provider();
  f.backend.available = async () => false;
  assert.deepEqual(await a({ method: "wallet_getSupportedExecutionPermissions" }), {});
  await assert.rejects(a(request([draft])), { code: 4200 });
  f.backend.available = async () => true;
  await assert.rejects(a(request([[draft]])), { code: -32602 });
  await assert.rejects(a(request([{ ...draft, rules: [{ type: "unknown", data: { timestamp: 120 } }] }])), { code: -32602 });
  assert.equal(f.writes(), 0);
});

test("redeem matches independent Cast single and batch calldata", () => {
  const vector = JSON.parse(readFileSync(new URL("vectors/erc7710-calldata.json", import.meta.url)));
  assert.equal(encodeRedemption(vector.values.map((values) => ({ context: vector.context,
    calls: values.map((value) => ({ target: vector.target, value: BigInt(value), data: "0x" })),
  }))), vector.calldata);
});

test("redeem uses the plural ERC-7710 selector and rejects empty tuples", () => {
  assert.equal(encodeRedemption([{ context, calls: [{ target: recipient, value: 1n, data: "0x" }] }]).slice(0, 10),
    "0xcef6d209");
  assert.throws(() => encodeRedemption([{ context, calls: [] }]), /invalid redemption/);
});
