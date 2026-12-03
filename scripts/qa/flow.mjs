import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import path from "node:path";

const executablePath =
  process.env.CHROMIUM_PATH ||
  "C:\\Users\\54428\\AppData\\Local\\ms-playwright\\chromium-1254\\chrome-win64\\chrome.exe";
const base = "http://127.0.0.1:1420";
const outDir = path.resolve(process.env.OUT_DIR || "shots/flow");
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
const errors = [];
page.on("pageerror", (err) => errors.push(String(err)));
page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });

const shot = async (name) => {
  await page.screenshot({ path: path.join(outDir, name + ".png") });
  console.log("saved", name);
};

await page.goto(base + "/#/home", { waitUntil: "networkidle" });
await page.waitForTimeout(1200);
await shot("01-home");

// Launch flow (may show mod-conflict confirm first)
await page.getByRole("button", { name: /进入游戏/ }).click();
await page.waitForTimeout(900);
await shot("02-launch-confirm");
const proceed = page.getByRole("button", { name: /仍然启动/ });
if (await proceed.count()) {
  await proceed.click();
}
await page.waitForTimeout(1400);
await shot("03-launching");
await page.waitForTimeout(3400);
await shot("04-launched");
await page.waitForTimeout(2200);
await shot("05-game-pill");

// Command palette
await page.keyboard.press("Control+k");
await page.waitForTimeout(500);
await shot("06-palette");
await page.keyboard.type("浅色");
await page.waitForTimeout(400);
await shot("07-palette-filter");
await page.keyboard.press("Enter");
await page.waitForTimeout(1000);
await shot("08-light-home");

// Back to dark
await page.keyboard.press("Control+k");
await page.waitForTimeout(400);
await page.keyboard.type("深色");
await page.waitForTimeout(300);
await page.keyboard.press("Enter");
await page.waitForTimeout(800);
await shot("09-dark-again");

// Stop game from pill menu
const more = page.locator('[aria-label="更多"]').first();
if (await more.count()) {
  await more.click();
  await page.waitForTimeout(300);
  await shot("10-pill-menu");
  const stop = page.getByRole("menuitem", { name: "停止游戏" });
  if (await stop.count()) await stop.click();
  await page.waitForTimeout(1200);
  await shot("11-after-stop");
}

if (errors.length) {
  console.log("PAGE ERRORS:");
  for (const error of [...new Set(errors)].slice(0, 20)) console.log(" -", error);
}
await browser.close();