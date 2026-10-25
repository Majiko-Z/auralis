#!/usr/bin/env node
/**
 * Real Tauri/WebView2 smoke test for the release binary.
 *
 * Launches the app with WebView2 remote debugging enabled, connects through
 * Playwright, verifies that the React UI received backend bootstrap data,
 * switches to the light theme, verifies persistence after a reload, and saves
 * both theme screenshots. This exercises the actual Tauri command bridge, not
 * the browser-preview fallback.
 */
import { spawn, execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const exe = process.argv[2] ?? path.join("F:\\dev\\auralis-target", "release", "auralis.exe");
const artifacts = path.join(root, "artifacts", "desktop");
await mkdir(artifacts, { recursive: true });

if (!existsSync(exe)) {
  throw new Error(`Release binary not found: ${exe}. Run npm run tauri:build first.`);
}

const app = spawn(exe, [], {
  cwd: path.dirname(exe),
  env: {
    ...process.env,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=9222",
  },
  stdio: "ignore",
  windowsHide: false,
});

async function waitForCdp() {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      const response = await fetch("http://127.0.0.1:9222/json/version");
      if (response.ok) return;
    } catch {
      // WebView2 is still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("WebView2 remote debugging did not become available on port 9222.");
}

let browser;
try {
  await waitForCdp();
  browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
  const pages = browser.contexts().flatMap((context) => context.pages());
  const page = pages.find((candidate) => !candidate.url().startsWith("devtools://"));
  if (!page) {
    throw new Error(`No WebView page exposed by CDP. Pages: ${pages.map((p) => p.url()).join(", ")}`);
  }

  await page.locator(".page-header h1").waitFor({ timeout: 30000 });
  const boot = await page.evaluate(() => ({
    runtime: document.querySelector(".os-chip-label")?.textContent,
    dataTheme: document.documentElement.dataset.theme,
    bodyText: document.body.innerText.slice(0, 500),
  }));

  if (!boot.bodyText.includes("桌面基座")) {
    throw new Error(`Unexpected UI content: ${boot.bodyText}`);
  }
  if (boot.bodyText.includes("浏览器预览")) {
    throw new Error("Desktop app rendered the browser-preview fallback instead of Tauri bootstrap data.");
  }
  if (!boot.runtime?.includes("Windows")) {
    throw new Error(`Expected real Windows system label, got: ${boot.runtime}`);
  }

  const initialLayout = await page.evaluate(() => {
    const main = document.querySelector(".main-scroll");
    const pageEl = document.querySelector(".page");
    return {
      mainOverflow: main ? main.scrollWidth > main.clientWidth + 1 : true,
      pageOverflow: pageEl ? pageEl.scrollWidth > pageEl.clientWidth + 1 : true,
      width: window.innerWidth,
      height: window.innerHeight,
    };
  });

  await page.locator(".theme-switch button").nth(2).click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(artifacts, "desktop-dark.png"), fullPage: false });

  await page.locator(".theme-switch button").nth(1).click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(artifacts, "desktop-light.png"), fullPage: false });

  // Use dark for the persistence assertion: the host system currently prefers
  // light, so a backend that failed to persist would fall back to light and be
  // caught here.
  await page.locator(".theme-switch button").nth(2).click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  await page.reload({ waitUntil: "networkidle" });
  await page.locator(".page-header h1").waitFor({ timeout: 30000 });
  const persisted = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    stored: window.localStorage.getItem("auralis.theme"),
  }));
  if (persisted.theme !== "dark") {
    throw new Error(`Theme did not persist through reload: ${JSON.stringify(persisted)}`);
  }

  const result = {
    generatedAt: new Date().toISOString(),
    exe,
    runtimeLabel: boot.runtime,
    initialTheme: boot.dataTheme,
    initialLayout,
    persistedTheme: persisted.theme,
    desktopFallbackDetected: boot.bodyText.includes("浏览器预览"),
  };
  await writeFile(path.join(artifacts, "desktop-check.json"), `${JSON.stringify(result, null, 2)}\n`, "utf8");
  console.log(JSON.stringify(result, null, 2));
} finally {
  try {
    if (browser) await browser.close();
  } catch {
    // closing a WebView debug connection can race with app shutdown
  }
  try {
    execFileSync("taskkill.exe", ["/PID", String(app.pid), "/T", "/F"], { stdio: "ignore" });
  } catch {
    // already exited
  }
}
