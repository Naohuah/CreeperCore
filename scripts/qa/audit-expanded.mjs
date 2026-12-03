import { chromium } from "playwright-core";
const base = "http://127.0.0.1:1420";
const browser = await chromium.launch({ executablePath: "C:\\Users\\54428\\AppData\\Local\\ms-playwright\\chromium-1254\\chrome-win64\\chrome.exe", headless: true });
for (const width of [1000, 960, 880]) {
  const context = await browser.newContext({ viewport: { width, height: 650 } });
  const page = await context.newPage();
  await page.addInitScript(() => window.localStorage.setItem("creeper-sidebar-collapsed", "0"));
  for (const route of ["home","instances","downloads","mods","backups","skin","settings"]) {
    await page.goto(base + "/#/" + route, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
    const info = await page.evaluate(() => {
      const main = document.querySelector("main");
      const rail = document.querySelector("nav[aria-label='主导航']");
      return {
        docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        mainOverflow: main ? main.scrollWidth - main.clientWidth : -1,
        railWidth: rail ? Math.round(rail.getBoundingClientRect().width) : -1,
      };
    });
    console.log(width, route, JSON.stringify(info));
  }
  await context.close();
}
await browser.close();
