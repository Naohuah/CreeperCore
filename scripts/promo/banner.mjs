#!/usr/bin/env node
/**
 * 苦力怕启动器 / Creeper Core 0.1.7 —— 宣传图生成脚本
 * ---------------------------------------------------------------------------
 * 产物：
 *   docs/media/banner-3x1.png   3000 x 1000  (3:1  横幅)
 *   docs/media/banner-16x9.png  1920 x 1080  (16:9 钥匙视觉)
 *
 * 视觉语言：左侧「晨光」浅色文案区 + 右侧深林绿画布承载真实浅色界面截图；
 * 两套尺寸共用同一套字体、色板、圆角与投影。
 *
 * 流程：
 *   1. Playwright 打开本地开发服务器（默认 http://127.0.0.1:1420），
 *      以 1280x800 / deviceScaleFactor=2 截取真实界面（浅色「晨光」与深色「深林」），
 *      只写入临时目录 docs/media/_work/。
 *   2. 用内联 CSS 的 HTML 排版，界面截图以 data URL 内嵌（不依赖 file:// 加载），
 *      在 3000x1000 / 1920x1080 视口下整屏截图。
 *   3. 校验 PNG 实际像素尺寸，最后清理 _work 临时目录。
 *
 * 用法：
 *   node scripts/promo/banner.mjs                # 截图 + 出图（需 dev server 在跑）
 *   SKIP_CAPTURE=1 node scripts/promo/banner.mjs # 复用 _work 里已有截图，只重新排版
 *   KEEP_WORK=1 ...                              # 保留 _work 便于排查
 *
 * 环境变量：
 *   BASE_URL        默认 http://127.0.0.1:1420
 *   CHROMIUM_PATH   默认本机 Playwright Chromium
 *   KEEP_WORK=1 / SKIP_CAPTURE=1
 * ---------------------------------------------------------------------------
 */
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const OUT_DIR = path.join(ROOT, "docs", "media");
const WORK_DIR = path.join(OUT_DIR, "_work");
const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:1420";
const CHROMIUM_PATH =
  process.env.CHROMIUM_PATH ||
  "C:\\Users\\54428\\AppData\\Local\\ms-playwright\\chromium-1254\\chrome-win64\\chrome.exe";
const KEEP_WORK = process.env.KEEP_WORK === "1";
const SKIP_CAPTURE = process.env.SKIP_CAPTURE === "1";

/** 截图清单：文件名 -> 路由 */
const SHOTS = {
  "home-light": { route: "home", theme: "light" },
  "instances-light": { route: "instances", theme: "light" },
  "downloads-light": { route: "downloads", theme: "light" },
  "mods-light": { route: "mods", theme: "light" },
  "home-dark": { route: "home", theme: "dark" },
  "instances-dark": { route: "instances", theme: "dark" },
};

const THEME_STORAGE = {
  light: { mode: "light", accent: "green", background: null, dim: 0.35, motion: "system" },
  dark: { mode: "dark", accent: "green", background: null, dim: 0.35, motion: "system" },
};

/* ------------------------------------------------------------------------- */
/* 1. 截取真实界面                                                            */
/* ------------------------------------------------------------------------- */

async function captureScreenshots(browser) {
  mkdirSync(WORK_DIR, { recursive: true });
  const pages = {};
  const errors = [];
  for (const theme of ["light", "dark"]) {
    const p = await browser.newPage({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 2,
    });
    await p.addInitScript((prefs) => {
      window.localStorage.setItem("creeper-theme-v1", JSON.stringify(prefs));
    }, THEME_STORAGE[theme]);
    p.on("pageerror", (err) => errors.push(String(err)));
    pages[theme] = p;
  }

  for (const [name, shot] of Object.entries(SHOTS)) {
    const p = pages[shot.theme];
    await p.goto(BASE_URL + "/#/" + shot.route, { waitUntil: "networkidle" });
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(1200);
    const file = path.join(WORK_DIR, name + ".png");
    await p.screenshot({ path: file });
    console.log("  · 截图 " + (shot.theme + "/" + shot.route).padEnd(20) + path.relative(ROOT, file));
  }
  for (const p of Object.values(pages)) await p.close();
  if (errors.length) {
    console.log("  ! 页面报错: " + JSON.stringify([...new Set(errors)].slice(0, 5)));
  }
}

/* ------------------------------------------------------------------------- */
/* 2. 排版                                                                    */
/* ------------------------------------------------------------------------- */

const toDataUrl = (file) => "data:image/png;base64," + readFileSync(file).toString("base64");
const workShot = (name) => toDataUrl(path.join(WORK_DIR, name + ".png"));

/** 两个尺寸共用的基础样式（字号/间距在各尺寸段落里覆盖） */
const SHARED_CSS = [
  "* { box-sizing: border-box; }",
  "html, body { margin: 0; padding: 0; }",
  'body { font-family: "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Segoe UI", sans-serif;',
  "  -webkit-font-smoothing: antialiased; text-rendering: geometricPrecision; }",
  ".canvas { position: relative; overflow: hidden; }",
  ".copy { position: absolute; }",
  ".brand { display: flex; align-items: center; }",
  ".mark { display: block; }",
  ".brand-row { display: flex; align-items: center; }",
  ".brand-name { font-weight: 700; letter-spacing: .01em; line-height: 1.15; }",
  '.ver { font-family: "Segoe UI", "Microsoft YaHei UI", sans-serif; font-weight: 600;',
  "  letter-spacing: .05em; border-radius: 999px; }",
  ".brand-en { font-weight: 600; letter-spacing: .36em; text-transform: uppercase; }",
  "h1 { font-weight: 700; letter-spacing: -.025em; }",
  ".lead { letter-spacing: .012em; }",
  ".keys { display: flex; align-items: center; }",
  ".key { display: flex; align-items: center; letter-spacing: .16em; }",
  ".key::before { content: \"\"; border-radius: 2px; background: #54cc5f; }",
  ".shot { position: absolute; overflow: hidden; }",
  ".shot img { display: block; width: 100%; height: auto; }",
  ".caption { position: absolute; letter-spacing: .22em; }",
  ".meta { position: absolute; display: flex; align-items: center; letter-spacing: .10em; }",
  ".meta .dot { border-radius: 50%; }",
  '.meta .mono { font-family: "Segoe UI", sans-serif; letter-spacing: .05em; }',
].join("\n");

/* ---- 3:1 ---------------------------------------------------------------- */

const CSS_3X1 = SHARED_CSS + "\n" + [
  ".canvas { width: 3000px; height: 1000px; color: #16221a;",
  "  background: radial-gradient(1400px 900px at 14% 24%, #ffffff 0%, rgba(255, 255, 255, 0) 58%),",
  "    linear-gradient(148deg, #fcfdf9 0%, #f4f8ee 48%, #e8f0e0 100%); }",
  ".copy { left: 164px; top: 150px; width: 1260px; }",
  ".brand { gap: 24px; }",
  ".mark { width: 80px; height: 80px; border-radius: 22px;",
  "  box-shadow: 0 14px 28px -14px rgba(20, 48, 26, .55), 0 0 0 1px rgba(24, 48, 28, .10); }",
  ".brand-row { gap: 16px; }",
  ".brand-name { font-size: 41px; }",
  ".ver { font-size: 15px; padding: 5px 13px 6px; color: #3d6a44;",
  "  background: rgba(255, 255, 255, .78); border: 1px solid rgba(35, 122, 45, .20); }",
  ".brand-en { margin-top: 10px; font-size: 14px; color: #7b8b7d; }",
  "h1 { margin: 102px 0 0; font-size: 134px; line-height: 1.05; color: #122018; }",
  ".lead { margin: 44px 0 0; font-size: 30px; line-height: 1.65; color: #54645a; }",
  ".keys { margin: 34px 0 0; gap: 26px; }",
  ".key { gap: 12px; font-size: 19px; color: #5d7462; }",
  ".key::before { width: 7px; height: 7px; box-shadow: 0 0 0 4px rgba(84, 204, 95, .14); }",
  ".meta { left: 166px; bottom: 76px; gap: 18px; font-size: 17px; color: #7f8e81; }",
  ".meta .dot { width: 4px; height: 4px; background: #b6c4b4; }",
  "/* 右侧深林绿画布 ------------------------------------------------------- */",
  ".panel { position: absolute; left: 1520px; top: 0; width: 1480px; height: 1000px;",
  "  border-radius: 60px 0 0 60px;",
  "  background: radial-gradient(900px 700px at 58% 38%, #24462d 0%, rgba(36, 70, 45, 0) 70%),",
  "    linear-gradient(158deg, #1a3523 0%, #12271b 46%, #0b1a12 100%); }",
  ".glow { position: absolute; left: 1640px; top: 120px; width: 1260px; height: 790px;",
  "  background: radial-gradient(closest-side, rgba(84, 204, 95, .22), rgba(84, 204, 95, 0));",
  "  filter: blur(10px); }",
  ".shot-home { left: 1700px; top: 122px; width: 1180px; border-radius: 22px;",
  "  box-shadow: 0 0 0 1px rgba(255, 255, 255, .14), 0 3px 8px -2px rgba(0, 0, 0, .35),",
  "    0 40px 80px -28px rgba(0, 0, 0, .62), 0 90px 150px -70px rgba(0, 0, 0, .55); }",
  ".caption { left: 1702px; bottom: 84px; font-size: 18px; color: rgba(226, 240, 226, .52); }",
].join("\n");

function html3x1(img) {
  return [
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>',
    CSS_3X1,
    "</style></head><body>",
    '<div class="canvas">',
    '  <div class="panel"></div>',
    '  <div class="glow"></div>',
    '  <div class="copy">',
    '    <div class="brand">',
    '      <img class="mark" src="' + img.icon + '">',
    "      <div>",
    '        <div class="brand-row"><span class="brand-name">苦力怕启动器</span>',
    '          <span class="ver">v0.1.7</span></div>',
    '        <div class="brand-en">Creeper Core</div>',
    "      </div>",
    "    </div>",
    "    <h1>打开，<br>就是游戏。</h1>",
    '    <p class="lead">没有仪表盘，没有广告，没有多余的一步。</p>',
    '    <div class="keys">',
    '      <span class="key">极简</span><span class="key">干净</span>',
    '      <span class="key">安静</span><span class="key">快</span>',
    "    </div>",
    "  </div>",
    '  <div class="shot shot-home"><img src="' + img.homeLight + '"></div>',
    '  <div class="caption">默认浅色「晨光」· 深色「深林」</div>',
    '  <div class="meta">',
    '    <span class="mono">Windows 10 / 11</span><span class="dot"></span>',
    '    <span>便携 exe</span><span class="dot"></span>',
    "    <span>MIT 许可</span>",
    "  </div>",
    "</div></body></html>",
  ].join("\n");
}

/* ---- 16:9 --------------------------------------------------------------- */

const CSS_16X9 = SHARED_CSS + "\n" + [
  ".canvas { width: 1920px; height: 1080px; color: #f2f8ee;",
  "  background: radial-gradient(1200px 900px at 78% 26%, #20422a 0%, rgba(32, 66, 42, 0) 62%),",
  "    radial-gradient(900px 700px at 8% 6%, rgba(84, 204, 95, .10) 0%, rgba(84, 204, 95, 0) 55%),",
  "    linear-gradient(156deg, #16301f 0%, #0f2417 48%, #091510 100%); }",
  ".copy { left: 118px; top: 150px; width: 660px; }",
  ".brand { gap: 20px; }",
  ".mark { width: 66px; height: 66px; border-radius: 18px;",
  "  box-shadow: 0 12px 26px -12px rgba(0, 0, 0, .7), 0 0 0 1px rgba(255, 255, 255, .12); }",
  ".brand-row { gap: 14px; }",
  ".brand-name { font-size: 34px; color: #f4f9f0; }",
  ".ver { font-size: 13px; padding: 4px 11px 5px; color: #bfe0be;",
  "  background: rgba(255, 255, 255, .07); border: 1px solid rgba(255, 255, 255, .16); }",
  ".brand-en { margin-top: 8px; font-size: 12px; color: rgba(198, 224, 198, .48); }",
  "h1 { margin: 92px 0 0; font-size: 112px; line-height: 1.06; color: #f6faf2;",
  "  text-shadow: 0 2px 24px rgba(0, 0, 0, .28); }",
  ".lead { margin: 44px 0 0; font-size: 25px; line-height: 1.7; color: rgba(214, 231, 214, .70); }",
  ".keys { margin: 34px 0 0; gap: 22px; }",
  ".key { gap: 10px; font-size: 16px; color: rgba(206, 228, 206, .62); }",
  ".key::before { width: 6px; height: 6px; box-shadow: 0 0 0 4px rgba(84, 204, 95, .16); }",
  ".meta { left: 120px; bottom: 104px; gap: 16px; font-size: 14px; color: rgba(196, 219, 196, .46); }",
  ".meta .dot { width: 4px; height: 4px; background: rgba(196, 219, 196, .40); }",
  "/* 右侧：浅色「晨光」主视觉 -------------------------------------------- */",
  ".glow { position: absolute; left: 760px; top: 300px; width: 1400px; height: 900px;",
  "  background: radial-gradient(closest-side, rgba(120, 220, 130, .20), rgba(120, 220, 130, 0));",
  "  filter: blur(20px); }",
  ".shot-home { left: 806px; top: 314px; width: 1076px; border-radius: 20px;",
  "  box-shadow: 0 0 0 1px rgba(255, 255, 255, .16), 0 4px 10px -2px rgba(0, 0, 0, .40),",
  "    0 50px 90px -30px rgba(0, 0, 0, .68), 0 110px 170px -80px rgba(0, 0, 0, .60); }",
  ".caption { left: 808px; top: 1000px; font-size: 15px; color: rgba(206, 228, 206, .44); }",
].join("\n");

function html16x9(img) {
  return [
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>',
    CSS_16X9,
    "</style></head><body>",
    '<div class="canvas">',
    '  <div class="glow"></div>',
    '  <div class="copy">',
    '    <div class="brand">',
    '      <img class="mark" src="' + img.icon + '">',
    "      <div>",
    '        <div class="brand-row"><span class="brand-name">苦力怕启动器</span>',
    '          <span class="ver">v0.1.7</span></div>',
    '        <div class="brand-en">Creeper Core</div>',
    "      </div>",
    "    </div>",
    "    <h1>打开，<br>就是游戏。</h1>",
    '    <p class="lead">一个头像，一个名字，一个按钮。<br>再没有别的打扰。</p>',
    '    <div class="keys">',
    '      <span class="key">极简</span><span class="key">干净</span>',
    '      <span class="key">安静</span><span class="key">快</span>',
    "    </div>",
    "  </div>",
    '  <div class="shot shot-home"><img src="' + img.homeLight + '"></div>',
    '  <div class="caption">默认浅色「晨光」· 深色「深林」</div>',
    '  <div class="meta">',
    '    <span class="mono">Windows 10 / 11</span><span class="dot"></span>',
    '    <span>便携 exe</span><span class="dot"></span>',
    "    <span>MIT 许可</span>",
    "  </div>",
    "</div></body></html>",
  ].join("\n");
}

/* ------------------------------------------------------------------------- */
/* 3. 出图 + 尺寸校验                                                         */
/* ------------------------------------------------------------------------- */

function pngSize(buf) {
  if (buf.length < 24 || buf.toString("ascii", 12, 16) !== "IHDR") {
    throw new Error("不是有效的 PNG");
  }
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

async function render(browser, spec) {
  const page = await browser.newPage({
    viewport: { width: spec.width, height: spec.height },
    deviceScaleFactor: 1,
  });
  await page.setContent(spec.html, { waitUntil: "load", timeout: 120000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
  const file = path.join(OUT_DIR, spec.name + ".png");
  await page.screenshot({ path: file });
  await page.close();

  const buf = readFileSync(file);
  const size = pngSize(buf);
  if (size.width !== spec.width || size.height !== spec.height) {
    throw new Error(spec.name + ": 期望 " + spec.width + "x" + spec.height +
      "，实际 " + size.width + "x" + size.height);
  }
  console.log("  ✓ " + path.relative(ROOT, file) + "  " + size.width + "x" + size.height +
    "  (" + Math.round(buf.length / 1024) + " KB)");
}

/* ------------------------------------------------------------------------- */

async function main() {
  mkdirSync(WORK_DIR, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROMIUM_PATH, headless: true });
  try {
    if (!SKIP_CAPTURE) {
      console.log("→ 截取真实界面（" + BASE_URL + "）");
      try {
        await captureScreenshots(browser);
      } catch (err) {
        throw new Error("无法访问 " + BASE_URL + "，请先运行 pnpm dev。原始错误：" +
          (err && err.message ? err.message : err));
      }
    } else {
      for (const name of Object.keys(SHOTS)) {
        const file = path.join(WORK_DIR, name + ".png");
        if (!existsSync(file)) throw new Error("SKIP_CAPTURE=1 但缺少 " + file);
      }
      console.log("→ 复用 _work 中已有截图");
    }

    const img = {
      icon: toDataUrl(path.join(ROOT, "public", "creeper-icon.png")),
      homeLight: workShot("home-light"),
      instancesLight: workShot("instances-light"),
      downloadsLight: workShot("downloads-light"),
      modsLight: workShot("mods-light"),
      homeDark: workShot("home-dark"),
    };

    console.log("→ 排版并出图");
    await render(browser, { name: "banner-3x1", width: 3000, height: 1000, html: html3x1(img) });
    await render(browser, { name: "banner-16x9", width: 1920, height: 1080, html: html16x9(img) });
  } finally {
    await browser.close();
    if (!KEEP_WORK) {
      rmSync(WORK_DIR, { recursive: true, force: true });
      console.log("→ 已清理临时目录 docs/media/_work");
    }
  }
}

main().catch((err) => {
  console.error("生成失败：" + (err && err.stack ? err.stack : err));
  process.exitCode = 1;
});
