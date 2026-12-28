import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const PORT = 4179;
const BASE_URL = `http://127.0.0.1:${PORT}`;

function findBrowserExecutable() {
  const candidates = [
    process.env.PLAYWRIGHT_CHROME,
    "C:\\Users\\54428\\AppData\\Local\\ms-playwright\\chromium-1254\\chrome-win64\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  ].filter(Boolean);
  for (const exe of candidates) {
    if (fs.existsSync(exe)) return exe;
  }
  return undefined;
}

async function waitForServer(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Preview server did not become ready at ${url}`);
}

const viteBin = path.resolve("node_modules/vite/bin/vite.js");
const server = spawn(
  process.execPath,
  [viteBin, "preview", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"],
  {
    cwd: path.resolve("."),
    stdio: "pipe",
  },
);

let browser;
try {
  await waitForServer(BASE_URL);
  const executablePath = findBrowserExecutable();
  browser = await chromium.launch({ executablePath, headless: true });
  const context = await browser.newContext({ viewport: { width: 960, height: 640 } });
  const page = await context.newPage();

  const errors = [];
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
  });

  // 1) Home page loads cleanly
  await page.goto(`${BASE_URL}/#/home`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /进入游戏/ }).waitFor({ state: "visible", timeout: 8000 });

  // 2) AccountDialog: External Yggdrasil login flow (LittleSkin preset)
  await page.getByTitle(/玩家账户/).first().click();
  await page.getByRole("tab", { name: /外置登录/ }).click();
  await page.getByRole("button", { name: /填入 LittleSkin/ }).click();
  await page.getByLabel("邮箱或用户名").fill("demo_ygg@example.com");
  await page.getByLabel("密码").fill("mock-secret-pass");
  await page.getByRole("button", { name: /登录并切换/ }).click();
  await page.getByText("demo_ygg").first().waitFor({ state: "visible", timeout: 5000 });

  // 3) DiagnosticsDialog: Export diagnostic bundle
  await page.getByTitle(/运行环境/).first().click();
  await page.getByRole("button", { name: /导出诊断报告/ }).click();
  await page.getByText(/诊断报告已导出/).waitFor({ state: "visible", timeout: 5000 });
  await page.getByRole("button", { name: "关闭" }).last().click();

  // 4) InstancesPage: local modpack import trigger + export trigger in InstanceDrawer
  await page.goto(`${BASE_URL}/#/instances`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "导入整合包" }).waitFor({ state: "visible" });
  await page.getByRole("button", { name: "实例设置" }).first().click();
  await page.getByRole("tab", { name: /存档与维护/ }).click();
  await page.getByRole("button", { name: /导出整合包/ }).waitFor({ state: "visible" });
  await page.keyboard.press("Escape");

  // 5) Settings: Switch all 4 themes + check app update
  await page.goto(`${BASE_URL}/#/settings`, { waitUntil: "networkidle" });
  for (const label of ["主题 2", "主题 3", "主题 4", "主题 1"]) {
    await page.getByRole("radio", { name: new RegExp(label) }).click();
    await page.waitForTimeout(150);
  }
  await page.getByRole("tab", { name: /账户与关于/ }).click();
  await page.getByRole("button", { name: /检查更新/ }).click();
  await page.getByText(/当前已是最新版本|发现新版本/).waitFor({ state: "visible", timeout: 5000 });

  // 6) Secondary pages render with zero runtime errors
  for (const route of ["downloads", "mods", "backups", "skin"]) {
    await page.goto(`${BASE_URL}/#/${route}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(200);
  }

  assert.deepEqual(errors, [], `Unexpected runtime errors:\n${errors.join("\n")}`);
  console.log("E2E smoke passed: all core flows & 4 themes verified with 0 runtime errors.");
} finally {
  if (browser) await browser.close();
  server.kill();
}
