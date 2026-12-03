import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import path from "node:path";

const executablePath =
  process.env.CHROMIUM_PATH ||
  "C:\\Users\\54428\\AppData\\Local\\ms-playwright\\chromium-1254\\chrome-win64\\chrome.exe";
const base = "http://127.0.0.1:1420";
const outDir = path.resolve(process.env.OUT_DIR || "shots/actions2");
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("pageerror", (error) => errors.push(String(error)));
page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
const shot = async (name) => { await page.screenshot({ path: path.join(outDir, name + ".png") }); console.log("saved", name); };

await page.goto(base + "/#/home", { waitUntil: "networkidle" });
await page.waitForTimeout(900);
await page.locator('[aria-label^="切换账户"], [aria-label="创建或登录账户"]').first().click();
await page.waitForTimeout(700);
const username = page.getByLabel("离线账户用户名");
await username.fill("TestPlayer");
await page.waitForTimeout(400);
await shot("01-account-filled");
await page.getByRole("button", { name: /创建并切换/ }).click();
await page.waitForTimeout(1400);
await shot("02-account-created");
await page.keyboard.press("Escape");
await page.waitForTimeout(400);

await page.goto(base + "/#/settings", { waitUntil: "networkidle" });
await page.waitForTimeout(900);
await page.mouse.move(850, 420);
await page.mouse.wheel(0, 2400);
await page.waitForTimeout(800);
await shot("03-settings-scrolled");
await page.mouse.wheel(0, 2000);
await page.waitForTimeout(800);
await shot("04-settings-bottom");

const slider = page.getByLabel("全局内存分配");
if (await slider.count()) {
  await slider.focus();
  for (let index = 0; index < 8; index += 1) await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(500);
  await shot("05-settings-dirty");
  const save = page.getByRole("button", { name: /保存更改/ }).first();
  if ((await save.count()) && (await save.isEnabled())) {
    await save.click();
    await page.waitForTimeout(1400);
    await shot("06-settings-saved");
  } else {
    console.log("save button not enabled");
  }
} else {
  console.log("slider not found");
}

if (errors.length) {
  console.log("PAGE ERRORS:");
  for (const error of [...new Set(errors)].slice(0, 20)) console.log(" -", error);
}
await browser.close();