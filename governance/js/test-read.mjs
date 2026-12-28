import { test } from "node:test";
import assert from "node:assert/strict";
import { readGovernedProxy, idOf, BEACON_SLOT, ID_SLOT } from "./readGovernedProxy.js";

// A mock provider: storage at two slots, and an eth_call that returns an impl.
const beacon = "0x00000000000000000000000000000000000000Be";
const id = "0x" + "ab".repeat(32);
const impl = "0x00000000000000000000000000000000000000Im";
function word(hex20) { return "0x" + hex20.slice(2).padStart(64, "0"); }

const provider = {
  async getStorageAt(addr, slot) {
    if (slot === BEACON_SLOT) return word(beacon);
    if (slot === ID_SLOT) return id;
    return "0x" + "0".repeat(64);
  },
  async call({ to, data }) {
    assert.equal(to.toLowerCase(), beacon.toLowerCase());
    // implementation(bytes32) selector — pinned (was a no-op ternary)
    assert.equal(data.slice(0, 10), "0x53c41dea");
    return word(impl);
  },
};

test("readGovernedProxy returns beacon, id, implementation", async () => {
  const r = await readGovernedProxy(provider, "0x0000000000000000000000000000000000000P");
  assert.equal(r.isProxy, true);
  assert.equal(r.beacon.toLowerCase(), beacon.toLowerCase());
  assert.equal(r.id, id);
  assert.equal(r.implementation.toLowerCase(), impl.toLowerCase());
});

test("a BeaconResolver-migrated proxy (beacon/id as immutables) resolves isProxy true", async () => {
  const beacon = "0x00000000000000000000000000000000000000Be";
  const id = "0x" + "cd".repeat(32);
  const impl = "0x00000000000000000000000000000000000000I1";
  const p = {
    async getStorageAt() { return "0x" + "0".repeat(64); }, // slots stay zero
    async call({ to, data }) {
      if (to.toLowerCase() === "0x0000000000000000000000000000000000000p") {
        if (data === "0x59659e90") return "0x" + beacon.slice(2).padStart(64, "0"); // beacon()
        if (data === "0xaf640d0f") return id; // id()
        return "0x";
      }
      // implementation(bytes32) on the beacon
      return "0x" + impl.slice(2).padStart(64, "0");
    },
  };
  const r = await readGovernedProxy(p, "0x0000000000000000000000000000000000000P");
  assert.equal(r.isProxy, true);
  assert.equal(r.beacon.toLowerCase(), beacon.toLowerCase());
  assert.equal(r.id, id);
  assert.equal(r.implementation.toLowerCase(), impl.toLowerCase());
});

test("a zero id slot reports id: null and still calls implementation(0)", async () => {
  const beacon = "0x00000000000000000000000000000000000000Be";
  const impl0 = "0x00000000000000000000000000000000000000I0";
  const proxy = "0x0000000000000000000000000000000000000P";
  let implCallData = null;
  const p = {
    async getStorageAt(addr, slot) {
      if (slot === BEACON_SLOT) return "0x" + beacon.slice(2).padStart(64, "0");
      return "0x" + "0".repeat(64); // id slot zero
    },
    async call({ to, data }) {
      if (to.toLowerCase() === proxy.toLowerCase()) {
        if (data === "0x59659e90") return "0x" + beacon.slice(2).padStart(64, "0"); // beacon()
        if (data === "0xaf640d0f") return "0x" + "0".repeat(64); // id() == 0
        return "0x";
      }
      implCallData = data;
      return "0x" + impl0.slice(2).padStart(64, "0");
    },
  };
  const r = await readGovernedProxy(p, proxy);
  assert.equal(r.isProxy, true);
  assert.equal(r.id, null, "an id-0 (IBeacon-compat) proxy reports id: null");
  assert.equal(r.implementation.toLowerCase(), impl0.toLowerCase());
  assert.equal(implCallData, "0x53c41dea" + "0".repeat(64), "implementation(0) was asked");
});

test("a plain address answers isProxy false", async () => {
  const plain = {
    async getStorageAt() { return "0x" + "0".repeat(64); },
    async call() { throw new Error("must not call"); },
  };
  const r = await readGovernedProxy(plain, "0x0000000000000000000000000000000000000P");
  assert.equal(r.isProxy, false);
  assert.equal(r.beacon, null);
});

test("idOf matches keccak256(utf8(name)) for a known value", () => {
  // keccak256("") = c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470
  assert.equal(idOf(""), "0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470");
  // keccak256("abc") = 4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45
  assert.equal(idOf("abc"), "0x4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45");
});
