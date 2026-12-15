#!/usr/bin/env node
/**
 * Browser-based UI smoke test. Uses the locally installed Microsoft Edge via
 * playwright-core (no browser download) and checks the built Vite preview.
 *
 * It verifies:
 * - dark and light themes render;
 * - overview and settings views fit without horizontal overflow;
 * - key content is present;
 * - screenshots are written to artifacts/ui for manual review.
 */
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
if (!edge) {
  throw new Error("Microsoft Edge not found. Set EDGE_PATH to a Chromium browser executable.");
}

const viteBin = path.join(root, "node_modules", "vite", "bin", "vite.js");
if (!existsSync(viteBin)) {
  throw new Error("Vite is not installed. Run npm install first.");
}
if (!existsSync(path.join(root, "dist", "index.html"))) {
  throw new Error("dist/index.html missing. Run npm run build first.");
}

await mkdir(artifacts, { recursive: true });

const server = spawn(process.execPath, [viteBin, "preview", "--host", "127.0.0.1", "--port", "4173", "--strictPort"], {
  cwd: root,
  stdio: "pipe",
  windowsHide: true,
});

let serverLog = "";
server.stdout.on("data", (chunk) => (serverLog += chunk.toString()));
server.stderr.on("data", (chunk) => (serverLog += chunk.toString()));

async function waitForServer() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const response = await fetch(previewUrl);
      if (response.ok) return;
    } catch {
      // server still booting
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`Preview server did not start.\n${serverLog}`);
}

const failures = [];
const checks = [];
const browser = await chromium.launch({ executablePath: edge, headless: true });
try {
  await waitForServer();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") pageErrors.push(message.text());
  });

  const sizes = [
    { width: 1024, height: 700 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
  ];
  const themes = ["dark", "light"];

  await page.goto(previewUrl, { waitUntil: "networkidle" });
  await page.locator(".page-header h1").waitFor();

  for (const theme of themes) {
    await page.evaluate((nextTheme) => window.localStorage.setItem("auralis.theme", nextTheme), theme);
    for (const size of sizes) {
      await page.setViewportSize(size);
      await page.reload({ waitUntil: "networkidle" });
      await page.locator(".page-header h1").waitFor();
      const effectiveTheme = await page.evaluate(() => document.documentElement.dataset.theme);
      if (effectiveTheme !== theme) {
        failures.push(`${theme}/${size.width}: dataset.theme is ${effectiveTheme}`);
      }

      const layout = await page.evaluate(() => {
        const main = document.querySelector(".main-scroll");
        const pageEl = document.querySelector(".page");
        const sidebar = document.querySelector(".sidebar");
        const body = document.body;
        const html = document.documentElement;
        return {
          bodyOverflow: body.scrollWidth > body.clientWidth + 1,
          htmlOverflow: html.scrollWidth > html.clientWidth + 1,
          mainOverflow: main ? main.scrollWidth > main.clientWidth + 1 : true,
          pageOverflow: pageEl ? pageEl.scrollWidth > pageEl.clientWidth + 1 : true,
          sidebarOverflow: sidebar ? sidebar.scrollWidth > sidebar.clientWidth + 1 : true,
          mainRight: main?.getBoundingClientRect().right ?? 0,
          pageRight: pageEl?.getBoundingClientRect().right ?? 0,
          viewportWidth: window.innerWidth,
        };
      });

      checks.push({ theme, size, view: "overview", layout });
      if (layout.bodyOverflow || layout.htmlOverflow || layout.mainOverflow || layout.pageOverflow || layout.sidebarOverflow) {
        failures.push(`${theme}/${size.width}/overview: horizontal overflow ${JSON.stringify(layout)}`);
      }
      if (layout.pageRight > layout.viewportWidth + 1 || layout.mainRight > layout.viewportWidth + 1) {
        failures.push(`${theme}/${size.width}/overview: content extends beyond viewport ${JSON.stringify(layout)}`);
      }

      await page.screenshot({
        path: path.join(artifacts, `${theme}-${size.width}-overview.png`),
        fullPage: false,
      });

      await page.locator(".nav-item").filter({ hasText: "设置" }).click();
      await page.locator(".settings-page").waitFor();
      const settingsLayout = await page.evaluate(() => {
        const main = document.querySelector(".main-scroll");
        const pageEl = document.querySelector(".settings-page");
        return {
          mainOverflow: main ? main.scrollWidth > main.clientWidth + 1 : true,
          pageOverflow: pageEl ? pageEl.scrollWidth > pageEl.clientWidth + 1 : true,
          mainRight: main?.getBoundingClientRect().right ?? 0,
          pageRight: pageEl?.getBoundingClientRect().right ?? 0,
          viewportWidth: window.innerWidth,
        };
      });
      checks.push({ theme, size, view: "settings", layout: settingsLayout });
      if (settingsLayout.mainOverflow || settingsLayout.pageOverflow) {
        failures.push(`${theme}/${size.width}/settings: horizontal overflow ${JSON.stringify(settingsLayout)}`);
      }
      if (settingsLayout.pageRight > settingsLayout.viewportWidth + 1 || settingsLayout.mainRight > settingsLayout.viewportWidth + 1) {
        failures.push(`${theme}/${size.width}/settings: content extends beyond viewport ${JSON.stringify(settingsLayout)}`);
      }
      await page.screenshot({
        path: path.join(artifacts, `${theme}-${size.width}-settings.png`),
        fullPage: false,
      });

      await page.locator(".nav-item").filter({ hasText: "音效播放" }).click();
      await page.locator(".soundboard-page").waitFor();
      const soundboardLayout = await page.evaluate(() => {
        const main = document.querySelector(".main-scroll");
        const pageEl = document.querySelector(".soundboard-page");
        const grid = document.querySelector(".pad-grid");
        return {
          mainOverflow: main ? main.scrollWidth > main.clientWidth + 1 : true,
          pageOverflow: pageEl ? pageEl.scrollWidth > pageEl.clientWidth + 1 : true,
          gridOverflow: grid ? grid.scrollWidth > grid.clientWidth + 1 : true,
          mainRight: main?.getBoundingClientRect().right ?? 0,
          pageRight: pageEl?.getBoundingClientRect().right ?? 0,
          viewportWidth: window.innerWidth,
        };
      });
      checks.push({ theme, size, view: "soundboard", layout: soundboardLayout });
      if (
        soundboardLayout.mainOverflow ||
        soundboardLayout.pageOverflow ||
        soundboardLayout.gridOverflow
      ) {
        failures.push(`${theme}/${size.width}/soundboard: horizontal overflow ${JSON.stringify(soundboardLayout)}`);
      }
      if (
        soundboardLayout.pageRight > soundboardLayout.viewportWidth + 1 ||
        soundboardLayout.mainRight > soundboardLayout.viewportWidth + 1
      ) {
        failures.push(`${theme}/${size.width}/soundboard: content extends beyond viewport ${JSON.stringify(soundboardLayout)}`);
      }
      await page.screenshot({
        path: path.join(artifacts, `${theme}-${size.width}-soundboard.png`),
        fullPage: false,
      });

      await page.locator(".nav-item").filter({ hasText: "音乐库" }).click();
      await page.locator(".library-page").waitFor();
      const libraryLayout = await page.evaluate(() => {
        const main = document.querySelector(".main-scroll");
        const pageEl = document.querySelector(".library-page");
        const layout = document.querySelector(".library-layout");
        return {
          mainOverflow: main ? main.scrollWidth > main.clientWidth + 1 : true,
          pageOverflow: pageEl ? pageEl.scrollWidth > pageEl.clientWidth + 1 : true,
          layoutOverflow: layout ? layout.scrollWidth > layout.clientWidth + 1 : true,
          pageRight: pageEl?.getBoundingClientRect().right ?? 0,
          viewportWidth: window.innerWidth,
        };
      });
      checks.push({ theme, size, view: "library", layout: libraryLayout });
      if (libraryLayout.mainOverflow || libraryLayout.pageOverflow || libraryLayout.layoutOverflow) {
        failures.push(`${theme}/${size.width}/library: horizontal overflow ${JSON.stringify(libraryLayout)}`);
      }
      if (libraryLayout.pageRight > libraryLayout.viewportWidth + 1) {
        failures.push(`${theme}/${size.width}/library: content extends beyond viewport ${JSON.stringify(libraryLayout)}`);
      }
      await page.screenshot({
        path: path.join(artifacts, `${theme}-${size.width}-library.png`),
        fullPage: false,
      });

      await page.locator(".nav-item").filter({ hasText: "设备占用" }).click();
      await page.locator(".devices-page").waitFor();
      const devicesLayout = await page.evaluate(() => {
        const main = document.querySelector(".main-scroll");
        const pageEl = document.querySelector(".devices-page");
        const columns = document.querySelector(".session-columns");
        return {
          mainOverflow: main ? main.scrollWidth > main.clientWidth + 1 : true,
          pageOverflow: pageEl ? pageEl.scrollWidth > pageEl.clientWidth + 1 : true,
          columnsOverflow: columns ? columns.scrollWidth > columns.clientWidth + 1 : false,
          pageRight: pageEl?.getBoundingClientRect().right ?? 0,
          viewportWidth: window.innerWidth,
        };
      });
      checks.push({ theme, size, view: "devices", layout: devicesLayout });
      if (devicesLayout.mainOverflow || devicesLayout.pageOverflow || devicesLayout.columnsOverflow) {
        failures.push(`${theme}/${size.width}/devices: horizontal overflow ${JSON.stringify(devicesLayout)}`);
      }
      if (devicesLayout.pageRight > devicesLayout.viewportWidth + 1) {
        failures.push(`${theme}/${size.width}/devices: content beyond viewport ${JSON.stringify(devicesLayout)}`);
      }
      await page.screenshot({
        path: path.join(artifacts, `${theme}-${size.width}-devices.png`),
        fullPage: false,
      });

      await page.keyboard.press("Control+k");
      await page.locator(".palette").waitFor();
      const paletteLayout = await page.evaluate(() => {
        const palette = document.querySelector(".palette");
        const rect = palette?.getBoundingClientRect();
        return {
          visible: Boolean(palette),
          right: rect?.right ?? 0,
          left: rect?.left ?? 0,
          viewportWidth: window.innerWidth,
        };
      });
      for (let i = 0; i < 12; i += 1) await page.keyboard.press("Tab");
      const focusStayedInPalette = await page.evaluate(
        () => Boolean(document.activeElement?.closest(".palette")),
      );
      if (!focusStayedInPalette) {
        failures.push(`${theme}/${size.width}/palette: focus escaped the dialog`);
      }
      await page.keyboard.press("Shift+Tab");
      checks.push({ theme, size, view: "palette", layout: paletteLayout });
      if (!paletteLayout.visible || paletteLayout.left < 0 || paletteLayout.right > paletteLayout.viewportWidth + 1) {
        failures.push(`${theme}/${size.width}/palette: out of viewport ${JSON.stringify(paletteLayout)}`);
      }
      await page.screenshot({
        path: path.join(artifacts, `${theme}-${size.width}-palette.png`),
        fullPage: false,
      });
      await page.keyboard.press("Escape");
      await page.locator(".palette").waitFor({ state: "detached" });
    }
  }

  // Exercise the actual theme control and verify the persisted value survives
  // a reload, rather than only setting localStorage from the test harness.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.reload({ waitUntil: "networkidle" });
  await page.locator(".theme-switch button").nth(2).click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  await page.reload({ waitUntil: "networkidle" });
  const persistedTheme = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    stored: window.localStorage.getItem("auralis.theme"),
  }));
  if (persistedTheme.theme !== "dark" || persistedTheme.stored !== "dark") {
    failures.push(`theme control did not persist: ${JSON.stringify(persistedTheme)}`);
  }

  // Check the capture page as a representative non-overview page.
  await page.locator(".nav-item").filter({ hasText: "应用转发" }).click();
  await page.locator(".capture-page").waitFor();
  const placeholderLayout = await page.evaluate(() => {
    const main = document.querySelector(".main-scroll");
    const pageEl = document.querySelector(".capture-page");
    return {
      mainOverflow: main ? main.scrollWidth > main.clientWidth + 1 : true,
      pageOverflow: pageEl ? pageEl.scrollWidth > pageEl.clientWidth + 1 : true,
    };
  });
  checks.push({ theme: "dark", size: { width: 1440, height: 900 }, view: "capture", layout: placeholderLayout });
  if (placeholderLayout.mainOverflow || placeholderLayout.pageOverflow) {
    failures.push(`dark/1440/capture: horizontal overflow ${JSON.stringify(placeholderLayout)}`);
  }
  await page.screenshot({ path: path.join(artifacts, "dark-1440-capture.png"), fullPage: false });

  if (pageErrors.length > 0) {
    failures.push(`browser errors: ${pageErrors.join(" | ")}`);
  }

  const report = {
    generatedAt: new Date().toISOString(),
    previewUrl,
    sizes,
    themes,
    checks,
    pageErrors,
    failures,
  };
  await writeFile(path.join(artifacts, "ui-check.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");

  console.log(`UI checks: ${checks.length} views, ${failures.length} failures`);
  if (failures.length > 0) {
    for (const failure of failures) console.error(`- ${failure}`);
    process.exitCode = 1;
  } else {
    console.log(`Screenshots: ${artifacts}`);
  }
} finally {
  await browser.close();
  server.kill();
}

