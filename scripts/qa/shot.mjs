import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import path from "node:path";

const executablePath =
  process.env.CHROMIUM_PATH ||
  "C:\\Users\\54428\\AppData\\Local\\ms-playwright\\chromium-1254\\chrome-win64\\chrome.exe";
const base = process.env.BASE_URL || "http://127.0.0.1:1420";
const outDir = process.env.OUT_DIR || path.resolve("shots");
const width = Number(process.env.SHOT_WIDTH || 1280);
const height = Number(process.env.SHOT_HEIGHT || 800);
const routes = (process.env.ROUTES || "home,instances,downloads,mods,backups,skin,settings").split(",");
const theme = process.env.THEME;

mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
if (theme) {
  await page.addInitScript((mode) => {
    window.localStorage.setItem(
      "creeper-theme-v1",
      JSON.stringify({ mode, accent: "green", background: null, dim: 0.35, motion: "system" }),
    );
  }, theme);
}
const errors = [];
page.on("pageerror", (err) => errors.push(String(err)));
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});

for (const route of routes) {
  await page.goto(base + "/#/" + route, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  const file = path.join(outDir, `${route}-${width}x${height}.png`);
  await page.screenshot({ path: file });
  console.log("saved", file);
}
if (errors.length) {
  console.log("PAGE ERRORS:");
  for (const e of [...new Set(errors)].slice(0, 20)) console.log(" -", e);
}
await browser.close();