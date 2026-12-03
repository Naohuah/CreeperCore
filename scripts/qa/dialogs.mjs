import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import path from "node:path";

const executablePath =
  process.env.CHROMIUM_PATH ||
  "C:\\Users\\54428\\AppData\\Local\\ms-playwright\\chromium-1254\\chrome-win64\\chrome.exe";
const base = "http://127.0.0.1:1420";
const outDir = path.resolve(process.env.OUT_DIR || "shots/dialogs");
mkdirSync(outDir, { recursive: true });
const width = Number(process.env.SHOT_WIDTH || 1280);
const height = Number(process.env.SHOT_HEIGHT || 800);

const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width, height } });
const errors = [];
page.on("pageerror", (error) => errors.push(String(error)));
page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
const shot = async (name) => {
  await page.screenshot({ path: path.join(outDir, name + ".png") });
  console.log("saved", name);
};
const goto = async (route) => {
  await page.goto(base + "/#/" + route, { waitUntil: "networkidle" });
  await page.waitForTimeout(900);
};

// instance drawer
await goto("instances");
await page.locator('[aria-label="实例设置"]').first().click();
await page.waitForTimeout(700);
await shot("instance-drawer");
await page.keyboard.press("Escape");
await page.waitForTimeout(400);

// downloads mods tab + project drawer
await goto("downloads");
await page.getByRole("tab", { name: /Mod/ }).click();
await page.waitForTimeout(2200);
await shot("downloads-mods");
const project = page.locator('[aria-label^="查看 "]').first();
if (await project.count()) {
  await project.click();
  await page.waitForTimeout(1200);
  await shot("project-drawer");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
}

// mod detail dialog
await goto("mods");
const mod = page.locator('[title^="查看 "]').first();
if (await mod.count()) {
  await mod.click();
  await page.waitForTimeout(700);
  await shot("mod-detail");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
}

// create backup dialog
await goto("backups");
const create = page.getByRole("button", { name: /创建备份/ }).first();
if (await create.count()) {
  await create.click();
  await page.waitForTimeout(700);
  await shot("create-backup");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
}

// account dialog
await goto("home");
await page.locator('[aria-label^="切换账户"], [aria-label="创建或登录账户"]').first().click();
await page.waitForTimeout(800);
await shot("account-dialog");
await page.keyboard.press("Escape");
await page.waitForTimeout(400);

// settings scrolled to bottom
await goto("settings");
await page.mouse.wheel(0, 2400);
await page.waitForTimeout(800);
await shot("settings-bottom");

if (errors.length) {
  console.log("PAGE ERRORS:");
  for (const error of [...new Set(errors)].slice(0, 20)) console.log(" -", error);
}
await browser.close();