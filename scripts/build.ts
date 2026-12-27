#!/usr/bin/env bun
/** 用 bun build --compile 为五个平台生成单文件可执行产物到 dist/bin/。 */
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const outDir = join(root, "dist", "bin");

const targets: [string, string][] = [
  ["bun-darwin-arm64", "winc-git-commit-generator-darwin-arm64"],
  ["bun-darwin-x64", "winc-git-commit-generator-darwin-x64"],
  ["bun-linux-x64", "winc-git-commit-generator-linux-x64"],
  ["bun-linux-arm64", "winc-git-commit-generator-linux-arm64"],
  ["bun-windows-x64", "winc-git-commit-generator-windows-x64.exe"],
];

mkdirSync(outDir, { recursive: true });

let failed = false;
for (const [target, name] of targets) {
  console.log(`building ${target} ...`);
  const result = spawnSync(
    "bun",
    ["build", "--compile", "--target", target, "./src/main.ts", "--outfile", join(outDir, name)],
    { cwd: root, stdio: "inherit" },
  );
  if (result.status !== 0) {
    failed = true;
    console.error(`build failed for ${target}`);
  }
}

if (failed) {
  process.exit(1);
}
console.log(`done: ${outDir}`);
