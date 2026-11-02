// extbuild unit tests: manifest transform + materialize + package on a fake dist.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { firefoxifyManifest, materialize, packageTargets } from "../src/index.js";

const BASE_MANIFEST = {
  manifest_version: 3,
  name: "Test",
  version: "0.0.1",
  background: { service_worker: "service-worker-loader.js", type: "module" },
  content_scripts: [{ matches: ["<all_urls>"], js: ["content.js"] }],
};

test("firefoxifyManifest: SW → ESM scripts + gecko settings", () => {
  const ff = firefoxifyManifest(BG_MANIFEST(), { id: "test@gkgo" });
  assert.deepEqual(ff.background, { scripts: ["service-worker-loader.js"], type: "module" });
  assert.equal(ff.browser_specific_settings.gecko.id, "test@gkgo");
  assert.equal(ff.browser_specific_settings.gecko.strict_min_version, "121.0");
  assert.equal(ff.manifest_version, 3);
  assert.equal(ff.background.service_worker, undefined);
  // input untouched (pure)
  assert.equal(BASE_MANIFEST.background.service_worker, "service-worker-loader.js");
});

function BG_MANIFEST() {
  return JSON.parse(JSON.stringify(BASE_MANIFEST));
}

function fakeDist() {
  const dir = mkdtempSync(path.join(tmpdir(), "extbuild-"));
  const dist = path.join(dir, "dist");
  mkdirSync(dist, { recursive: true });
  writeFileSync(path.join(dist, "manifest.json"), JSON.stringify(BG_MANIFEST()));
  writeFileSync(path.join(dist, "content.js"), "// content");
  mkdirSync(path.join(dist, "assets"));
  writeFileSync(path.join(dist, "assets", "index.js"), "// bundle");
  return { dir, dist };
}

test("materialize: per-target dirs, firefox manifest rewritten, chromium untouched", () => {
  const { dir, dist } = fakeDist();
  const out = path.join(dir, "artifacts");
  materialize({ distDir: dist, outDir: out, geckoId: "test@gkgo" });
  const chromium = JSON.parse(readFileSync(path.join(out, "chromium", "manifest.json"), "utf8"));
  const firefox = JSON.parse(readFileSync(path.join(out, "firefox", "manifest.json"), "utf8"));
  assert.equal(chromium.background.service_worker, "service-worker-loader.js");
  assert.deepEqual(firefox.background, { scripts: ["service-worker-loader.js"], type: "module" });
  assert.equal(firefox.browser_specific_settings.gecko.id, "test@gkgo");
  assert.ok(existsSync(path.join(out, "firefox", "assets", "index.js")), "assets copied");
});

test("packageTargets: zips + sideload readme", () => {
  const { dir, dist } = fakeDist();
  const out = path.join(dir, "artifacts");
  materialize({ distDir: dist, outDir: out, geckoId: "test@gkgo" });
  const zips = packageTargets({ outDir: out, name: "test", version: "0.0.1" });
  assert.deepEqual(
    zips.map((z) => path.basename(z)).sort(),
    ["test-0.0.1-chromium.zip", "test-0.0.1-firefox.zip"],
  );
  for (const z of zips) assert.ok(existsSync(z));
  const readme = readFileSync(path.join(out, "SIDELOADING.md"), "utf8");
  assert.match(readme, /chrome:\/\/extensions/);
  assert.match(readme, /about:debugging/);
});

test("materialize fails loudly without a built manifest", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "extbuild-"));
  assert.throws(
    () => materialize({ distDir: path.join(dir, "nope"), outDir: path.join(dir, "o"), geckoId: "x@y" }),
    /no built manifest/,
  );
});
