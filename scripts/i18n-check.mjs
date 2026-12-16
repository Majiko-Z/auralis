#!/usr/bin/env node
/** Browser smoke test for the English interface. */
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const artifacts = path.join(root, "artifacts", "ui");
const previewUrl = "http://127.0.0.1:4173";
const edgeCandidates = [
  process.env.EDGE_PATH,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
].filter(Boolean);
const edge = edgeCandidates.find((candidate) => existsSync(candidate));
if (!edge) throw new Error("Microsoft Edge not found.");
if (!existsSync(path.join(root, "dist", "index.html"))) {
  throw new Error("dist/index.html missing. Run npm run build first.");
}
await mkdir(artifacts, { recursive: true });

const server = spawn(
  process.execPath,
  [path.join(root, "node_modules", "vite", "bin", "vite.js"), "preview", "--host", "127.0.0.1", "--port", "4173", "--strictPort"],
  { cwd: root, stdio: "pipe", windowsHide: true },
);
let serverLog = "";
server.stdout.on("data", (chunk) => (serverLog += chunk.toString()));
server.stderr.on("data", (chunk) => (serverLog += chunk.toString()));

async function waitForServer() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      if ((await fetch(previewUrl)).ok) return;
    } catch {
      // still booting
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`Preview server did not start.\n${serverLog}`);
}

const browser = await chromium.launch({ executablePath: edge, headless: true });
const failures = [];
const pages = [];
try {
  await waitForServer();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  await context.addInitScript(() => {
    if (!window.localStorage.getItem("auralis.language")) {
      window.localStorage.setItem("auralis.language", "en");
    }
  });
  const page = await context.newPage();
  await page.goto(previewUrl, { waitUntil: "networkidle" });
  await page.locator(".page-header h1").waitFor();
  const navCount = await page.locator(".nav-item").count();
  for (let index = 0; index < navCount; index += 1) {
    await page.locator(".nav-item").nth(index).click();
    await page.waitForTimeout(250);
    const result = await page.evaluate(() => {
      const cjk = /[\u3400-\u9fff]/;
      const visible = document.body.innerText;
      const cjkLines = visible
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line && cjk.test(line));
      const attributes = [];
      for (const element of document.querySelectorAll("[aria-label], [title], [placeholder], [alt]")) {
        for (const name of ["aria-label", "title", "placeholder", "alt"]) {
          const value = element.getAttribute(name);
          if (value && cjk.test(value)) attributes.push(`${name}=${value}`);
        }
      }
      return {
        title: document.title,
        heading: document.querySelector(".page-header h1")?.textContent ?? "",
        lang: document.documentElement.lang,
        cjkLines: [...new Set(cjkLines)].slice(0, 30),
        cjkAttributes: [...new Set(attributes)].slice(0, 20),
      };
    });
    pages.push({ index, ...result });
    if (result.lang !== "en") failures.push(`page ${index}: html lang is ${result.lang}`);
    if (result.lang === "en" && /[\u3400-\u9fff]/.test(result.title)) {
      failures.push(`page ${index}: title has Chinese: ${result.title}`);
    }
    if (result.cjkLines.length > 0) failures.push(`page ${index}: Chinese text: ${result.cjkLines.join(" | ")}`);
    if (result.cjkAttributes.length > 0) {
      failures.push(`page ${index}: Chinese attributes: ${result.cjkAttributes.join(" | ")}`);
    }
    await page.screenshot({
      path: path.join(artifacts, `english-${index}.png`),
      fullPage: false,
    });
  }
  // Exercise the Settings language selector in both directions.
  await page.locator(".nav-item").nth(5).click();
  await page.locator(".settings-page").waitFor();
  await page.locator(".language-picker button").filter({ hasText: "Simplified Chinese" }).click();
  await page.waitForFunction(() => document.documentElement.lang === "zh-CN", null, { timeout: 8000 });
  await page.locator(".page-header h1").waitFor();
  const chineseLang = await page.evaluate(() => document.documentElement.lang);
  if (chineseLang !== "zh-CN") failures.push(`language switch to Chinese: ${chineseLang}`);
  await page.locator(".nav-item").nth(5).click();
  await page.locator(".settings-page").waitFor();
  await page.locator(".language-picker button").filter({ hasText: "English" }).click();
  await page.waitForFunction(() => document.documentElement.lang === "en", null, { timeout: 8000 });
  await page.locator(".page-header h1").waitFor();
  const englishLang = await page.evaluate(() => document.documentElement.lang);
  if (englishLang !== "en") failures.push(`language switch to English: ${englishLang}`);
  console.log(JSON.stringify({ languageToggle: { chineseLang, englishLang } }, null, 2));
} finally {
  await browser.close();
  server.kill();
}
const report = { generatedAt: new Date().toISOString(), pages, failures };
await writeFile(path.join(artifacts, "i18n-check.json"), JSON.stringify(report, null, 2), "utf8");
console.log(JSON.stringify(report, null, 2));
if (failures.length > 0) process.exitCode = 1;
