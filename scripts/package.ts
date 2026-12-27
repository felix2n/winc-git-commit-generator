#!/usr/bin/env bun
/** 调用 winc plugin pack 生成发布包。 */
import { spawnSync } from "node:child_process";
import { resolveWinc } from "./winc-cli.ts";

const result = spawnSync(resolveWinc(), ["plugin", "pack", "."], { stdio: "inherit" });
process.exit(result.status ?? 1);
