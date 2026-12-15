#!/usr/bin/env node
/** M4 200% zoom audit: 720x450 is 1440x900 at 200%. */
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const artifacts = path.join(root, "artifacts", "ui", "zoom");
const previewUrl = "http://127.0.0.1:4174";
const edgeCandidates = [
  process.env.EDGE_PATH,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
].filter(Boolean);
const edge = edgeCandidates.find((candidate) => existsSync(candidate));
if (!edge) throw new Error("Microsoft Edge not found. Set EDGE_PATH.");
const viteBin = path.join(root, "node_modules", "vite", "bin", "vite.js");
if (!existsSync(viteBin)) throw new Error("Vite is not installed.");
if (!existsSync(path.join(root, "dist", "index.html"))) throw new Error("dist/index.html missing.");

await mkdir(artifacts, { recursive: true });
const server = spawn(process.execPath, [viteBin, "preview", "--host", "127.0.0.1", "--port", "4174", "--strictPort"], {
  cwd: root, stdio: "pipe", windowsHide: true,
});
let log = "";
server.stdout.on("data", (chunk) => (log += chunk.toString()));
server.stderr.on("data", (chunk) => (log += chunk.toString()));
for (let attempt = 0; attempt < 80; attempt += 1) {
  try { const response = await fetch("http://127.0.0.1:4174"); if (response.ok) break; } catch {}
  await new Promise((resolve) => setTimeout(resolve, 150));
}

const views = [
  ["概览", ".overview-page"],
  ["音效播放", ".soundboard-page"],
  ["音乐库", ".library-page"],
  ["设备占用", ".devices-page"],
  ["应用转发", ".capture-page"],
  ["设置", ".settings-page"],
];
const failures = [];
const checks = [];
const browser = await chromium.launch({ executablePath: edge, headless: true });
const context = await browser.newContext({
  viewport: { width: 720, height: 450 },
  deviceScaleFactor: 1,
  reducedMotion: "reduce",
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
try {
  await page.goto(previewUrl, { waitUntil: "networkidle" });
  await page.locator(".page-header h1").waitFor();
  for (const [label, selector] of views) {
    await page.locator(".nav-item").filter({ hasText: label }).click();
    await page.locator(selector).waitFor();
    const layout = await page.evaluate((sel) => {
      const main = document.querySelector(".main-scroll");
      const pageEl = document.querySelector(sel);
      const topbar = document.querySelector(".topbar");
      const body = document.body;
      const html = document.documentElement;
      return {
        bodyOverflow: body.scrollWidth > body.clientWidth + 1,
        htmlOverflow: html.scrollWidth > html.clientWidth + 1,
        mainOverflow: main ? main.scrollWidth > main.clientWidth + 1 : true,
        pageOverflow: pageEl ? pageEl.scrollWidth > pageEl.clientWidth + 1 : true,
        topbarOverflow: topbar ? topbar.scrollWidth > topbar.clientWidth + 1 : false,
        pageRight: pageEl?.getBoundingClientRect().right ?? 0,
        mainRight: main?.getBoundingClientRect().right ?? 0,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        headerVisible: !!document.querySelector(".page-header h1"),
      };
    }, selector);
    const missingLabels = await page.evaluate(() => {
      const elements = Array.from(document.querySelectorAll("button, a[href], input, select, textarea"));
      return elements
        .filter((element) => {
          const el = element;
          const aria = el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.getAttribute("title");
          const labels = el.labels ? Array.from(el.labels).map((label) => label.textContent || "").join(" ") : "";
          const text = (el.textContent || "").trim();
          const placeholder = el.getAttribute("placeholder") || "";
          return !(aria || labels.trim() || text || placeholder);
        })
        .map((element) => `${element.tagName.toLowerCase()}:${element.className || element.id || "?"}`)
        .slice(0, 12);
    });
    checks.push({ label, layout, missingLabels });
    if (missingLabels.length > 0) failures.push(`${label}: unlabeled controls ${missingLabels.join(", ")}`);
    const bad = layout.bodyOverflow || layout.htmlOverflow || layout.mainOverflow || layout.pageOverflow || layout.topbarOverflow || layout.pageRight > layout.viewportWidth + 1;
    if (bad) failures.push(`${label}: ${JSON.stringify(layout)}`);
    await page.screenshot({ path: path.join(artifacts, `${label}.png`), fullPage: false });
  }
  const skip = await page.evaluate(() => !!document.querySelector("a[href='#main-content'], .skip-link"));
  if (!skip) failures.push("no skip link");
  const live = await page.evaluate(() => ({
    exists: !!document.querySelector("[role='status'][aria-live]"),
    text: document.querySelector("[role='status'][aria-live]")?.textContent?.trim() ?? "",
    currentNav: document.querySelectorAll("[aria-current='page']").length,
  }));
  if (!live.exists || !live.text) failures.push(`aria-live status missing: ${JSON.stringify(live)}`);
  if (live.currentNav !== 1) failures.push(`aria-current count is ${live.currentNav}`);

  await page.keyboard.press("Control+k");
  await page.locator(".palette").waitFor();
  const palette = await page.evaluate(() => {
    const el = document.querySelector(".palette");
    const list = document.querySelector(".palette-list");
    const input = document.querySelector(".palette-input input");
    const rect = el?.getBoundingClientRect();
    return {
      width: rect?.width ?? 0,
      height: rect?.height ?? 0,
      top: rect?.top ?? 0,
      left: rect?.left ?? 0,
      right: rect?.right ?? 0,
      bottom: rect?.bottom ?? 0,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      listOverflow: list ? list.scrollWidth > list.clientWidth + 1 : true,
      inputFocused: document.activeElement === input,
    };
  });
  checks.push({ label: "命令面板", palette });
  if (
    palette.right > palette.viewportWidth + 1 ||
    palette.bottom > palette.viewportHeight + 1 ||
    palette.left < -1 ||
    palette.top < -1 ||
    palette.listOverflow ||
    !palette.inputFocused
  ) {
    failures.push(`命令面板: ${JSON.stringify(palette)}`);
  }
  await page.screenshot({ path: path.join(artifacts, "命令面板.png"), fullPage: false });
  await page.keyboard.press("Escape");
  await page.locator(".palette").waitFor({ state: "detached" });
} catch (error) {
  failures.push(error instanceof Error ? error.message : String(error));
} finally {
  await browser.close();
  server.kill();
}
const report = { generatedAt: new Date().toISOString(), viewport: "720x450 (200% of 1440x900)", checks, failures, errors };
await writeFile(path.join(artifacts, "zoom-check.json"), JSON.stringify(report, null, 2), "utf8");
console.log(`Zoom views: ${checks.length}, failures: ${failures.length}`);
for (const failure of failures) console.log(`- ${failure}`);
console.log(`Report: ${path.join(artifacts, "zoom-check.json")}`);
if (failures.length > 0) process.exitCode = 1;
