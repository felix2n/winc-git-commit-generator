#!/usr/bin/env bun
/** 定位本机 winc CLI 并透传参数；作为入口运行时才执行命令。 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";

const FIXED_CANDIDATES = [
  "/Applications/winc.app/Contents/MacOS/winc",
  "/usr/local/bin/winc",
  "/opt/homebrew/bin/winc",
];

function findOnPath(command: string): string | null {
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    if (!dir) {
      continue;
    }
    const candidate = join(dir, command);
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function resolveWinc(): string {
  for (const candidate of FIXED_CANDIDATES) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  const onPath = findOnPath("winc");
  if (onPath) {
    return onPath;
  }
  console.error("winc CLI not found. Install Winc 0.4.0+ or add it to PATH.");
  process.exit(1);
}

if (import.meta.main) {
  const winc = resolveWinc();
  const result = spawnSync(winc, process.argv.slice(2), { stdio: "inherit" });
  process.exit(result.status ?? 1);
}
