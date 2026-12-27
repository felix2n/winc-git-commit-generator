#!/usr/bin/env bun
/** 打印开发插件加载指引，并确认入口 wrapper 存在。 */
import { existsSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const wrapper = join(root, ".winc-bin", "winc-git-commit-generator");

if (!existsSync(wrapper)) {
  console.error(`入口 wrapper 不存在：${wrapper}`);
  console.error("开发模式需要它；发布构建会由 scripts/build.ts 生成编译产物。");
  process.exit(1);
}

console.log(`插件目录：${root}`);
console.log("");
console.log("在 Winc 中加载开发插件：");
console.log("  1. 设置 → 插件 → 开发插件，登记上面的目录");
console.log("  2. 开启 dawn1095.winc-git-commit-generator");
console.log("  3. 批准权限：git、${plugin:dir}/.winc-bin/winc-git-commit-generator");
console.log("  4. 打开一个 Git 仓库，在 Git 视图的仓库菜单运行「生成提交信息」");
console.log("");
console.log("日志：插件进程的诊断输出在 Winc 的插件输出/日志中查看。");
