import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("mods issue diagnostics: normalization, conflict detection, and summaries", async () => {
  const {
    normalizeModFile,
    modIssues,
    modHasIssue,
    modWarningLabels,
    summarizeIssueKinds,
  } = await import(pathToFileURL(path.join(ROOT, "src/features/mods/issues.ts")).href);

  assert.equal(normalizeModFile("Sodium-0.6.0.jar.disabled"), "sodium-0.6.0.jar");
  assert.equal(normalizeModFile("Sodium-0.6.0.jar"), "sodium-0.6.0.jar");

  const clean = {
    fileName: "sodium.jar",
    path: "/mods/sodium.jar",
    name: "Sodium",
    modId: "sodium",
    version: "0.6.0",
    description: null,
    authors: [],
    loader: "fabric",
    enabled: true,
    size: 1000,
    modified: 1,
    missingDependencies: [],
    dependencyIssues: [],
    conflicts: [],
    duplicate: false,
    readError: null,
  };
  assert.equal(modHasIssue(clean), false);
  assert.deepEqual(modIssues(clean), []);

  const broken = {
    ...clean,
    fileName: "iris.jar",
    name: "Iris",
    missingDependencies: ["fabric-api", "sodium", "indium"],
    conflicts: ["与 optifine 冲突"],
    duplicate: true,
  };
  assert.equal(modHasIssue(broken), true);
  assert.equal(modIssues(broken).length, 3);
  assert.ok(modWarningLabels(broken)[0].includes("等 3 项"));
  assert.ok(summarizeIssueKinds([clean, broken]).includes("缺少依赖 1"));
  assert.ok(summarizeIssueKinds([clean, broken]).includes("存在冲突 1"));
});

test("settingsDraft: validation, diffing, and SettingsUpdate conversion", async () => {
  const {
    draftFromConfig,
    draftEquals,
    toSettingsUpdate,
    validateDraft,
  } = await import(
    pathToFileURL(path.join(ROOT, "src/features/settings/settingsDraft.ts")).href
  );

  const baseConfig = {
    configVersion: 4,
    gameDir: "C:\\Games\\.minecraft",
    selectedVersion: null,
    accounts: [],
    activeAccountId: null,
    javaPath: "C:\\Java\\bin\\java.exe",
    memoryMb: 4096,
    jvmArgs: "",
    width: 854,
    height: 480,
    fullscreen: false,
    downloadSource: "official",
    communitySource: "official",
    downloadConcurrency: 16,
    isolateVersions: true,
    versionSettings: {},
    closeAfterLaunch: false,
    minimizeOnLaunch: false,
    backgroundAnimation: true,
    showLogOnCrash: true,
    autoBackupBeforeLaunch: false,
    lastPage: "home",
  };

  const draft = draftFromConfig(baseConfig);
  assert.deepEqual(validateDraft(draft), {});
  assert.equal(draftEquals(draft, { ...draft }), true);
  assert.equal(draftEquals(draft, { ...draft, memoryMb: 6144 }), false);

  const invalid = validateDraft({
    ...draft,
    gameDir: "relative/path",
    javaPath: "C:\\Java\\bin\\notjava.txt",
    memoryMb: 256,
    width: 100,
    downloadConcurrency: 99,
  });
  assert.ok(invalid.gameDir);
  assert.ok(invalid.javaPath);
  assert.ok(invalid.memoryMb);
  assert.ok(invalid.width);
  assert.ok(invalid.downloadConcurrency);

  const update = toSettingsUpdate({ ...draft, javaPath: "   " });
  assert.equal(update.javaPath, null);
});

test("format utilities: accountKindLabel supports MSA, external authlib, and offline", async () => {
  const { accountKindLabel } = await import(
    pathToFileURL(path.join(ROOT, "src/lib/format.ts")).href
  );
  assert.equal(accountKindLabel("msa"), "Microsoft 账户");
  assert.equal(accountKindLabel("authlib", "LittleSkin"), "外置登录 · LittleSkin");
  assert.equal(accountKindLabel("authlib"), "外置登录");
  assert.equal(accountKindLabel("offline"), "离线账户");
});
