import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import path from "node:path";

const executablePath =
  process.env.CHROMIUM_PATH ||
  "C:\\Users\\54428\\AppData\\Local\\ms-playwright\\chromium-1254\\chrome-win64\\chrome.exe";
const base = "http://127.0.0.1:1420";
const outDir = path.resolve("docs/screenshots");
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath, headless: true });
const errors = [];

async function run(theme, full) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
  if (theme === "dark") {
    await page.addInitScript(() => {
      window.localStorage.setItem(
        "creeper-theme-v1",
        JSON.stringify({ mode: "dark", accent: "green", background: null, dim: 0.35, motion: "system" }),
      );
    });
  }
  const shot = async (name) => {
    await page.screenshot({ path: path.join(outDir, "0.1.7-" + name + ".png") });
    console.log("saved", name);
  };
  const goto = async (route) => {
    await page.goto(base + "/#/" + route, { waitUntil: "networkidle" });
    await page.waitForTimeout(1000);
  };

  await goto("home");
  await shot(theme === "dark" ? "dark" : "home");

  if (!full) {
    await goto("downloads");
    await shot("downloads-dark");
    await goto("settings");
    await shot("settings-dark");
    await context.close();
    return;
  }

  // palette
  await page.keyboard.press("Control+k");
  await page.waitForTimeout(500);
  await shot("palette");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);

  // launching overlay
  await page.getByRole("button", { name: /进入游戏/ }).click();
  await page.waitForTimeout(800);
  const proceed = page.getByRole("button", { name: /仍然启动/ });
  if (await proceed.count()) await proceed.click();
  await page.waitForTimeout(1300);
  await shot("launching");
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(900);

  // instances + drawer
  await goto("instances");
  await shot("instances");
  const settingsButton = page.locator('[aria-label="实例设置"]').first();
  if (await settingsButton.count()) {
    await settingsButton.click();
    await page.waitForTimeout(800);
    await shot("instance-drawer");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
  }

  // downloads game
  await goto("downloads");
  await shot("downloads");

  // downloads mods + project drawer
  await page.getByRole("tab", { name: /Mod/ }).click();
  await page.waitForTimeout(2200);
  await shot("resource-center");
  const project = page.locator('[aria-label^="查看 "]').first();
  if (await project.count()) {
    await project.click();
    await page.waitForTimeout(1200);
    await shot("project-drawer");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
  }

  // mods
  await goto("mods");
  await shot("mods");
  const mod = page.locator('[title^="查看 "]').first();
  if (await mod.count()) {
    await mod.click();
    await page.waitForTimeout(700);
    await shot("mod-detail");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
  }

  // backups
  await goto("backups");
  await shot("backups");

  // skin
  await goto("skin");
  await shot("skin");

  // settings top + bottom
  await goto("settings");
  await shot("settings");
  await page.mouse.move(850, 420);
  await page.mouse.wheel(0, 99999);
  await page.waitForTimeout(700);
  await shot("settings-bottom");

  // account dialog
  await goto("home");
  await page.locator('[aria-label^="切换账户"], [aria-label="创建或登录账户"]').first().click();
  await page.waitForTimeout(800);
  await shot("account-dialog");
  await page.keyboard.press("Escape");

  await context.close();
}

await run("light", true);
await run("dark", false);
if (errors.length) {
  console.log("PAGE ERRORS:");
  for (const error of [...new Set(errors)].slice(0, 20)) console.log(" -", error);
}
await browser.close();