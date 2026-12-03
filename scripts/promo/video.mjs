import { chromium } from "playwright-core";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const ROOT = process.cwd();
const WORK = path.join(ROOT, "docs", "media", "_work-video");
const SCREENS = path.join(WORK, "screens");
const RAW = path.join(SCREENS, "raw");
const OUT = path.join(ROOT, "docs", "media");
const CHROME = "C:\\Users\\54428\\AppData\\Local\\ms-playwright\\chromium-1254\\chrome-win64\\chrome.exe";
const FFMPEG = "C:\\Users\\54428\\AppData\\Local\\Microsoft\\WinGet\\Links\\ffmpeg.exe";
const BASE = "http://127.0.0.1:1420";
const FPS = 30;
const VIEW = { width: 1440, height: 810 };
const STAGE = { width: 1920, height: 1080 };
const TOTAL = 30.2;
const PREVIEW = process.env.PREVIEW === "1";
const KEEP = process.env.KEEP === "1";
const RUN_TAG = "final-" + Date.now();
const CACHE_BUST = RUN_TAG;

// 全量重抓：先清空中间目录与所有截图缓存，杜绝复用旧界面
rmSync(WORK, { recursive: true, force: true });
for (const dir of [OUT, WORK, SCREENS, RAW]) mkdirSync(dir, { recursive: true });

/* ------------------------------------------------------------------ */
/* generated creeper skins (no external assets)                        */
/* ------------------------------------------------------------------ */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePNG(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const off = y * (width * 4 + 1);
    raw[off] = 0;
    rgba.copy(raw, off + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}
const SKIN_VARIANTS = {
  creeper: ["#3c6b26", "#598f35", "#7db64b", "#8bc75a", "#9bd56b"],
  sea: ["#1f5a58", "#2c7c74", "#3fc6c0", "#5fd6cf", "#8ce6df"],
  frost: ["#244a7a", "#356fae", "#5da8ff", "#7fbdff", "#a9d4ff"],
  amethyst: ["#4b2c7a", "#6f47a8", "#b18cff", "#c9aaff", "#dcc4ff"],
  lava: ["#7a4a12", "#b06e1c", "#f0b04a", "#f5c46d", "#f9d795"],
  sakura: ["#7a2f4e", "#b34a74", "#f173a9", "#f795bd", "#fbb9d3"],
};
const FACE = ["........", "........", ".##..##.", ".##..##.", "..####..", "..####..", "..#..#..", "........"];
const REGIONS = {
  head: {
    top: [8, 0, 8, 8], bottom: [16, 0, 8, 8], right: [0, 8, 8, 8],
    front: [8, 8, 8, 8], left: [16, 8, 8, 8], back: [24, 8, 8, 8],
  },
  body: {
    top: [20, 16, 8, 4], bottom: [28, 16, 8, 4], right: [16, 20, 4, 12],
    front: [20, 20, 8, 12], left: [28, 20, 4, 12], back: [32, 20, 8, 12],
  },
  right_arm: {
    top: [44, 16, 4, 4], bottom: [48, 16, 4, 4], right: [40, 20, 4, 12],
    front: [44, 20, 4, 12], left: [48, 20, 4, 12], back: [52, 20, 4, 12],
  },
  right_leg: {
    top: [4, 16, 4, 4], bottom: [8, 16, 4, 4], right: [0, 20, 4, 12],
    front: [4, 20, 4, 12], left: [8, 20, 4, 12], back: [12, 20, 4, 12],
  },
  left_arm: {
    top: [36, 48, 4, 4], bottom: [40, 48, 4, 4], right: [32, 52, 4, 12],
    front: [36, 52, 4, 12], left: [40, 52, 4, 12], back: [44, 52, 4, 12],
  },
  left_leg: {
    top: [20, 48, 4, 4], bottom: [24, 48, 4, 4], right: [16, 52, 4, 12],
    front: [20, 52, 4, 12], left: [24, 52, 4, 12], back: [28, 52, 4, 12],
  },
};
const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
function hashRand(x, y, seed) {
  let n = (x * 374761393 + y * 668265263 + seed * 2246822519) >>> 0;
  n = ((n ^ (n >>> 13)) * 1274126177) >>> 0;
  return n % 100;
}
function buildSkin(name, palette) {
  const rgba = Buffer.alloc(64 * 64 * 4);
  const cols = palette.map(hex);
  const seed = [...name].reduce((a, c) => a + c.charCodeAt(0), 0);
  const shadeByFace = { top: -0.12, bottom: 0.16, right: 0.1, left: 0.06, back: 0.12 };
  const put = (x, y, c) => {
    const o = (y * 64 + x) * 4;
    rgba[o] = c[0];
    rgba[o + 1] = c[1];
    rgba[o + 2] = c[2];
    rgba[o + 3] = 255;
  };
  for (const [part, faces] of Object.entries(REGIONS)) {
    for (const [face, box] of Object.entries(faces)) {
      const ox = box[0];
      const oy = box[1];
      const w = box[2];
      const h = box[3];
      const shade = shadeByFace[face] || 0;
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const n = hashRand(Math.floor(x / 2), Math.floor(y / 2), seed + part.length * 31 + face.length * 17);
          let c;
          if (n < 18) c = cols[1];
          else if (n < 30) c = cols[3];
          else if (n < 38) c = cols[2];
          else if (n < 46) c = cols[4];
          else c = cols[2];
          if (shade > 0) c = c.map((v) => Math.round(v * (1 - shade)));
          put(ox + x, oy + y, c);
        }
      }
    }
  }
  for (let gy = 0; gy < 8; gy += 1) {
    for (let gx = 0; gx < 8; gx += 1) {
      if (FACE[gy][gx] === "#") put(8 + gx, 8 + gy, [10, 18, 11]);
    }
  }
  return encodePNG(64, 64, rgba);
}
const skins = {};
for (const [name, palette] of Object.entries(SKIN_VARIANTS)) skins[name] = buildSkin(name, palette);
const dataUrl = (buf) => "data:image/png;base64," + buf.toString("base64");
const SKIN_MAIN = dataUrl(skins.creeper);
const SKIN_LIBRARY = Object.entries(skins).map(([name, buf]) => ({
  id: "promo-skin-" + name,
  name,
  dataUrl: dataUrl(buf),
  variant: "classic",
  createdAt: "2026-12-01T08:00:00.000Z",
}));

/* ------------------------------------------------------------------ */
/* capture real launcher pages at 2x                                   */
/* ------------------------------------------------------------------ */
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const log = (...args) => console.log(...args);

async function captureScreens() {
  const checks = [];
  const check = (name, ok, detail) => {
    checks.push({ name, ok: Boolean(ok), detail: String(detail || "") });
    log("[ui] " + (ok ? "PASS" : "FAIL") + " " + name + (detail ? " :: " + detail : ""));
  };
  const browser = await chromium.launch({ executablePath: CHROME, headless: true });
  try {
    const context = await browser.newContext({
      viewport: VIEW,
      deviceScaleFactor: 2,
      reducedMotion: "reduce",
      colorScheme: "light",
    });
    await context.addInitScript(({ skin, library }) => {
      try {
        window.localStorage.setItem(
          "creeper-theme-v1",
          JSON.stringify({ mode: "light", accent: "green", background: null, dim: 0.35, motion: "reduce" }),
        );
        window.localStorage.setItem("creeper-core-skin-library", JSON.stringify(library));
        window.localStorage.setItem("creeper-core-skin:1d9f4b7e-ff2d-3b44-9b18-77b8c4e55291", skin);
      } catch (err) {
        /* ignore */
      }
    }, { skin: SKIN_MAIN, library: SKIN_LIBRARY });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    const shot = async (name) => {
      await page.screenshot({ path: path.join(RAW, name + ".png") });
      log("[shot] " + name);
    };
    const go = async (hash, waitMs) => {
      await page.evaluate((h) => { location.hash = h; }, hash);
      await wait(waitMs || 1400);
    };

    await page.goto(BASE + "/?" + CACHE_BUST + "#/home", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /进入游戏/ }).waitFor({ state: "visible", timeout: 20000 });
    await wait(1500);
    await shot("home");
    const homeCheck = await page.evaluate(() => {
      const btn = document.querySelector('button[aria-label^="切换账户"], button[aria-label="创建或登录账户"]');
      const inner = btn ? btn.querySelector("canvas, svg") : null;
      const ib = inner ? inner.getBoundingClientRect() : null;
      const bb = btn ? btn.getBoundingClientRect() : null;
      return {
        innerW: ib ? Math.round(ib.width) : 0,
        innerH: ib ? Math.round(ib.height) : 0,
        btnW: bb ? Math.round(bb.width) : 0,
        btnH: bb ? Math.round(bb.height) : 0,
        text: document.body.innerText,
      };
    });
    check("home avatar fills 136px", homeCheck.innerW === 136 && homeCheck.innerH === 136, homeCheck.innerW + "x" + homeCheck.innerH + " avatar=" + homeCheck.btnW + "x" + homeCheck.btnH);
    check("home has no bottom status bar", !homeCheck.text.includes("Java 21"), "no inline Java status bar");

    await go("#/instances", 1500);
    await page.getByRole("heading", { name: "实例" }).waitFor({ state: "visible" });
    await wait(700);
    await shot("instances");
    const instCheck = await page.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll("#root img"));
      const big = imgs.filter((img) => {
        const r = img.getBoundingClientRect();
        return r.width * r.height > 40000;
      }).length;
      return {
        bigImages: big,
        cards: Array.from(document.querySelectorAll("button")).filter((b) => b.textContent.trim() === "进入游戏").length,
        hasCurrent: document.body.innerText.includes("当前实例"),
        hasMeta: /从未启动|个模组/.test(document.body.innerText),
      };
    });
    check("instances compact cards (no big covers)", instCheck.bigImages === 0, "large imgs=" + instCheck.bigImages + " cards=" + instCheck.cards);
    check("instances current badge + meta line", instCheck.hasCurrent && instCheck.hasMeta && instCheck.cards >= 5, "current=" + instCheck.hasCurrent + " meta=" + instCheck.hasMeta);

    await go("#/mods", 1500);
    const issuesTab = page.getByRole("tab", { name: /有问题/ }).first();
    if (await issuesTab.count()) await issuesTab.click();
    await wait(500);
    const viewIssues = page.getByRole("button", { name: /查看问题/ }).first();
    if (await viewIssues.count()) await viewIssues.click();
    await wait(900);
    await shot("mods");

    await go("#/downloads", 1600);
    await shot("downloads");
    const install = page.getByRole("button", { name: /^安装$/ }).first();
    await install.click();
    for (let k = 1; k <= 10; k += 1) {
      await wait(k === 1 ? 260 : 220);
      await shot("install" + k);
    }
    await page.evaluate(() => {
      const button = [...document.querySelectorAll("button")].find((node) => node.textContent.trim() === "取消");
      if (button) button.click();
      document.querySelectorAll('button[aria-label="关闭通知"]').forEach((node) => node.click());
    });
    await wait(700);

    await go("#/skin", 1200);
    await page.locator("canvas").first().waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
    await wait(2600);
    await shot("skin");

    await go("#/settings", 1600);
    await page.mouse.move(20, 700);
    await wait(600);
    await shot("settingsLight");
    const settingsText = await page.evaluate(() => document.body.innerText);
    check(
      "settings theme description matches",
      settingsText.includes("晨光是默认的浅色主题；深林为完整对等的深色主题"),
      "theme copy found",
    );
    const darkTile = page.getByRole("radio", { name: "深林" }).first();
    if (await darkTile.count()) await darkTile.click();
    await wait(1200);
    await shot("settingsDark");

    // 关于页：确认无系统信息/大按钮（只做验证，不进入成片）
    const aboutEntry = page.getByRole("button", { name: /关于/ }).first();
    if (await aboutEntry.count()) {
      await aboutEntry.click();
      await wait(900);
      await shot("about");
      const aboutCheck = await page.evaluate(() => {
        const text = document.body.innerText;
        const banned = ["系统信息", "操作系统", "处理器信息", "显卡信息", "WebView 版本", "运行时版本", "内存占用", "CPU", "GPU"];
        const hit = banned.filter((word) => text.includes(word));
        const bigButtons = Array.from(document.querySelectorAll("button")).filter((b) => {
          const r = b.getBoundingClientRect();
          return r.width > 320 && r.height > 44;
        }).length;
        return { hit, bigButtons, hasLicense: text.includes("MIT"), hasVersion: /v0\.1\.7/.test(text) };
      });
      check("about page has no system info", aboutCheck.hit.length === 0, aboutCheck.hit.join(",") || "none");
      check("about page has no oversized buttons", aboutCheck.bigButtons === 0, "big buttons=" + aboutCheck.bigButtons);
      check("about page shows version + MIT", aboutCheck.hasVersion && aboutCheck.hasLicense, "version=" + aboutCheck.hasVersion + " mit=" + aboutCheck.hasLicense);
    } else {
      check("about page reachable", false, "关于 entry not found");
    }

    if (errors.length) log("[warn] page errors:", [...new Set(errors)].slice(0, 6));
    await context.close();
  } finally {
    await browser.close();
  }

  // downscale to 1920x1080 for embedding
  const names = ["home", "instances", "downloads", "mods", "skin", "settingsLight", "settingsDark"];
  for (let k = 1; k <= 10; k += 1) names.push("install" + k);
  for (const name of names) {
    const src = path.join(RAW, name + ".png");
    const dst = path.join(SCREENS, name + ".png");
    const res = spawnSync(FFMPEG, ["-y", "-hide_banner", "-loglevel", "error", "-i", src, "-vf", "scale=1920:1080:flags=lanczos", "-frames:v", "1", dst], { maxBuffer: 32 * 1024 * 1024 });
    if (res.status !== 0) throw new Error("scale failed for " + name);
  }
  const embedded = {};
  for (const name of names) embedded[name] = dataUrl(readFileSync(path.join(SCREENS, name + ".png")));
  return { images: embedded, checks };
}
/* ------------------------------------------------------------------ */
/* storyboard data                                                     */
/* ------------------------------------------------------------------ */
const SCENES = [
  {
    label: "CREEPER CORE / 01",
    title: "打开，就是游戏。",
    desc: "头像、名字、一个按钮。没有仪表盘。",
    images: ["home"],
    start: 3.0, end: 7.0, dir: 1,
  },
  {
    label: "CREEPER CORE / 02",
    title: "一个实例，一套配置。",
    desc: "版本、模组、存档各自隔离，互不打扰。",
    images: ["instances"],
    start: 7.0, end: 10.6, dir: -1,
  },
  {
    label: "CREEPER CORE / 03",
    title: "版本与内容，一站装好。",
    desc: "原版、Fabric、Forge、NeoForge，以及 Mod、整合包、光影与资源包。",
    images: ["downloads", "install1", "install2", "install3", "install4", "install5"],
    start: 10.6, end: 14.8, dir: 1,
  },
  {
    label: "CREEPER CORE / 04",
    title: "缺什么，启动前就告诉你。",
    desc: "依赖检查、冲突提示、启用与禁用，一次看清。",
    images: ["mods"],
    start: 14.8, end: 18.2, dir: -1,
  },
  {
    label: "CREEPER CORE / 05",
    title: "先看见你的角色。",
    desc: "3D 预览、本地皮肤库、Microsoft 披风。",
    images: ["skin"],
    start: 18.2, end: 21.8, dir: 1,
  },
  {
    label: "CREEPER CORE / 06",
    title: "晨光与深林，只需一眼。",
    desc: "默认浅色，也可随系统或手动切到深色。",
    images: ["settingsLight", "settingsDark"],
    start: 21.8, end: 26.4, dir: -1, mode: "theme",
  },
];
const BRAND = { start: 0, end: 3.0 };
const OUTRO = { start: 26.4, end: TOTAL };
const BOUNDARIES = [7.0, 10.6, 14.8, 18.2, 21.8, 26.4];
const THEME_SWAP = { maskStart: 22.99, switchAt: 23.17, maskEnd: 23.38 };

/* ------------------------------------------------------------------ */
/* stage runtime (runs inside the browser, deterministic render(t))    */
/* ------------------------------------------------------------------ */
function stageRuntime() {
  var D = window.__PROMO_DATA__;
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var easeOut = function (p) { return 1 - Math.pow(1 - p, 3); };
  var smooth = function (p) { p = clamp(p, 0, 1); return p * p * (3 - 2 * p); };
  var rgb = function (hex) { return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]; };
  var mix = function (a, b, p) { return [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p]; };
  var css = function (c) { return "rgb(" + Math.round(c[0]) + "," + Math.round(c[1]) + "," + Math.round(c[2]) + ")"; };
  var LIGHT = { ink: "#10231a", sub: "#5a6b5f", hint: "#8a988c", hair: "#d9e1d7", card: "#ffffff", border: "#e7ede6", shot: "#eef2ea" };
  var DARK = { ink: "#edf5ee", sub: "#a9bcad", hint: "#7d9282", hair: "#25352b", card: "#16211a", border: "#2b3b30", shot: "#0f1813" };
  var L = {};
  var K = {};
  var key;
  for (key in LIGHT) L[key] = rgb(LIGHT[key]);
  for (key in DARK) K[key] = rgb(DARK[key]);
  var stage = document.getElementById("stage");
  var brand = document.getElementById("brand");
  var outro = document.getElementById("outro");
  var meta = document.getElementById("meta");
  var white = document.getElementById("white");
  var bgLight = document.getElementById("bgLight");
  var bgDark = document.getElementById("bgDark");

  var logoUrl = D.logo;
  brand.innerHTML =
    '<img id="brandLogo" class="brand-mark" src="' + logoUrl + '" alt="">' +
    '<div id="brandName" class="brand-name">苦力怕启动器</div>' +
    '<div id="brandTag" class="brand-tag">打开，就是游戏。</div>';
  outro.innerHTML =
    '<img id="outroLogo" class="brand-mark small" src="' + logoUrl + '" alt="">' +
    '<div id="outroName" class="brand-name small">苦力怕启动器</div>' +
    '<div id="outroTag" class="brand-tag small">打开，就是游戏。</div>' +
    '<div id="outroMeta" class="outro-meta"><span class="ver">v0.1.7</span><span>Windows 便携版 · MIT</span></div>';
  meta.innerHTML = "<span>苦力怕启动器 v0.1.7</span><span>WINDOWS · MIT</span>";

  var sceneEls = D.scenes.map(function (s) {
    var sec = document.createElement("section");
    sec.className = "scene";
    var copy = document.createElement("div");
    copy.className = "copy";
    var label = document.createElement("div");
    label.className = "label line";
    label.innerHTML = '<span class="w"><i class="dot"></i>' + s.label + "</span>";
    var title = document.createElement("h1");
    title.className = "title line";
    title.innerHTML = '<span class="w">' + s.title + "</span>";
    var desc = document.createElement("p");
    desc.className = "desc line";
    desc.innerHTML = '<span class="w">' + s.desc + "</span>";
    copy.appendChild(label);
    copy.appendChild(title);
    copy.appendChild(desc);
    var cam = document.createElement("div");
    cam.className = "cam";
    var card = document.createElement("div");
    card.className = "card";
    var viewport = document.createElement("div");
    viewport.className = "viewport";
    var shot = document.createElement("div");
    shot.className = "shot";
    s.images.forEach(function (imgKey, idx) {
      var img = document.createElement("img");
      img.src = D.images[imgKey];
      img.style.opacity = idx === 0 ? "1" : "0";
      shot.appendChild(img);
    });
    viewport.appendChild(shot);
    card.appendChild(viewport);
    cam.appendChild(card);
    sec.appendChild(copy);
    sec.appendChild(cam);
    stage.insertBefore(sec, white);
    return {
      data: s,
      root: sec,
      labelEl: label.firstChild,
      titleEl: title.firstChild,
      descEl: desc.firstChild,
      card: card,
      cam: cam,
      shot: shot,
      imgs: Array.prototype.slice.call(shot.children),
    };
  });

  var state = { theme: 0 };

  function applyTheme(p) {
    state.theme = p;
    for (var name in L) stage.style.setProperty("--" + name, css(mix(L[name], K[name], p)));
    var shadowAlpha = 0.16 + 0.34 * p;
    for (var i = 0; i < sceneEls.length; i += 1) {
      sceneEls[i].card.style.boxShadow = "0 34px 80px rgba(14,32,20," + shadowAlpha.toFixed(3) + ")";
    }
    bgLight.style.opacity = String(1 - p);
    bgDark.style.opacity = "1";
  }

  function wipe(node, p) {
    var e = easeOut(p);
    node.style.clipPath = "inset(0 " + ((1 - e) * 100).toFixed(2) + "% 0 0)";
    node.style.transform = "translateX(" + ((1 - e) * -12).toFixed(2) + "px)";
  }

  function sequenceOps(local, count) {
    var ops = [];
    for (var i = 0; i < count; i += 1) ops.push(0);
    if (count === 1) { ops[0] = 1; return ops; }
    var starts = [];
    for (var s = 1; s < count; s += 1) starts.push(0.85 + (s - 1) * 0.45);
    for (var s2 = 1; s2 < count; s2 += 1) if (local >= starts[s2 - 1] + 0.25) ops[s2] = 1;
    for (var s3 = 1; s3 < count; s3 += 1) {
      var st = starts[s3 - 1];
      if (local >= st && local < st + 0.25) {
        var q = smooth((local - st) / 0.25);
        for (var z = 0; z < count; z += 1) ops[z] = 0;
        ops[s3] = q;
        ops[s3 - 1] = 1 - q;
      }
    }
    return ops;
  }

  function render(t) {
    var themeP = 0;
    if (t >= D.themeSwap.switchAt && t < D.outro.start) themeP = 1;
    applyTheme(themeP);

    var w = 0;
    for (var b = 0; b < D.boundaries.length; b += 1) {
      var B = D.boundaries[b];
      if (t > B - 0.30 && t < B + 0.36) {
        var v = t < B ? smooth((t - (B - 0.30)) / 0.30) : 1 - smooth((t - B) / 0.36);
        if (v > w) w = v;
      }
    }
    var tw = D.themeSwap;
    if (t > tw.maskStart && t < tw.switchAt) w = Math.max(w, smooth((t - tw.maskStart) / (tw.switchAt - tw.maskStart)));
    else if (t >= tw.switchAt && t < tw.maskEnd) w = Math.max(w, 1 - smooth((t - tw.switchAt) / (tw.maskEnd - tw.switchAt)));
    white.style.opacity = String(w);

    var brandIn = smooth(clamp((t - 0.15) / 0.55, 0, 1));
    var brandOut = 1 - smooth(clamp((t - 2.55) / 0.40, 0, 1));
    var brandVisible = t < 3.05 ? 1 : 0;
    brand.style.display = brandVisible ? "flex" : "none";
    brand.style.opacity = String(clamp(brandIn * brandOut, 0, 1));
    var logoP = smooth(clamp((t - 0.25) / 0.65, 0, 1));
    var nameP = smooth(clamp((t - 0.55) / 0.55, 0, 1));
    var tagP = smooth(clamp((t - 0.85) / 0.55, 0, 1));
    var brandLogo = document.getElementById("brandLogo");
    var brandName = document.getElementById("brandName");
    var brandTag = document.getElementById("brandTag");
    if (brandLogo) {
      brandLogo.style.opacity = String(logoP);
      brandLogo.style.transform = "translateY(" + (20 * (1 - logoP)).toFixed(2) + "px) scale(" + (0.94 + 0.06 * logoP).toFixed(4) + ")";
      brandName.style.opacity = String(nameP);
      brandName.style.transform = "translateY(" + (16 * (1 - nameP)).toFixed(2) + "px)";
      brandTag.style.opacity = String(tagP);
      brandTag.style.transform = "translateY(" + (14 * (1 - tagP)).toFixed(2) + "px)";
    }

    var outroP = smooth(clamp((t - D.outro.start - 0.06) / 0.5, 0, 1));
    outro.style.display = outroP > 0 ? "flex" : "none";
    outro.style.opacity = String(outroP);
    var outroLogo = document.getElementById("outroLogo");
    if (outroLogo) {
      var lp = smooth(clamp((t - D.outro.start - 0.06) / 0.55, 0, 1));
      var np = smooth(clamp((t - D.outro.start - 0.20) / 0.55, 0, 1));
      var tp = smooth(clamp((t - D.outro.start - 0.34) / 0.55, 0, 1));
      var mp2 = smooth(clamp((t - D.outro.start - 0.48) / 0.55, 0, 1));
      outroLogo.style.opacity = String(lp);
      outroLogo.style.transform = "translateY(" + (16 * (1 - lp)).toFixed(2) + "px) scale(" + (0.95 + 0.05 * lp).toFixed(4) + ")";
      document.getElementById("outroName").style.opacity = String(np);
      document.getElementById("outroTag").style.opacity = String(tp);
      document.getElementById("outroMeta").style.opacity = String(mp2);
    }

    var metaP = smooth(clamp((t - 2.85) / 0.45, 0, 1)) * (1 - smooth(clamp((t - 26.15) / 0.3, 0, 1)));
    meta.style.opacity = String(metaP);

    for (var i = 0; i < sceneEls.length; i += 1) {
      var S = sceneEls[i];
      var s = S.data;
      var visible = t >= s.start - 0.04 && t < s.end + 0.04;
      if (!visible) { S.root.style.display = "none"; continue; }
      S.root.style.display = "block";
      var local = t - s.start;
      var dur = s.end - s.start;
      var enter = easeOut(clamp(local / 0.6, 0, 1));
      S.card.style.opacity = String(enter);
      S.card.style.transform = "translateY(" + (18 * (1 - enter)).toFixed(2) + "px) scale(" + (0.985 + 0.015 * enter).toFixed(4) + ")";
      var kp = clamp(local / dur, 0, 1);
      S.cam.style.transform = "scale(" + (1.002 + 0.02 * kp).toFixed(4) + ") translateX(" + (s.dir * 8 * kp).toFixed(2) + "px)";
      wipe(S.labelEl, clamp((local - 0.05) / 0.32, 0, 1));
      wipe(S.titleEl, clamp((local - 0.12) / 0.42, 0, 1));
      wipe(S.descEl, clamp((local - 0.21) / 0.40, 0, 1));
      if (s.mode === "theme") {
        var tp2 = themeP;
        S.imgs[0].style.opacity = String(1 - tp2);
        S.imgs[1].style.opacity = String(tp2);
      } else if (s.images.length > 1) {
        var ops = sequenceOps(local, s.images.length);
        for (var k = 0; k < S.imgs.length; k += 1) S.imgs[k].style.opacity = String(ops[k]);
      }
    }
  }

  window.__render = render;
  render(0);
}

/* ------------------------------------------------------------------ */
/* stage html                                                          */
/* ------------------------------------------------------------------ */
function buildStageHtml(images, logo, scenes, data) {
  const css = [
    "*{margin:0;padding:0;box-sizing:border-box}",
    "html,body{width:1920px;height:1080px;overflow:hidden;background:#f5f7f1}",
    "#stage{position:relative;width:1920px;height:1080px;overflow:hidden;font-family:'Segoe UI','Microsoft YaHei UI','Microsoft YaHei','PingFang SC',sans-serif;-webkit-font-smoothing:antialiased;--ink:#10231a;--sub:#5a6b5f;--hint:#8a988c;--hair:#d9e1d7;--card:#ffffff;--border:#e7ede6;--shot:#eef2ea;background:#f5f7f1}",
    "#bgLight,#bgDark{position:absolute;inset:0;pointer-events:none}",
    "#bgLight{background:radial-gradient(1180px 760px at 74% 30%,#ffffff 0%,#f8faf5 46%,#eef3ea 100%)}",
    "#bgDark{background:radial-gradient(1180px 760px at 74% 30%,#18251c 0%,#101a13 46%,#0a120d 100%)}",
    "#brand,#outro{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;flex-direction:column;z-index:6}",
    ".brand-mark{width:118px;height:118px;border-radius:26px;box-shadow:0 28px 64px rgba(48,88,50,.22);display:block}",
    ".brand-mark.small{width:104px;height:104px;border-radius:23px}",
    ".brand-name{font-size:60px;font-weight:700;letter-spacing:.05em;color:#10231a;margin-top:34px;line-height:1.2}",
    ".brand-name.small{font-size:52px;margin-top:26px}",
    ".brand-tag{font-size:26px;font-weight:400;letter-spacing:.16em;color:#53665a;margin-top:22px}",
    ".brand-tag.small{font-size:22px;margin-top:16px}",
    ".outro-meta{display:flex;align-items:center;gap:16px;margin-top:34px;font-size:13px;letter-spacing:.16em;color:#7f9082}",
    ".outro-meta .ver{padding:6px 14px;border-radius:999px;background:rgba(84,168,80,.13);color:#3f6a36;font-weight:700;letter-spacing:.1em}",
    ".scene{position:absolute;inset:0;display:none}",
    ".copy{position:absolute;left:120px;top:0;bottom:0;width:620px;display:flex;flex-direction:column;justify-content:center;padding-bottom:8px;z-index:4}",
    ".label{display:flex;align-items:center;font-size:11px;font-weight:600;letter-spacing:.34em;color:var(--hint);margin-bottom:28px;white-space:nowrap}",
    ".label .dot{display:inline-block;width:6px;height:6px;border-radius:2px;background:#54cc5f;margin-right:14px}",
    ".title{font-size:50px;font-weight:700;line-height:1.24;letter-spacing:.01em;color:var(--ink);margin-bottom:24px;white-space:nowrap}",
    ".desc{font-size:18.5px;line-height:1.7;letter-spacing:.01em;color:var(--sub);white-space:nowrap}",
    ".line{overflow:hidden}",
    ".line .w{display:block;will-change:clip-path,transform}",
    ".cam{position:absolute;left:800px;top:247px;width:1020px;height:586px;transform-origin:50% 48%;will-change:transform}",
    ".card{position:absolute;inset:0;background:var(--card);border:1px solid var(--border);border-radius:20px;padding:14px;transform-origin:50% 50%;will-change:transform,opacity}",
    ".viewport{position:relative;width:100%;height:100%;border-radius:9px;overflow:hidden;background:var(--shot)}",
    ".shot{position:absolute;inset:0;transform-origin:50% 50%;will-change:transform}",
    ".shot img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}",
    "#meta{position:absolute;left:120px;bottom:76px;width:620px;border-top:1px solid var(--hair);padding-top:16px;display:flex;justify-content:space-between;font-size:11px;letter-spacing:.18em;color:var(--hint);z-index:5}",
    "#white{position:absolute;inset:0;background:#fbfdf8;opacity:0;z-index:50;will-change:opacity}",
  ].join("");
  const stage = [
    '<div id="stage">',
    '<div id="bgDark"></div><div id="bgLight"></div>',
    '<div id="brand"></div><div id="outro"></div>',
    '<div id="meta"></div>',
    '<div id="white"></div>',
    '</div>',
  ].join("");
  const payload = {
    scenes: scenes,
    images: images,
    logo: logo,
    boundaries: BOUNDARIES,
    outro: OUTRO,
    themeSwap: THEME_SWAP,
  };
  return (
    "<!doctype html><html><head><meta charset=utf-8><style>" + css + "</style></head><body>" +
    stage +
    "<script>window.__PROMO_DATA__=" + JSON.stringify(payload) + ";(" + stageRuntime.toString() + ")();</script>" +
    "</body></html>"
  );
}

/* ------------------------------------------------------------------ */
/* preview mode: render a few stills                                   */
/* ------------------------------------------------------------------ */
/* ------------------------------------------------------------------ */
/* audio: soft ambient pad + gentle transition chimes                  */
/* ------------------------------------------------------------------ */
function writeWav(file, left, right, sampleRate) {
  const frames = left.length;
  const data = Buffer.alloc(frames * 4);
  for (let i = 0; i < frames; i += 1) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    data.writeInt16LE(Math.round(l * 32767), i * 4);
    data.writeInt16LE(Math.round(r * 32767), i * 4 + 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(2, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 4, 28);
  header.writeUInt16LE(4, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  writeFileSync(file, Buffer.concat([header, data]));
}

function makeAudio(file, duration) {
  // 原创 Minecraft 风格氛围配乐（程序合成，无任何外部音频 / 不引用 C418 或游戏原曲）
  // 72 BPM · B 小调 · 柔和 felt piano 分解和弦 + 温暖 pad + 轻低音 + 磁带底噪 + 长混响
  const rate = 44100;
  const total = Math.ceil(duration * rate);
  const tail = Math.ceil(rate * 2.4);
  const N = total + tail;
  const dryL = new Float32Array(N);
  const dryR = new Float32Array(N);
  const send = new Float32Array(N);
  let rngState = 0x9e3779b9;
  const rnd = () => {
    rngState = (rngState * 1664525 + 1013904223) >>> 0;
    return rngState / 4294967296;
  };
  const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const gainL = (pan) => Math.cos((pan + 1) * Math.PI / 4);
  const gainR = (pan) => Math.sin((pan + 1) * Math.PI / 4);
  const add = (i, v, pan, wet) => {
    if (i < 0 || i >= N) return;
    dryL[i] += v * gainL(pan);
    dryR[i] += v * gainR(pan);
    send[i] += v * (wet === undefined ? 0.55 : wet);
  };

  function feltPiano(startSec, note, amp, pan, decay) {
    const f = midiHz(note);
    const s0 = Math.floor(startSec * rate);
    if (s0 < 0 || s0 >= N) return;
    const tau = decay || 1.35;
    const len = Math.min(N - s0, Math.floor(rate * (tau * 3.2)));
    let hiss = 0;
    for (let j = 0; j < len; j += 1) {
      const t = j / rate;
      const attack = 1 - Math.exp(-t / 0.0055);
      const env = attack * Math.exp(-t / tau);
      const body =
        Math.sin(2 * Math.PI * f * t) +
        0.34 * Math.sin(2 * Math.PI * f * 2.001 * t) +
        0.13 * Math.sin(2 * Math.PI * f * 3.002 * t) +
        0.05 * Math.sin(2 * Math.PI * f * 4.004 * t);
      const felt = 0.62 + 0.38 * Math.exp(-t / 0.22);
      add(s0 + j, body * env * felt * amp, pan, 0.52);
      if (j < Math.floor(rate * 0.014)) {
        hiss = hiss * 0.55 + (rnd() * 2 - 1) * 0.45;
        add(s0 + j, hiss * Math.exp(-t / 0.0035) * amp * 0.1, pan, 0.3);
      }
    }
  }

  function warmPad(startSec, notes, amp, lengthSec) {
    const s0 = Math.floor(startSec * rate);
    const len = Math.min(N - s0, Math.floor(rate * lengthSec));
    const freqs = [];
    for (let n = 0; n < notes.length; n += 1) {
      const detune = 1 + (rnd() - 0.5) * 0.0008;
      freqs.push([midiHz(notes[n]) * detune, midiHz(notes[n]) * detune * 1.004, midiHz(notes[n]) * detune * 2]);
    }
    for (let j = 0; j < len; j += 1) {
      const t = j / rate;
      const attack = 1 - Math.exp(-t / 0.9);
      const release = Math.min(1, (len / rate - t) / 1.3);
      const env = attack * Math.max(0, release);
      let v = 0;
      for (let n = 0; n < freqs.length; n += 1) {
        const fs3 = freqs[n];
        v += Math.sin(2 * Math.PI * fs3[0] * t) * 0.6;
        v += Math.sin(2 * Math.PI * fs3[1] * t + n) * 0.25;
        v += Math.sin(2 * Math.PI * fs3[2] * t) * 0.06;
      }
      const p = Math.sin((startSec + t) * 0.35) * 0.35;
      add(s0 + j, v * env * amp, p, 0.7);
    }
  }

  function softBass(startSec, note, amp, lengthSec) {
    const s0 = Math.floor(startSec * rate);
    if (s0 < 0 || s0 >= N) return;
    const f = midiHz(note);
    const len = Math.min(N - s0, Math.floor(rate * lengthSec));
    for (let j = 0; j < len; j += 1) {
      const t = j / rate;
      const attack = 1 - Math.exp(-t / 0.035);
      const env = attack * Math.exp(-t / 1.9) * Math.min(1, (lengthSec - t) / 0.6);
      const v = (Math.sin(2 * Math.PI * f * t) + 0.12 * Math.sin(2 * Math.PI * f * 2 * t)) * env * amp;
      add(s0 + j, v, 0, 0.35);
    }
  }

  function glassBell(startSec, notes, amp) {
    const s0 = Math.floor(startSec * rate);
    if (s0 < 0 || s0 >= N) return;
    const len = Math.min(N - s0, Math.floor(rate * 2.8));
    for (let j = 0; j < len; j += 1) {
      const t = j / rate;
      const env = Math.exp(-t / 1.35) * Math.min(1, t / 0.02);
      let v = 0;
      for (let n = 0; n < notes.length; n += 1) {
        v += Math.sin(2 * Math.PI * midiHz(notes[n]) * t + n * 0.7) * (n === 0 ? 0.7 : 0.32);
      }
      v += Math.sin(2 * Math.PI * midiHz(notes[0]) * 2.01 * t) * 0.18;
      add(s0 + j, (v / notes.length) * env * amp, 0.1, 0.8);
    }
  }

  // B 小调 i–VI–III–VII 进行，72 BPM，4/4
  const bpm = 72;
  const beat = 60 / bpm;
  const barLen = beat * 4;
  const prog = [
    { bass: 35, chord: [59, 62, 66], pad: [47, 50, 54], melody: 78 },
    { bass: 31, chord: [55, 59, 62], pad: [43, 47, 50], melody: 74 },
    { bass: 38, chord: [62, 66, 69], pad: [50, 54, 57], melody: 69 },
    { bass: 33, chord: [57, 61, 64], pad: [45, 49, 52], melody: 73 },
    { bass: 35, chord: [59, 62, 66], pad: [47, 50, 54], melody: 71 },
    { bass: 31, chord: [55, 59, 62], pad: [43, 47, 50], melody: 83 },
    { bass: 38, chord: [62, 66, 69], pad: [50, 54, 57], melody: 78 },
    { bass: 33, chord: [57, 61, 64], pad: [45, 49, 52], melody: 76 },
    { bass: 35, chord: [59, 62, 66], pad: [47, 50, 54], melody: 71 },
    { bass: 35, chord: [59, 62, 66], pad: [47, 50, 54], melody: 78 },
  ];
  const arpPatterns = [
    [0, 1, 2, 1, 0, 2, 1, 2],
    [0, 2, 1, 2, 0, 1, 2, 1],
    [2, 1, 0, 1, 2, 0, 1, 0],
    [0, 1, 2, 0, 1, 2, 1, 2],
  ];
  const velocity = [0.95, 0.62, 0.78, 0.5, 0.88, 0.58, 0.72, 0.46];
  const totalBars = Math.ceil(duration / barLen) + 1;
  for (let bar = 0; bar < totalBars; bar += 1) {
    const start = bar * barLen;
    if (start > duration) break;
    const chordData = prog[bar % prog.length];
    const pattern = arpPatterns[bar % arpPatterns.length];
    warmPad(start + 0.04, chordData.pad, 0.05, barLen + 0.35);
    softBass(start, chordData.bass, 0.26, barLen * 0.92);
    softBass(start + beat * 2.5, chordData.bass + 7, 0.07, barLen * 0.45);
    for (let step = 0; step < 8; step += 1) {
      const time = start + step * (beat / 2) + (rnd() - 0.5) * 0.012;
      if (time > duration - 0.05) break;
      const idx = pattern[step];
      const octave = step >= 4 ? 12 : 0;
      const note = chordData.chord[idx] + octave;
      const human = 0.88 + 0.12 * rnd();
      feltPiano(time, note, velocity[step] * 0.19 * human, -0.28 + idx * 0.22, 1.5 + 0.25 * idx);
    }
    if (bar % 2 === 1 && start + beat * 1.5 < duration) {
      feltPiano(start + beat * 1.5, chordData.melody, 0.11, 0.16, 2.0);
    }
  }

  // 黑胶 / 磁带底噪：低通噪声 + 稀疏噼啪
  let lpL = 0;
  let lpR = 0;
  let crackle = 0;
  const crackleTimes = [];
  for (let ct = 1.2; ct < duration - 1; ct += 0.9 + rnd() * 0.8) crackleTimes.push(ct);
  let crackleIdx = 0;
  for (let i = 0; i < total; i += 1) {
    lpL = lpL * 0.982 + (rnd() * 2 - 1) * 0.018;
    lpR = lpR * 0.982 + (rnd() * 2 - 1) * 0.018;
    dryL[i] += lpL * 0.012;
    dryR[i] += lpR * 0.012;
    const t = i / rate;
    if (crackleIdx < crackleTimes.length && t >= crackleTimes[crackleIdx]) {
      crackleIdx += 1;
      crackle = 0.35 + rnd() * 0.5;
    }
    if (crackle > 0.001) {
      crackle *= 0.996;
      const v = (rnd() * 2 - 1) * crackle * 0.02;
      dryL[i] += v;
      dryR[i] += v * 0.8;
    }
  }

  // 场景转场轻提示音（保持克制，全部为原创合成）
  const cueNotes = [83, 86, 90];
  const cues = [1.4, 3.05, 7.0, 10.6, 14.8, 18.2, 21.8, 23.17, 26.4, 27.6];
  cues.forEach((at, idx) => {
    const notes = idx === 0 ? [71, 78] : [cueNotes[idx % 3], cueNotes[(idx + 1) % 3]];
    glassBell(at, notes, 0.055);
  });

  // 长混响：Schroeder comb + allpass，左右轻微去相关
  function reverb(input, offsetMs) {
    const out = new Float32Array(N);
    const combs = [29.7, 37.1, 41.1, 43.7].map((ms, i) => {
      const d = Math.round((ms + offsetMs) * rate / 1000);
      return { d, buf: new Float32Array(d), idx: 0, filter: 0, gain: 0.8 - i * 0.016, damp: 0.3 };
    });
    const pre = Math.round((0.04 + offsetMs / 1000) * rate);
    for (let i = 0; i < N; i += 1) {
      const x = i >= pre ? input[i - pre] : 0;
      let sum = 0;
      for (let c = 0; c < combs.length; c += 1) {
        const comb = combs[c];
        const y = comb.buf[comb.idx];
        comb.filter = y * (1 - comb.damp) + comb.filter * comb.damp;
        comb.buf[comb.idx] = x + comb.filter * comb.gain;
        comb.idx = (comb.idx + 1) % comb.d;
        sum += y;
      }
      out[i] = sum * 0.25;
    }
    const aps = [
      { d: Math.round(5.0 * rate / 1000), g: 0.5 },
      { d: Math.round(1.7 * rate / 1000), g: 0.5 },
    ];
    for (let a = 0; a < aps.length; a += 1) {
      const ap = aps[a];
      const buf = new Float32Array(ap.d);
      let idx = 0;
      for (let i = 0; i < N; i += 1) {
        const bo = buf[idx];
        const outV = -out[i] + bo;
        buf[idx] = out[i] + bo * ap.g;
        idx = (idx + 1) % ap.d;
        out[i] = outV;
      }
    }
    return out;
  }
  const wetL = reverb(send, 0);
  const wetR = reverb(send, 1.1);
  const masterL = new Float32Array(total);
  const masterR = new Float32Array(total);
  let peak = 0;
  for (let i = 0; i < total; i += 1) {
    const l = dryL[i] + wetL[i] * 0.62;
    const r = dryR[i] + wetR[i] * 0.62;
    masterL[i] = l;
    masterR[i] = r;
    const a = Math.max(Math.abs(l), Math.abs(r));
    if (a > peak) peak = a;
  }
  const norm = peak > 0 ? 0.72 / peak : 1;
  const fadeIn = Math.floor(rate * 0.9);
  const fadeOut = Math.floor(rate * 2.4);
  for (let i = 0; i < total; i += 1) {
    let g = norm;
    if (i < fadeIn) g *= i / fadeIn;
    const remaining = total - 1 - i;
    if (remaining < fadeOut) g *= remaining / fadeOut;
    masterL[i] *= g;
    masterR[i] *= g;
  }
  writeWav(file, masterL, masterR, rate);
  log("[bgm] original 72 BPM B-minor felt-piano ambience (stereo, synthesized)");
}

function runFF(args) {
  const res = spawnSync(FFMPEG, ["-y", "-hide_banner", "-loglevel", "error", ...args], { maxBuffer: 64 * 1024 * 1024 });
  if (res.status !== 0) throw new Error("ffmpeg failed: " + res.stderr.toString().slice(0, 2000));
}

/* ------------------------------------------------------------------ */
/* main                                                               */
/* ------------------------------------------------------------------ */
async function main() {
  log("[1/4] capturing launcher screens (cache-bust " + CACHE_BUST + ")...");
  const capture = await captureScreens();
  const images = capture.images;
  const failed = capture.checks.filter((c) => !c.ok);
  log("[ui] checks " + (capture.checks.length - failed.length) + "/" + capture.checks.length + " passed");
  if (failed.length) throw new Error("UI validation failed: " + failed.map((c) => c.name + "(" + c.detail + ")").join("; "));
  const logoBuf = readFileSync(path.join(ROOT, "public", "creeper-icon.png"));
  const logo = dataUrl(logoBuf);
  const html = buildStageHtml(images, logo, SCENES);
  const browser = await chromium.launch({ executablePath: CHROME, headless: true });
  try {
    const page = await browser.newPage({ viewport: STAGE, deviceScaleFactor: 1 });
    await page.setContent(html, { waitUntil: "load", timeout: 120000 });
    await page.evaluate(() => document.fonts.ready);
    await wait(500);

    if (PREVIEW) {
      mkdirSync(path.join(WORK, "preview"), { recursive: true });
      const times = [0.9, 2.2, 4.6, 6.95, 8.6, 12.4, 16.4, 20.2, 22.6, 23.1, 23.25, 23.9, 25.8, 27.2, 29.8];
      for (const t of times) {
        await page.evaluate((tt) => window.__render(tt), t);
        await page.screenshot({ path: path.join(WORK, "preview", "t" + t.toFixed(2) + ".png") });
      }
      log("[preview] done");
      return;
    }

    const totalFrames = Math.round(TOTAL * FPS);
    log("[2/4] rendering " + totalFrames + " frames (" + FPS + "fps, " + TOTAL + "s)...");
    const silentPath = path.join(WORK, "silent.mp4");
    const encoder = spawn(
      FFMPEG,
      ["-y", "-hide_banner", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-i", "-",
        "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", silentPath],
      { stdio: ["pipe", "ignore", "pipe"] },
    );
    let encoderErr = "";
    encoder.stderr.on("data", (chunk) => { encoderErr += chunk.toString(); });
    const frameStart = Date.now();
    for (let i = 0; i < totalFrames; i += 1) {
      const t = i / FPS;
      await page.evaluate((tt) => window.__render(tt), t);
      const buf = await page.screenshot({ type: "png" });
      await new Promise((resolve) => encoder.stdin.write(buf, resolve));
      if (i > 0 && i % 120 === 0) log("[frame] " + i + "/" + totalFrames + "  (" + ((Date.now() - frameStart) / 1000).toFixed(0) + "s)");
    }
    await new Promise((resolve) => encoder.stdin.end(resolve));
    const encoderCode = await new Promise((resolve) => encoder.once("close", resolve));
    if (encoderCode !== 0) throw new Error("frame encoder failed: " + encoderErr.slice(-1200));
    log("[frame] all " + totalFrames + " frames done in " + ((Date.now() - frameStart) / 1000).toFixed(0) + "s");

    // poster from the final end card
    await page.evaluate((tt) => window.__render(tt), TOTAL - 0.12);
    const posterPath = path.join(OUT, "promo-poster-final.png");
    await page.screenshot({ path: posterPath });
    log("[poster] " + posterPath);

    log("[3/4] synthesising ambience...");
    const audioPath = path.join(WORK, "ambient.wav");
    makeAudio(audioPath, TOTAL);

    log("[4/4] muxing final mp4...");
    const finalPath = path.join(OUT, "promo-0.1.7-final.mp4");
    runFF([
      "-i", silentPath, "-i", audioPath,
      "-map", "0:v:0", "-map", "1:a:0",
      "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
      "-af", "loudnorm=I=-20:TP=-4:LRA=7",
      "-movflags", "+faststart", "-shortest", finalPath,
    ]);
    log("[done] " + finalPath);
  } finally {
    await browser.close();
  }
  if (!KEEP) rmSync(WORK, { recursive: true, force: true });
  log("[clean] removed " + WORK);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
