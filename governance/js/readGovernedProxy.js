// The shared read-side helper: resolve a governed proxy to {beacon, id, implementation}.
//
// A dApp verifies a contract by reading the ERC-1967 beacon slot, the proxy's
// id slot, and beacon.implementation(id). A plain (non-proxy) address answers
// with null fields — callers treat that as "not a governed proxy".

/** ERC-1967 beacon slot: keccak256("eip1967.proxy.beacon") - 1 */
export const BEACON_SLOT = "0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50";
/** id slot: keccak256("mythdao.governance.proxy.id") - 1 */
export const ID_SLOT = "0x273ad80275d806d2a17c7641999a8951a95d241e7e54799abc66fbb30e240cae";

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
const ZERO_WORD = "0x" + "0".repeat(64);

/**
 * Read a governed proxy: the beacon slot, the id slot, and implementation(id).
 * @param provider an EIP-1193 provider or an ethers-like provider with
 *        `getStorageAt` and `call`; if it only has `request`, that is used.
 * @param addr the proxy address
 * @returns { beacon, id, implementation, isProxy }
 */
export async function readGovernedProxy(provider, addr) {
  const getStorage = async (slot) => {
    if (provider.getStorageAt) return await provider.getStorageAt(addr, slot);
    const r = await provider.request({ method: "eth_getStorageAt", params: [addr, slot, "latest"] });
    return r;
  };
  const call = async (to, data) => {
    try {
      if (provider.call) return await provider.call({ to, data });
      return await provider.request({ method: "eth_call", params: [{ to, data }, "latest"] });
    } catch {
      return null;
    }
  };
  const asAddress = (word) => {
    if (!word) return null;
    const h = "0x" + String(word).slice(-40);
    return /^0x0{40}$/.test(h) ? null : h;
  };

  // Function-first: a GovernedProxy answers beacon()/id() from its slots and a
  // BeaconResolver (in-place UUPS shim) answers from immutables — both resolve
  // the same way, and the slot read is only the fallback.
  const beaconCall = await call(addr, "0x59659e90"); // beacon()
  const idCall = await call(addr, "0xaf640d0f"); // id()

  let beacon = asAddress(beaconCall);
  let id = null;
  if (idCall !== null && idCall !== undefined) {
    const w = String(idCall);
    // a zero word means id 0 (the IBeacon-compat case) -> report null
    id = /^0x0{64}$/.test(w) || w === "0x" ? null : w;
  }
  if (!beacon) {
    const beaconWord = await getStorage(BEACON_SLOT);
    beacon = asAddress(beaconWord);
    if (!beacon) {
      return { beacon: null, id: null, implementation: null, isProxy: false };
    }
    if (id === null) {
      const idWord = await getStorage(ID_SLOT);
      id = idWord && !/^0x0{64}$/.test(idWord) ? idWord : null;
    }
  }

  // implementation(bytes32) for the proxy's id
  const selector = keccakSelector("implementation(bytes32)");
  const data = selector + (id ? id.slice(2) : "0".repeat(64));
  const implWord = await call(beacon, data);
  const implementation = asAddress(implWord);
  return { beacon, id, implementation, isProxy: true };
}

// keccak256(utf8(sig))[0:4] — small self-contained keccak-f for the selector,
// so the helper has no runtime dependency.
function keccakSelector(sig) {
  const bytes = new TextEncoder().encode(sig);
  const out = keccak256(bytes);
  return "0x" + [...out.slice(0, 4)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---- minimal Keccak-256 (only used to derive the 4-byte selector) ----------
// Keccak-f[1600] in JS; 32-bit lanes split into hi/lo.
const RC = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n,
  0x000000000000808bn, 0x0000000080000001n, 0x8000000080008081n, 0x8000000000008009n,
  0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n, 0x000000000000800an, 0x800000008000000an,
  0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];
const ROT = [0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15, 21, 8, 18, 2, 61, 56, 14];

function rotl(x, n) {
  const s = BigInt(n);
  const b = BigInt.asUintN(64, x);
  return ((b << s) | (b >> (64n - s))) & ((1n << 64n) - 1n);
}

function keccakF(a) {
  for (let round = 0; round < 24; round++) {
    const c = new Array(5);
    for (let x = 0; x < 5; x++) c[x] = a[x] ^ a[x + 5] ^ a[x + 10] ^ a[x + 15] ^ a[x + 20];
    const d = new Array(5);
    for (let x = 0; x < 5; x++) d[x] = c[(x + 4) % 5] ^ rotl(c[(x + 1) % 5], 1);
    for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) a[x + 5 * y] ^= d[x];
    // rho + pi
    const b = new Array(25).fill(0n);
    for (let x = 0; x < 5; x++) {
      for (let y = 0; y < 5; y++) {
        const idx = x + 5 * y;
        b[y + 5 * ((2 * x + 3 * y) % 5)] = rotl(a[idx], ROT[idx]);
      }
    }
    // chi
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        a[x + 5 * y] = b[x + 5 * y] ^ ((~b[((x + 1) % 5) + 5 * y]) & b[((x + 2) % 5) + 5 * y]);
        a[x + 5 * y] = BigInt.asUintN(64, a[x + 5 * y]);
      }
    }
    // iota
    a[0] ^= RC[round];
  }
}

function keccak256(bytes) {
  const rate = 136;
  // build the padded buffer at the next multiple of rate
  const total = Math.ceil((bytes.length + 1) / rate) * rate;
  const padded = new Uint8Array(total);
  padded.set(bytes);
  padded[bytes.length] = 0x01;
  padded[total - 1] ^= 0x80;
  const state = new Array(25).fill(0n);
  for (let off = 0; off < padded.length; off += rate) {
    for (let i = 0; i < rate / 8; i++) {
      let lane = 0n;
      for (let k = 7; k >= 0; k--) lane = (lane << 8n) | BigInt(padded[off + i * 8 + k]);
      state[i] ^= lane;
    }
    keccakF(state);
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 4; i++) {
    let lane = state[i];
    for (let k = 0; k < 8; k++) {
      out[i * 8 + k] = Number(lane & 0xffn);
      lane >>= 8n;
    }
  }
  return out;
}

/** Convenience: compute the pinned id for a name (keccak256(utf8(name))). */
export function idOf(name) {
  const out = keccak256(new TextEncoder().encode(name));
  return "0x" + [...out].map((b) => b.toString(16).padStart(2, "0")).join("");
}
