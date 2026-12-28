import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function walk(dir, predicate, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, predicate, out);
    else if (predicate(full)) out.push(full);
  }
  return out;
}

test("design tokens invariant: zero raw color literals outside tokens.css", () => {
  const cssFiles = walk(
    path.join(ROOT, "src"),
    (file) => file.endsWith(".css") && path.basename(file) !== "tokens.css",
  );
  const colorRe = /#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(/;
  const violations = [];
  for (const file of cssFiles) {
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (colorRe.test(line)) {
        violations.push(`${path.relative(ROOT, file)}:${idx + 1}: ${line.trim()}`);
      }
    });
  }
  assert.deepEqual(violations, [], `Found leaked raw colors:\n${violations.join("\n")}`);
});

test("typography invariant: zero unsupported font-weight 650 in CSS", () => {
  const cssFiles = walk(path.join(ROOT, "src"), (file) => file.endsWith(".css"));
  const violations = [];
  for (const file of cssFiles) {
    const raw = fs.readFileSync(file, "utf8");
    if (/font-weight:\s*650\b/.test(raw)) {
      violations.push(path.relative(ROOT, file));
    }
  }
  assert.deepEqual(violations, [], `Found broken font-weight 650 in: ${violations.join(", ")}`);
});

test("architecture invariant: monolith commands.rs & store.ts are decomposed", () => {
  assert.equal(
    fs.existsSync(path.join(ROOT, "src-tauri/src/commands.rs")),
    false,
    "src-tauri/src/commands.rs monolith must not exist",
  );
  assert.equal(
    fs.existsSync(path.join(ROOT, "src/store.ts")),
    false,
    "src/store.ts monolith must not exist",
  );
  const cmdModules = walk(path.join(ROOT, "src-tauri/src/commands"), (f) => f.endsWith(".rs"));
  assert.ok(cmdModules.length >= 8, `Expected >= 8 command modules, found ${cmdModules.length}`);
  const storeSlices = walk(path.join(ROOT, "src/store"), (f) => f.endsWith(".ts"));
  assert.ok(storeSlices.length >= 6, `Expected >= 6 store modules, found ${storeSlices.length}`);
  assert.equal(
    fs.existsSync(path.join(ROOT, "core/src/modrinth.rs")),
    false,
    "core/src/modrinth.rs monolith should remain split into core/src/modrinth/*",
  );
  assert.equal(
    fs.existsSync(path.join(ROOT, "core/src/download.rs")),
    false,
    "core/src/download.rs monolith should remain split into core/src/download/*",
  );
  const homeLines = fs.readFileSync(path.join(ROOT, "src/features/home/HomePage.tsx"), "utf8").split(/\r?\n/).length;
  assert.ok(homeLines < 300, `HomePage.tsx should stay concise (<300 lines), got ${homeLines}`);
  const modsLines = fs.readFileSync(path.join(ROOT, "src/features/mods/ModsPage.tsx"), "utf8").split(/\r?\n/).length;
  assert.ok(modsLines < 550, `ModsPage.tsx should stay concise (<550 lines), got ${modsLines}`);
  assert.equal(
    fs.existsSync(path.join(ROOT, "core/src/crash.rs")),
    true,
    "core/src/crash.rs crash diagnosis module must exist",
  );
  assert.equal(
    fs.existsSync(path.join(ROOT, "src/features/launch/crashActions.ts")),
    true,
    "src/features/launch/crashActions.ts crash remediation module must exist",
  );
});

test("security invariant: bootCache strips legacy OAuth tokens on read and write", async () => {
  const storage = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => {
        storage.set(k, String(v));
      },
      removeItem: (k) => {
        storage.delete(k);
      },
    },
  };

  const { readCachedBootstrap, writeCachedBootstrap } = await import(
    pathToFileURL(path.join(ROOT, "src/lib/bootCache.ts")).href
  );

  // Simulate legacy v0.1.8 cache containing plaintext accessToken / refreshToken.
  storage.set(
    "creeper-core-boot-cache-v1",
    JSON.stringify({
      config: {
        accounts: [
          {
            id: "msa-1",
            username: "Steve",
            uuid: "00000000-0000-0000-0000-000000000000",
            kind: "msa",
            createdAt: "2026-01-01T00:00:00Z",
            accessToken: "leaked-access",
            refreshToken: "leaked-refresh",
          },
        ],
      },
      versions: [],
      system: { os: "Windows" },
      mods: [],
    }),
  );

  const loaded = readCachedBootstrap();
  assert.ok(loaded);
  assert.equal("accessToken" in loaded.config.accounts[0], false);
  assert.equal("refreshToken" in loaded.config.accounts[0], false);
  const rewritten = storage.get("creeper-core-boot-cache-v1");
  assert.equal(rewritten.includes("leaked-access"), false);
  assert.equal(rewritten.includes("leaked-refresh"), false);

  // Also ensure writeCachedBootstrap strips tokens before writing.
  writeCachedBootstrap({
    ...loaded,
    config: {
      ...loaded.config,
      accounts: [
        {
          ...loaded.config.accounts[0],
          accessToken: "another-secret",
          refreshToken: "another-refresh",
        },
      ],
    },
  });
  const storedAfterWrite = storage.get("creeper-core-boot-cache-v1");
  assert.equal(storedAfterWrite.includes("another-secret"), false);
  assert.equal(storedAfterWrite.includes("another-refresh"), false);
});

test("format utilities: bytes, memory, elapsed, and instance labels", async () => {
  const { formatBytes, formatMemory, instanceLabel, loaderLabel } = await import(
    pathToFileURL(path.join(ROOT, "src/lib/format.ts")).href
  );
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(1024 * 1024), "1.0 MB");
  assert.equal(formatMemory(4096), "4 GB");
  assert.equal(loaderLabel("quilt"), "Quilt");
  assert.equal(loaderLabel("neoforge"), "NeoForge");
  assert.equal(instanceLabel("fabric-loader-0.16.9-1.21.1", "1.21.1", "fabric"), "1.21.1 · Fabric");
});

test("version consistency: all manifests match 0.2.0", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const tauri = JSON.parse(fs.readFileSync(path.join(ROOT, "src-tauri/tauri.conf.json"), "utf8"));
  const cargo = fs.readFileSync(path.join(ROOT, "Cargo.toml"), "utf8");
  const about = fs.readFileSync(
    path.join(ROOT, "src/features/settings/sections/AboutSection.tsx"),
    "utf8",
  );
  assert.equal(pkg.version, "0.2.0");
  assert.equal(tauri.version, "0.2.0");
  assert.match(cargo, /version\s*=\s*"0\.2\.0"/);
  assert.match(about, /FALLBACK_VERSION\s*=\s*"0\.2\.0"/);
});
