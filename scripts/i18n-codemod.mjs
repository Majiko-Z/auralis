#!/usr/bin/env node
/**
 * One-time source pass that turns user-facing Chinese literals into t(...)
 * calls. Runtime translations live in src/locales/en.json; the source stays
 * readable and new UI strings can keep using the same t() helper.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const root = path.resolve("src");
const i18nFile = path.resolve("src/lib/i18n.ts");
const keys = new Set();

function containsCjk(value) {
  return /[\u3400-\u9fff]/.test(value);
}

function normalizeJsxText(value) {
  return value.replace(/\s+/g, " ").trim();
}

function isSkippedString(node) {
  const parent = node.parent;
  if (!parent) return false;
  if (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent)) return true;
  if (
    (ts.isPropertyAssignment(parent) ||
      ts.isPropertySignature(parent) ||
      ts.isEnumMember(parent) ||
      ts.isMethodDeclaration(parent)) &&
    parent.name === node
  ) {
    return true;
  }
  if (ts.isJsxAttribute(parent) && parent.name === node) return true;
  if (ts.isLiteralTypeNode(parent)) return true;
  return false;
}

function collectFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) return collectFiles(full);
    if (!/\.(ts|tsx)$/.test(name)) return [];
    if (name.endsWith(".test.ts") || name.endsWith(".test.tsx")) return [];
    if (path.resolve(full) === i18nFile) return [];
    return [full];
  });
}

function transform(file) {
  const source = readFileSync(file, "utf8");
  const sourceFile = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const replacements = [];
  const add = (start, end, text) => replacements.push({ start, end, text });

  function visit(node) {
    if (ts.isStringLiteral(node) && containsCjk(node.text) && !isSkippedString(node)) {
      keys.add(node.text);
      if (ts.isJsxAttribute(node.parent) && node.parent.initializer === node) {
        add(node.getStart(sourceFile), node.getEnd(), `{t(${JSON.stringify(node.text)})}`);
      } else {
        add(node.getStart(sourceFile), node.getEnd(), `t(${JSON.stringify(node.text)})`);
      }
    } else if (
      ts.isNoSubstitutionTemplateLiteral(node) &&
      containsCjk(node.text) &&
      !isSkippedString(node)
    ) {
      keys.add(node.text);
      add(node.getStart(sourceFile), node.getEnd(), `t(${JSON.stringify(node.text)})`);
    } else if (ts.isTemplateExpression(node) && containsCjk(node.getText(sourceFile))) {
      const parts = [node.head.text];
      const expressions = [];
      for (const span of node.templateSpans) {
        parts.push(`{${expressions.length}}`);
        expressions.push(span.expression.getText(sourceFile));
        parts.push(span.literal.text);
      }
      const key = parts.join("");
      if (containsCjk(key)) keys.add(key);
      add(
        node.getStart(sourceFile),
        node.getEnd(),
        `t(${JSON.stringify(key)}, [${expressions.join(", ")}])`,
      );
      return;
    } else if (ts.isJsxText(node)) {
      const raw = node.getText(sourceFile);
      const normalized = normalizeJsxText(raw);
      if (containsCjk(normalized)) {
        const trimmedStart = raw.search(/\S/);
        const trimmedEnd = raw.search(/\S\s*$/);
        const startOffset = node.getStart(sourceFile) + trimmedStart;
        const endOffset = node.getStart(sourceFile) + trimmedEnd + 1;
        keys.add(normalized);
        add(startOffset, endOffset, `{t(${JSON.stringify(normalized)})}`);
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  if (replacements.length === 0) return false;
  replacements.sort((a, b) => b.start - a.start);
  let output = source;
  for (const replacement of replacements) {
    output = output.slice(0, replacement.start) + replacement.text + output.slice(replacement.end);
  }
  if (!output.includes("lib/i18n") && !output.includes('from "./i18n"')) {
    const importPath = path
      .relative(path.dirname(file), path.join(root, "lib", "i18n"))
      .replaceAll("\\", "/");
    output = `import { t } from "${importPath.startsWith(".") ? importPath : `./${importPath}`}";\n${output}`;
  }
  writeFileSync(file, output, "utf8");
  return true;
}

let changed = 0;
for (const file of collectFiles(root)) {
  if (transform(file)) changed += 1;
}
writeFileSync(
  "artifacts/ui-strings-zh.json",
  `${JSON.stringify([...keys].sort(), null, 2)}\n`,
  "utf8",
);
console.log(`transformed ${changed} files, collected ${keys.size} strings`);
