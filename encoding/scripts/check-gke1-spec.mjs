// Drift guard: the vendored spec must equal the qrly canonical copy when
// that checkout is present locally (skipped on machines without it).
import { readFileSync, existsSync } from "node:fs";
const CANONICAL = process.env.QRLY_GKE1_SPEC ?? "/Users/grahamkelly/Code/qrly/spec/gke1.json";
const OURS = new URL("../spec/gke1.json", import.meta.url);
if (!existsSync(CANONICAL)) {
  console.log("qrly checkout absent — skipping canonical drift check");
  process.exit(0);
}
const a = readFileSync(CANONICAL, "utf8");
const b = readFileSync(OURS, "utf8");
if (a !== b) {
  console.error("GKE1 spec drift: utils/encoding/spec/gke1.json != qrly spec/gke1.json — re-vendor deliberately");
  process.exit(1);
}
console.log("GKE1 spec in sync (v1)");
