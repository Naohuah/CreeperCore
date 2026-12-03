import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import path from "node:path";

const executablePath = "C:\\Users\\54428\\AppData\\Local\\ms-playwright\\chromium-1254\\chrome-win64\\chrome.exe";
const base = "http://127.0.0.1:1420";
const outDir = path.resolve("shots/verify");
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
const shot = async (n) => { await page.screenshot({ path: path.join(outDir, n + ".png") }); console.log("saved", n); };

// focus ring: tab through titlebar/home
await page.goto(base + "/#/home", { waitUntil: "networkidle" });
await page.waitForTimeout(900);
for (let i = 0; i < 3; i += 1) await page.keyboard.press("Tab");
await page.waitForTimeout(300);
await shot("01-focus-titlebar");
for (let i = 0; i < 8; i += 1) await page.keyboard.press("Tab");
await page.waitForTimeout(300);
await shot("02-focus-home");

// light home
await page.evaluate(() => {
  window.localStorage.setItem("creeper-theme-v1", JSON.stringify({ mode: "light", accent: "green", background: null, dim: 0.35, motion: "system" }));
});
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(900);
await shot("03-light-home");

// palette tab then esc
await page.keyboard.press("Control+k");
await page.waitForTimeout(400);
await page.keyboard.press("Tab");
await page.keyboard.press("Tab");
await page.waitForTimeout(200);
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
const paletteOpen = await page.locator('[aria-label="搜索或跳转"][role="dialog"]').count();
console.log("palette after esc (expect 0):", paletteOpen);
await shot("04-after-palette-esc");

// settings header
await page.goto(base + "/#/settings", { waitUntil: "networkidle" });
await page.waitForTimeout(900);
await shot("05-settings-header");

// nested dialog esc
await page.goto(base + "/#/home", { waitUntil: "networkidle" });
await page.waitForTimeout(900);
await page.locator('[aria-label^="切换账户"], [aria-label="创建或登录账户"]').first().click();
await page.waitForTimeout(700);
await page.locator('[aria-label^="删除账户"]').first().click();
await page.waitForTimeout(700);
await shot("06-nested-confirm");
await page.keyboard.press("Escape");
await page.waitForTimeout(500);
const dialogs = await page.locator('[role="dialog"]').count();
console.log("dialogs after esc (expect 1 account dialog):", dialogs);
await shot("07-after-nested-esc");
await page.keyboard.press("Escape");

// stop confirmation after launch
await page.goto(base + "/#/instances", { waitUntil: "networkidle" });
await page.waitForTimeout(800);
await page.getByRole("button", { name: /进入游戏/ }).first().click();
await page.waitForTimeout(800);
const proceed = page.getByRole("button", { name: /仍然启动/ });
if (await proceed.count()) await proceed.click();
await page.waitForTimeout(4500);
const more = page.locator('[aria-label="更多"]').first();
if (await more.count()) { await more.click(); await page.waitForTimeout(300); }
const stop = page.getByRole("menuitem", { name: "停止游戏" });
if (await stop.count()) { await stop.click(); await page.waitForTimeout(600); await shot("08-stop-confirm"); }
else { console.log("stop menu item not found"); }

if (errors.length) { console.log("PAGE ERRORS:"); for (const e of [...new Set(errors)].slice(0, 10)) console.log(" -", e); }
await browser.close();