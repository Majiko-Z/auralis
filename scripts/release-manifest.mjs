import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const installerDir = path.join(root, "artifacts", "installers");
const version = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).version;
const pattern = new RegExp(`^Auralis_${version.replaceAll(".", "\\.")}_x64.*\\.(msi|exe)$`);

const artifacts = readdirSync(installerDir)
  .filter((name) => pattern.test(name))
  .sort()
  .map((name) => {
    const data = readFileSync(path.join(installerDir, name));
    return {
      name,
      bytes: data.length,
      sha256: createHash("sha256").update(data).digest("hex").toUpperCase(),
    };
  });

if (artifacts.length === 0) {
  throw new Error(`No installers for ${version} in ${installerDir}`);
}

const manifest = {
  product: "Auralis",
  version,
  generatedAt: new Date().toISOString(),
  installScope: "per-user",
  installDir: "%LOCALAPPDATA%\\Programs\\Auralis",
  dataDir: "%LOCALAPPDATA%\\Auralis",
  uninstallResidue: "uninstall-meta.json",
  artifacts,
};

writeFileSync(
  path.join(installerDir, "SHA256SUMS.txt"),
  `${artifacts.map((artifact) => `${artifact.sha256}  ${artifact.name}`).join("\n")}\n`,
  "utf8",
);
writeFileSync(
  path.join(installerDir, "release-manifest.json"),
  `${JSON.stringify(manifest, null, 2)}\n`,
  "utf8",
);
console.log(JSON.stringify(manifest, null, 2));
