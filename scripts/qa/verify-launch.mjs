import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import path from "node:path";
const base = "http://127.0.0.1:1420";
const outDir = path.resolve("shots/verify2");
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ executablePath: "C:\\Users\\54428\\AppData\\Local\\ms-playwright\\chromium-1254\\chrome-win64\\chrome.exe", headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
const shot = async (n) => { await page.screenshot({ path: path.join(outDir, n + ".png") }); console.log("saved", n); };

await page.goto(base + "/#/instances", { waitUntil: "networkidle" });
await page.waitForTimeout(900);
await page.getByRole("button", { name: /进入游戏/ }).first().click();
await page.waitForTimeout(800);
const proceed = page.getByRole("button", { name: /仍然启动/ });
if (await proceed.count()) await proceed.click();
await page.waitForTimeout(7200);
await shot("01-instances-running");
const more = page.locator('[aria-label="更多"]').first();
console.log("more buttons:", await page.locator('[aria-label="更多"]').count());
if (await more.count()) { await more.click(); await page.waitForTimeout(400); }
const stop = page.getByRole("menuitem", { name: "停止游戏" });
if (await stop.count()) {
  await stop.click();
  await page.waitForTimeout(700);
  await shot("02-stop-confirm");
  const cancel = page.getByRole("button", { name: "继续游戏" });
  if (await cancel.count()) await cancel.click();
  await page.waitForTimeout(400);
} else { console.log("stop not found"); }

await page.goto(base + "/#/mods", { waitUntil: "networkidle" });
await page.waitForTimeout(900);
await shot("03-mods");
await page.goto(base + "/#/skin", { waitUntil: "networkidle" });
await page.waitForTimeout(900);
await shot("04-skin");
if (errors.length) { console.log("PAGE ERRORS:"); for (const e of [...new Set(errors)].slice(0,10)) console.log(" -", e); }
await browser.close();