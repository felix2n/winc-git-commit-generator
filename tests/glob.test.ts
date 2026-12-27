import { describe, expect, test } from "bun:test";
import { filterDiffSections, isExcluded, matchesGlob, parseExcludePatterns } from "../src/glob.ts";

const diff = [
  "diff --git a/src/a.ts b/src/a.ts",
  "index 111..222 100644",
  "--- a/src/a.ts",
  "+++ b/src/a.ts",
  "@@ -1 +1 @@",
  "-old",
  "+new",
  "diff --git a/dist/b.js b/dist/b.js",
  "index 333..444 100644",
  "--- a/dist/b.js",
  "+++ b/dist/b.js",
  "@@ -1 +1 @@",
  "-minified",
  "+changed",
  "diff --git a/package-lock.json b/package-lock.json",
  "index 555..666 100644",
  "--- a/package-lock.json",
  "+++ b/package-lock.json",
  "@@ -1 +1 @@",
  "-lock",
  "+lock2",
  "",
].join("\n");

describe("matchesGlob", () => {
  test("支持 ** 与单层 *", () => {
    expect(matchesGlob("src/foo/bar.ts", "**/*.ts")).toBe(true);
    expect(matchesGlob("src/foo/bar.ts", "src/*.ts")).toBe(false);
    expect(matchesGlob("src/foo/bar.ts", "src/**/*.ts")).toBe(true);
    expect(matchesGlob("dist/app.js", "dist/**")).toBe(true);
    expect(matchesGlob("package-lock.json", "*.lock")).toBe(false);
    expect(matchesGlob("package-lock.json", "*lock*")).toBe(true);
  });

  test("大小写敏感", () => {
    expect(matchesGlob("Src/A.ts", "src/**")).toBe(false);
  });
});

describe("isExcluded", () => {
  test("任一模式命中即排除", () => {
    expect(isExcluded("dist/app.js", ["dist/**", "*.lock"])).toBe(true);
    expect(isExcluded("package-lock.json", ["*.lock"])).toBe(false);
    expect(isExcluded("src/app.ts", ["dist/**"])).toBe(false);
  });
});

describe("parseExcludePatterns", () => {
  test("每行一个模式，忽略空行与注释", () => {
    expect(parseExcludePatterns("dist/**\nsrc/gen\nnode_modules")).toEqual(["dist/**", "src/gen", "node_modules"]);
    expect(parseExcludePatterns("  # comment\n\n  ")).toEqual([]);
  });
});

describe("filterDiffSections", () => {
  test("排除匹配的文件段，保留其余段落与结尾换行", () => {
    const filtered = filterDiffSections(diff, ["dist/**", "package-lock.json"]);
    expect(filtered).toContain("diff --git a/src/a.ts");
    expect(filtered).not.toContain("dist/b.js");
    expect(filtered).not.toContain("package-lock.json");
    expect(filtered.trimEnd().endsWith("+new")).toBe(true);
  });

  test("全部排除时返回空串", () => {
    expect(filterDiffSections(diff, ["**"])).toBe("");
  });
});
