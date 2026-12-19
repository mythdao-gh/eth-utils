/**
 * @mythdao/ext-build — generic extension packaging pipeline: one vite/crx build,
 * per-browser materialization (chromium + firefox), store-ready zips, and
 * sideload instructions. Zero dependencies; usable by wallitify, autolift,
 * or any MV3 extension consumer.
 *
 * Strategy: build ONCE (the content/UI/background assets are
 * browser-identical), then rewrite the manifest per target. Firefox gets
 * background.scripts (ESM event page, FF >= 121) instead of
 * service_worker, plus browser_specific_settings.gecko (the id is also
 * what enables chrome.storage.sync).
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

/**
 * @typedef {Object} GeckoOptions
 * @property {string} id - Stable extension id, e.g. "wallitify@gkgo" — required by AMO and storage.sync.
 * @property {string} [strictMinVersion] - default 121.0 (ESM background scripts)
 */

/** Rewrite a built MV3 manifest for Firefox. Pure. */
export function firefoxifyManifest(manifest, gecko) {
  const out = JSON.parse(JSON.stringify(manifest));
  const bg = out.background;
  if (bg?.service_worker) {
    // crxjs emits a static-import loader; as a module background script the
    // import works unchanged in Firefox's event page.
    out.background = { scripts: [bg.service_worker], type: bg.type ?? "module" };
  }
  out.browser_specific_settings = {
    gecko: { id: gecko.id, strict_min_version: gecko.strictMinVersion ?? "121.0" },
  };
  return out;
}

/**
 * @typedef {Object} MaterializeOptions
 * @property {string} distDir @property {string} outDir @property {string} geckoId
 * @property {("chromium"|"firefox")[]} [targets] @property {string} [strictMinVersion]
 */

/** Copy a built dist into per-target directories with per-target manifests. */
export function materialize(opts) {
  const targets = opts.targets ?? ["chromium", "firefox"];
  const manifestPath = path.join(opts.distDir, "manifest.json");
  if (!existsSync(manifestPath)) throw new Error(`no built manifest at ${manifestPath} — run the vite build first`);
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const written = [];
  for (const target of targets) {
    const dir = path.join(opts.outDir, target);
    rmSync(dir, { recursive: true, force: true });
    cpSync(opts.distDir, dir, { recursive: true });
    if (target === "firefox") {
      writeFileSync(
        path.join(dir, "manifest.json"),
        JSON.stringify(firefoxifyManifest(manifest, { id: opts.geckoId, strictMinVersion: opts.strictMinVersion }), null, 2),
      );
    }
    written.push(dir);
  }
  return written;
}

/**
 * @typedef {Object} PackageOptions
 * @property {string} outDir - where materialize() wrote the per-target dirs
 * @property {string} name @property {string} version
 * @property {("chromium"|"firefox")[]} [targets]
 */

/**
 * Zip each target dir for store upload (Chrome Web Store / AMO both accept
 * zip; rename to .xpi for Firefox if preferred) and write sideload docs.
 * Returns the artifact paths.
 */
export function packageTargets(opts) {
  const targets = opts.targets ?? ["chromium", "firefox"];
  const artifacts = [];
  for (const target of targets) {
    const dir = path.join(opts.outDir, target);
    if (!existsSync(path.join(dir, "manifest.json"))) throw new Error(`materialize first: ${dir} has no manifest`);
    const zipPath = path.join(opts.outDir, `${opts.name}-${opts.version}-${target}.zip`);
    rmSync(zipPath, { force: true });
    execFileSync("zip", ["-qr", "-X", zipPath, "."], { cwd: dir });
    artifacts.push(zipPath);
  }
  writeFileSync(path.join(opts.outDir, "SIDELOADING.md"), sideloadReadme(opts), "utf8");
  return artifacts;
}

function sideloadReadme(opts) {
  const v = `${opts.name} ${opts.version}`;
  return `# Sideloading ${v}

## Chromium (developer mode)
1. Open chrome://extensions
2. Enable "Developer mode" (top right)
3. "Load unpacked" → select the \`chromium/\` directory next to this file

## Firefox (temporary)
1. Open about:debugging#/runtime/this-firefox
2. "Load Temporary Add-on…" → select \`firefox/manifest.json\`
Note: temporary add-ons are removed on browser restart. Permanent
installation requires an AMO-signed build: upload
\`${opts.name}-${opts.version}-firefox.zip\` at
https://addons.mozilla.org/developers/ (choose "self-hosted"/unlisted for
a signed .xpi without store listing).

## Store publishing
- Chrome Web Store: upload \`${opts.name}-${opts.version}-chromium.zip\`
  at https://chrome.google.com/webstore/devconsole
- Firefox AMO: upload \`${opts.name}-${opts.version}-firefox.zip\` at
  https://addons.mozilla.org/developers/addon/submit/
`;
}

/* ------------------------------- CLI ------------------------------- */

export function runCli(argv) {
  const arg = (name) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const dist = arg("dist") ?? "dist";
  const out = arg("out") ?? "artifacts";
  const name = arg("name");
  const version = arg("version");
  const geckoId = arg("gecko-id");
  const targets = (arg("targets") ?? "chromium,firefox").split(",");
  if (!name || !version || !geckoId) {
    console.error("usage: extbuild --dist dist --out artifacts --name NAME --version V --gecko-id ID [--targets a,b]");
    process.exit(2);
  }
  materialize({ distDir: dist, outDir: out, geckoId, targets });
  const zips = packageTargets({ outDir: out, name, version, targets });
  for (const z of zips) console.log(z);
}
