#!/usr/bin/env node
/** Automated screen-reader/ARIA audit for both languages and themes. */
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const artifacts = path.join(root, "artifacts", "ui");
const previewUrl = "http://127.0.0.1:4173";
const edge = [
  process.env.EDGE_PATH,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
].filter(Boolean).find((candidate) => existsSync(candidate));
if (!edge) throw new Error("Microsoft Edge not found.");
const axePath = path.join(root, "node_modules", "axe-core", "axe.min.js");
if (!existsSync(axePath)) throw new Error("axe-core is not installed.");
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
const checks = [];
const failures = [];
try {
  await waitForServer();
  for (const language of ["zh-CN", "en"]) {
    for (const theme of ["light", "dark"]) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        reducedMotion: "reduce",
      });
      await context.addInitScript(
        ({ language, theme }) => {
          window.localStorage.setItem("auralis.language", language);
          window.localStorage.setItem("auralis.theme", theme);
        },
        { language, theme },
      );
      const page = await context.newPage();
      await page.goto(previewUrl, { waitUntil: "networkidle" });
      await page.locator(".page-header h1").waitFor();
      await page.addScriptTag({ path: axePath });
      const navCount = await page.locator(".nav-item").count();
      for (let index = 0; index < navCount; index += 1) {
        await page.locator(".nav-item").nth(index).click();
        await page.waitForTimeout(220);
        const result = await page.evaluate(async () => {
          const axe = window.axe;
          const report = await axe.run(document, {
            runOnly: {
              type: "tag",
              values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"],
            },
          });
          return {
            heading: document.querySelector(".page-header h1")?.textContent ?? "",
            lang: document.documentElement.lang,
            violations: report.violations.map((violation) => ({
              id: violation.id,
              impact: violation.impact,
              help: violation.help,
              nodes: violation.nodes.slice(0, 5).map((node) => node.target.join(" ")),
            })),
          };
        });
        checks.push({ language, theme, page: index, ...result });
        if (result.violations.length > 0) {
          failures.push(`${language}/${theme}/page-${index}: ${result.violations.map((v) => v.id).join(", ")}`);
        }
        if (language === "en" && /[\u3400-\u9fff]/.test(result.heading)) {
          failures.push(`${language}/${theme}/page-${index}: English heading contains Chinese`);
        }
      }
      await context.close();
    }
  }
} finally {
  await browser.close();
  server.kill();
}
const report = { generatedAt: new Date().toISOString(), checks, failures };
await writeFile(path.join(artifacts, "a11y-check.json"), JSON.stringify(report, null, 2), "utf8");
console.log(JSON.stringify(report, null, 2));
if (failures.length > 0) process.exitCode = 1;
