#!/usr/bin/env node
/**
 * Seed 10,000 library records into a temporary app database, launch the real
 * WebView2 UI, and measure virtual-list DOM counts + scroll responsiveness.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const exe = process.argv[2] ?? path.join("F:\\dev\\auralis-target", "release", "auralis.exe");
const artifacts = path.join(root, "artifacts", "desktop");
const localAppData = process.env.LOCALAPPDATA;
if (!localAppData) throw new Error("LOCALAPPDATA is unavailable");
const dataRoot = path.join(localAppData, "Auralis");
const dbPath = path.join(dataRoot, "data", "auralis.db");
const port = 9223;

mkdirSync(artifacts, { recursive: true });

function killTree(pid) {
  try {
    execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
  } catch {
    // Process already exited.
  }
}

function launch(remoteDebug) {
  return spawn(exe, [], {
    cwd: path.dirname(exe),
    env: {
      ...process.env,
      ...(remoteDebug
        ? { WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}` }
        : {}),
    },
    stdio: "ignore",
    windowsHide: false,
  });
}

async function waitForCdp() {
  for (let attempt = 0; attempt < 160; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (response.ok) return;
    } catch {
      // WebView2 still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`WebView2 CDP did not start on ${port}`);
}

let app;
let browser;
try {
  execFileSync(exe, ["--uninstall-cleanup"], { stdio: "ignore", timeout: 30_000 });

  // First launch creates schema v4 and exits; then seed 10k fake records.
  const initializer = launch(false);
  await new Promise((resolve) => setTimeout(resolve, 3500));
  killTree(initializer.pid);
  await new Promise((resolve) => setTimeout(resolve, 800));
  if (!existsSync(dbPath)) throw new Error(`Database was not created: ${dbPath}`);

  const seed = `
import sqlite3
con = sqlite3.connect(r"${dbPath}")
con.execute("PRAGMA foreign_keys = ON")
rows = []
for i in range(10000):
    rows.append((
        f"scale-{i:05}",
        rf"C:\\scale\\missing-{i:05}.wav",
        f"素材 {i:05}",
        500 + (i % 2000),
        48000,
        2,
        "[]",
        1792000000 + i,
    ))
con.executemany(
    "INSERT INTO sounds (id, path, title, duration_ms, sample_rate, channels, peaks, added_at, collection_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)",
    rows,
)
con.commit()
print(con.execute("SELECT COUNT(*) FROM sounds").fetchone()[0])
con.close()
`;
  const seeded = execFileSync("python", ["-c", seed], { encoding: "utf8" }).trim();
  if (seeded !== "10000") throw new Error(`Unexpected seeded count: ${seeded}`);

  app = launch(true);
  await waitForCdp();
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const pages = browser.contexts().flatMap((context) => context.pages());
  const page = pages.find((candidate) => !candidate.url().startsWith("devtools://"));
  if (!page) throw new Error("No WebView page exposed by CDP");
  await page.locator(".page-header h1").waitFor({ timeout: 30000 });

  const started = Date.now();
  await page.locator(".nav-item").filter({ hasText: "音乐库" }).click();
  await page.locator(".library-row").first().waitFor({ timeout: 30000 });
  const loadMs = Date.now() - started;

  const before = await page.evaluate(() => {
    const viewport = document.querySelector(".library-viewport");
    return {
      rows: document.querySelectorAll(".library-row").length,
      cards: document.querySelectorAll(".library-card").length,
      totalLabel: document.querySelector(".library-stats")?.textContent ?? "",
      viewportHeight: viewport?.clientHeight ?? 0,
      scrollHeight: viewport?.scrollHeight ?? 0,
      bodyOverflow: document.body.scrollWidth > window.innerWidth + 1,
    };
  });

  const middleStart = Date.now();
  await page.evaluate(() => {
    const viewport = document.querySelector(".library-viewport");
    if (viewport) viewport.scrollTop = Math.floor(viewport.scrollHeight / 2);
  });
  await page.waitForTimeout(250);
  const middle = await page.evaluate(() => ({
    rows: document.querySelectorAll(".library-row").length,
    scrollTop: document.querySelector(".library-viewport")?.scrollTop ?? 0,
  }));
  const middleMs = Date.now() - middleStart;

  await page.evaluate(() => {
    const viewport = document.querySelector(".library-viewport");
    if (viewport) viewport.scrollTop = viewport.scrollHeight;
  });
  await page.waitForTimeout(250);
  const end = await page.evaluate(() => ({
    rows: document.querySelectorAll(".library-row").length,
    scrollTop: document.querySelector(".library-viewport")?.scrollTop ?? 0,
  }));

  await page.screenshot({ path: path.join(artifacts, "desktop-library-10k.png"), fullPage: false });
  const report = {
    generatedAt: new Date().toISOString(),
    loadMs,
    middleMs,
    before,
    middle,
    end,
    domRowsBounded: before.rows < 80 && middle.rows < 80 && end.rows < 80,
  };
  writeFileSync(
    path.join(artifacts, "library-scale-check.json"),
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
  if (!report.domRowsBounded) throw new Error("Virtualized DOM row count exceeded 80");
} finally {
  if (browser) await browser.close().catch(() => undefined);
  if (app) killTree(app.pid);
  await new Promise((resolve) => setTimeout(resolve, 800));
  try {
    execFileSync(exe, ["--uninstall-cleanup"], { stdio: "ignore", timeout: 30_000 });
  } catch {
    // Cleanup is best-effort if the process is still exiting.
  }
}
