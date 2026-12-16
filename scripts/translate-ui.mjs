#!/usr/bin/env node
/**
 * Build the English dictionary for the UI strings collected by the i18n
 * codemod. Run only when the Chinese source strings change; the resulting
 * src/locales/en.json is committed and used at runtime.
 */
import { readFileSync, writeFileSync } from "node:fs";

const source = JSON.parse(readFileSync("artifacts/ui-strings-zh.json", "utf8"));
const existing = JSON.parse(readFileSync("src/locales/en.json", "utf8"));
const overrides = JSON.parse(readFileSync("scripts/i18n-overrides.json", "utf8"));
const protectedValues = new Map();

function protect(text) {
  const placeholders = [];
  const value = text.replace(/\{(\d+)\}/g, (_match, index) => {
    const token = `__AURALIS_PH_${index}__`;
    placeholders.push([token, index]);
    return token;
  });
  protectedValues.set(text, placeholders);
  return value;
}

function restore(text, original) {
  const placeholders = protectedValues.get(original) ?? [];
  return placeholders.reduce(
    (value, [token, index]) => value.replaceAll(token, `{${index}}`),
    text,
  );
}

async function translate(text) {
  if (/^[\s·—\-./\\0-9]+$/.test(text) || !/[\u3400-\u9fff]/.test(text)) return text;
  if (existing[text]) return existing[text];
  const query = protect(text);
  const url =
    "https://translate.googleapis.com/translate_a/single?client=gtx&sl=zh-CN&tl=en&dt=t&q=" +
    encodeURIComponent(query);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 Auralis-i18n" },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      const translated = payload[0].map((part) => part[0]).join("");
      return restore(translated, text);
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 900 * (attempt + 1)));
    }
  }
  return text;
}

const result = { ...existing };
const queue = source.filter((text) => !(text in result));
let cursor = 0;
let completed = 0;
const workers = Array.from({ length: 5 }, async () => {
  while (cursor < queue.length) {
    const index = cursor;
    cursor += 1;
    const text = queue[index];
    const translated = await translate(text);
    result[text] = translated;
    completed += 1;
    if (completed % 25 === 0) console.log(`${completed}/${queue.length}`);
  }
});
await Promise.all(workers);
Object.assign(result, overrides);
for (const [key, value] of Object.entries(result)) {
  result[key] = value
    .replaceAll("Lingjing Auralis", "Auralis")
    .replaceAll("Listening to Auralis", "Auralis")
    .replaceAll("Lingjing", "Auralis");
}
writeFileSync("src/locales/en.json", `${JSON.stringify(result, null, 2)}\n`, "utf8");
console.log(`translated ${queue.length} strings; dictionary size ${Object.keys(result).length}`);
