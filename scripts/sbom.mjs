import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const version = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).version;

function npmComponents() {
  const lock = JSON.parse(readFileSync(path.join(root, "package-lock.json"), "utf8"));
  return Object.entries(lock.packages ?? {})
    .filter(([name, entry]) => name && entry && !entry.link && entry.version)
    .map(([name, entry]) => {
      const packageName = entry.name ?? name.replace(/^.*node_modules\//, "");
      return {
        type: "library",
        name: packageName,
        version: entry.version,
        purl: `pkg:npm/${encodeURIComponent(packageName)}@${entry.version}`,
        ...(entry.license ? { licenses: [{ license: { id: String(entry.license) } }] } : {}),
      };
    });
}

function cargoComponents() {
  const lock = readFileSync(path.join(root, "src-tauri", "Cargo.lock"), "utf8");
  const components = [];
  const pattern = /\[\[package\]\]\r?\nname = "([^"]+)"\r?\nversion = "([^"]+)"/g;
  for (const match of lock.matchAll(pattern)) {
    const [, name, packageVersion] = match;
    components.push({
      type: "library",
      name,
      version: packageVersion,
      purl: `pkg:cargo/${encodeURIComponent(name)}@${packageVersion}`,
    });
  }
  return components;
}

function dedupe(components) {
  const unique = new Map();
  for (const component of components) {
    unique.set(component.purl, component);
  }
  return [...unique.values()].sort((a, b) => a.purl.localeCompare(b.purl));
}

const components = dedupe([...npmComponents(), ...cargoComponents()]);
const bom = {
  bomFormat: "CycloneDX",
  specVersion: "1.5",
  version: 1,
  metadata: {
    timestamp: new Date().toISOString(),
    component: {
      type: "application",
      name: "Auralis",
      version,
    },
    tools: [{ vendor: "Auralis", name: "scripts/sbom.mjs", version: "1" }],
  },
  components,
};

const outDir = path.join(root, "artifacts", "sbom");
mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, "auralis-sbom.json");
writeFileSync(out, `${JSON.stringify(bom, null, 2)}\n`, "utf8");
console.log(`SBOM: ${out}`);
console.log(`Components: ${components.length} (${components.filter((c) => c.purl.startsWith("pkg:npm/")).length} npm, ${components.filter((c) => c.purl.startsWith("pkg:cargo/")).length} cargo)`);
