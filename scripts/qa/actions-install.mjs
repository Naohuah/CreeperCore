import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import path from "node:path";

const executablePath =
  process.env.CHROMIUM_PATH ||
  "C:\\Users\\54428\\AppData\\Local\\ms-playwright\\chromium-1254\\chrome-win64\\chrome.exe";
const base = "http://127.0.0.1:1420";
const outDir = path.resolve(process.env.OUT_DIR || "shots/actions");
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("pageerror", (error) => errors.push(String(error)));
page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
const shot = async (name) => { await page.screenshot({ path: path.join(outDir, name + ".png") }); console.log("saved", name); };
const goto = async (route) => { await page.goto(base + "/#/" + route, { waitUntil: "networkidle" }); await page.waitForTimeout(900); };

// install a game version
await goto("downloads");
const install = page.getByRole("button", { name: /^安装$/ }).first();
if (await install.count()) {
  await install.click();
  await page.waitForTimeout(1700);
  await shot("01-install-dock");
  const cancel = page.getByRole("button", { name: /^取消$/ }).first();
  if (await cancel.count()) await cancel.click();
  await page.waitForTimeout(900);
  await shot("02-install-cancelled");
}

// toggle a mod
await goto("mods");
const toggle = page.getByRole("switch").first();
if (await toggle.count()) {
  await toggle.click();
  await page.waitForTimeout(800);
  await shot("03-mod-toggle");
}

// create a backup
await goto("backups");
const create = page.getByRole("button", { name: /创建备份/ }).first();
if (await create.count()) {
  await create.click();
  await page.waitForTimeout(600);
  const start = page.getByRole("button", { name: /开始备份/ }).first();
  if (await start.count()) await start.click();
  await page.waitForTimeout(1600);
  await shot("04-backup-created");
}

// create an offline account
await goto("home");
await page.locator('[aria-label^="切换账户"], [aria-label="创建或登录账户"]').first().click();
await page.waitForTimeout(700);
const username = page.getByPlaceholder("3-16 位字母、数字或下划线");
if (await username.count()) {
  await username.fill("TestPlayer");
  await page.waitForTimeout(300);
  const submit = page.getByRole("button", { name: /创建并切换/ }).first();
  if (await submit.count()) await submit.click();
  await page.waitForTimeout(1400);
  await shot("05-account-created");
  await page.keyboard.press("Escape");
}

// settings: scroll + save a change
await goto("settings");
await page.mouse.move(800, 500);
await page.mouse.wheel(0, 1800);
await page.waitForTimeout(800);
await shot("06-settings-scrolled");
const widthInput = page.getByLabel("游戏窗口宽度");
if (await widthInput.count()) {
  await widthInput.fill("1280");
  await page.waitForTimeout(400);
  const save = page.getByRole("button", { name: /保存更改/ }).first();
  if (await save.count()) {
    await save.click();
    await page.waitForTimeout(1200);
    await shot("07-settings-saved");
  }
}

if (errors.length) {
  console.log("PAGE ERRORS:");
  for (const error of [...new Set(errors)].slice(0, 20)) console.log(" -", error);
}
await browser.close();