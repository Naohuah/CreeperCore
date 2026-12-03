import { chromium } from "playwright-core";
import path from "node:path";

const executablePath =
  process.env.CHROMIUM_PATH ||
  "C:\\Users\\54428\\AppData\\Local\\ms-playwright\\chromium-1254\\chrome-win64\\chrome.exe";
const base = "http://127.0.0.1:1420";
const routes = (process.env.ROUTES || "home,instances,downloads,mods,backups,skin,settings").split(",");
const width = Number(process.env.SHOT_WIDTH || 1280);
const height = Number(process.env.SHOT_HEIGHT || 800);

const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width, height } });
const consoleErrors = [];
page.on("pageerror", (error) => consoleErrors.push(String(error)));
page.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text()); });

for (const route of routes) {
  await page.goto(base + "/#/" + route, { waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  const report = await page.evaluate(() => {
    const issues = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth + 1) {
      issues.push("HORIZONTAL_OVERFLOW " + root.scrollWidth + ">" + root.clientWidth);
    }
    const visible = (el) => {
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
    };
    const nameOf = (el) =>
      (el.getAttribute("aria-label") || el.getAttribute("title") || el.textContent || "").trim();
    const buttons = [...document.querySelectorAll("button, [role=button], a")];
    const unnamed = buttons.filter((el) => visible(el) && !nameOf(el)).slice(0, 12);
    for (const el of unnamed) {
      issues.push("UNNAMED_BUTTON " + (el.className || el.tagName));
    }
    const tiny = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const text = (node.textContent || "").trim();
      if (!text) continue;
      const parent = node.parentElement;
      if (!parent || !visible(parent)) continue;
      const size = parseFloat(getComputedStyle(parent).fontSize);
      if (size && size < 10.4) tiny.push(size + "px " + text.slice(0, 26));
      if (tiny.length > 10) break;
    }
    for (const item of tiny) issues.push("TINY_TEXT " + item);
    const clipped = [];
    for (const el of document.querySelectorAll("h1, h2, h3, .stage *")) {
      if (!visible(el)) continue;
      if (el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflowX === "visible") {
        const text = (el.textContent || "").trim();
        if (text.length > 0 && el.children.length === 0) {
          clipped.push(text.slice(0, 24));
        }
      }
      if (clipped.length > 8) break;
    }
    for (const item of clipped) issues.push("CLIPPED_TEXT " + item);
    return issues;
  });
  console.log("\n== " + route + " ==");
  if (report.length === 0) console.log("ok");
  for (const issue of report) console.log(" -", issue);
}
if (consoleErrors.length) {
  console.log("\nCONSOLE ERRORS:");
  for (const error of [...new Set(consoleErrors)].slice(0, 15)) console.log(" -", error);
}
await browser.close();
