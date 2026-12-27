import { describe, expect, test } from "bun:test";
import { extractContent, isApiConfigured } from "../src/api.ts";
import { normalizeLocale, resolveMessageLanguage, systemPromptFor } from "../src/i18n.ts";
import {
  DIFF_REDUCTION_NOTICE,
  PromptTooLargeError,
  buildPromptText,
  cleanSubject,
  compressContext,
  composePrompt,
  estimateTokens,
  fitCompleteLines,
  parseCommitMessage,
  reduceDiffBySections,
  splitDiffSections,
} from "../src/prompt.ts";
import { DEFAULT_SETTINGS, parseSettings } from "../src/settings.ts";
import { computeStats } from "../src/git.ts";
import type { GenerationContext } from "../src/types.ts";

const baseContext: GenerationContext = {
  diff: "diff --git a/a.ts b/a.ts\n@@ -1 +1 @@\n-x\n+y",
  stats: { filesChanged: 1, insertions: 1, deletions: 1 },
  style: "conventional",
  useGitmojis: false,
  includeBody: true,
  language: "en",
  recentCommits: ["feat: previous"],
};

describe("splitDiffSections", () => {
  test("按 diff --git 切分并保留文件头", () => {
    const sections = splitDiffSections("preamble\ndiff --git a/x b/x\n@@\n+y\ndiff --git a/z b/z\n@@\n+z");
    expect(sections).toHaveLength(2);
    expect(sections[0].header).toBe("diff --git a/x b/x");
    expect(sections[1].body.join("\n")).toContain("+z");
  });
});

describe("fitCompleteLines", () => {
  test("不超过目标长度时原样返回", () => {
    expect(fitCompleteLines("a\nb\n", 100)).toBe("a\nb\n");
  });

  test("超过时回退到完整行边界", () => {
    const text = "aaaa\nbbbb\ncccc";
    expect(fitCompleteLines(text, 9)).toBe("aaaa\nbbbb");
    expect(fitCompleteLines(text, 8)).toBe("aaaa");
  });
});

describe("reduceDiffBySections", () => {
  test("目标充足时保持原内容", () => {
    const diff = "diff --git a/a b/a\n+x";
    expect(reduceDiffBySections(diff, 1000)).toBe(diff);
  });

  test("目标不足时整段丢弃最大文件段并附通知", () => {
    const big = "diff --git a/big b/big\n" + "x".repeat(500);
    const small = "diff --git a/small b/small\n+y";
    const diff = `${big}\n${small}`;
    const reduced = reduceDiffBySections(diff, 120);
    expect(reduced).toContain(DIFF_REDUCTION_NOTICE);
    expect(reduced).toContain("small");
    expect(reduced).not.toContain("big");
  });
});

describe("cleanSubject / parseCommitMessage", () => {
  test("剥离引号、前缀与列表符号", () => {
    expect(cleanSubject('"feat(api): add endpoint"')).toBe("feat(api): add endpoint");
    expect(cleanSubject("Subject: fix crash")).toBe("fix crash");
    expect(cleanSubject("- docs: update readme")).toBe("docs: update readme");
  });

  test("解析主题与正文，正文可为空", () => {
    expect(parseCommitMessage("feat: add x\n\nbody line")).toEqual({ subject: "feat: add x", body: "body line" });
    expect(parseCommitMessage("fix: only subject")).toEqual({ subject: "fix: only subject", body: undefined });
    expect(parseCommitMessage("   \n")).toBeNull();
  });

  test("剥掉代码块围栏", () => {
    expect(parseCommitMessage("```\nfeat: wrapped\n\nbody\n```")).toEqual({ subject: "feat: wrapped", body: "body" });
  });
});

describe("composePrompt", () => {
  test("含 untrusted 边界句与 diff 块", () => {
    const prompt = composePrompt(baseContext);
    expect(prompt).toContain("untrusted repository data");
    expect(prompt).toContain("Git diff:");
    expect(prompt).toContain("feat: previous");
    expect(prompt).toContain("Briefly describe the changes");
  });

  test("includeBody 为 false 时只要主题行", () => {
    const prompt = composePrompt({ ...baseContext, includeBody: false });
    expect(prompt).toContain("Generate ONLY the subject line");
    expect(prompt).not.toContain("Briefly describe the changes");
  });
});

describe("compressContext", () => {
  test("预算充足时原样返回", () => {
    const result = compressContext(baseContext, 100_000);
    expect(result.diff).toBe(baseContext.diff);
  });

  test("预算不足时收缩 diff 并带通知", () => {
    const largeDiff = `diff --git a/big b/big\n${"x".repeat(20_000)}`;
    const context = { ...baseContext, diff: largeDiff };
    const result = compressContext(context, 8_000);
    expect(result.diff.length).toBeLessThan(largeDiff.length);
    expect(result.diff).toContain(DIFF_REDUCTION_NOTICE);
  });

  test("预算极小抛 PromptTooLargeError", () => {
    expect(() => compressContext(baseContext, 1000)).toThrow(PromptTooLargeError);
  });
});

describe("estimateTokens", () => {
  test("按字符数估算并向上取整", () => {
    expect(estimateTokens("a".repeat(4))).toBe(2);
    expect(estimateTokens("")).toBe(0);
  });
});

describe("buildPromptText", () => {
  test("样式指令与 gitmoji 说明", () => {
    const plain = buildPromptText({ ...baseContext, useGitmojis: false });
    expect(plain).toContain("conventional commit");
    const emoji = buildPromptText({ ...baseContext, useGitmojis: true });
    expect(emoji).toContain("gitmoji");
  });
});

describe("api helpers", () => {
  test("extractContent 只取首个 choice 的字符串内容", () => {
    expect(extractContent({ choices: [{ message: { content: "  feat: x  " } }] })).toBe("feat: x");
    expect(extractContent({ choices: [{ message: { content: 42 } }] })).toBe("");
    expect(extractContent({})).toBe("");
  });

  test("isApiConfigured 要求 baseUrl 与 model", () => {
    expect(isApiConfigured({ baseUrl: "http://x", model: "m", apiKey: "", maxInputTokens: 1000 })).toBe(true);
    expect(isApiConfigured({ baseUrl: "", model: "m", apiKey: "", maxInputTokens: 1000 })).toBe(false);
  });
});

describe("settings", () => {
  test("parseSettings 读取对象形态并应用默认", () => {
    const parsed = parseSettings({ settings: { style: "semantic", apiModel: "gpt-4o" } });
    expect(parsed.style).toBe("semantic");
    expect(parsed.apiModel).toBe("gpt-4o");
    expect(parsed.apiBaseUrl).toBe(DEFAULT_SETTINGS.apiBaseUrl);
    expect(parsed.useGitmojis).toBe(true);
  });

  test("非法值回退默认", () => {
    const parsed = parseSettings({ settings: { style: "not-a-style", apiMaxInputTokens: "abc", bodyThreshold: 9999 } });
    expect(parsed.style).toBe(DEFAULT_SETTINGS.style);
    expect(parsed.apiMaxInputTokens).toBe(DEFAULT_SETTINGS.apiMaxInputTokens);
    expect(parsed.bodyThreshold).toBe(1000);
  });

  test("数组形态 [{key,value}] 同样可读", () => {
    const parsed = parseSettings({ settings: [{ key: "useGitmojis", value: false }, { key: "language", value: "zh" }] });
    expect(parsed.useGitmojis).toBe(false);
    expect(parsed.language).toBe("zh");
  });
});

describe("i18n", () => {
  test("normalizeLocale 与 resolveMessageLanguage", () => {
    expect(normalizeLocale("zh-Hant")).toBe("zh-CN");
    expect(normalizeLocale("en-US")).toBe("en-US");
    expect(normalizeLocale("fr-FR")).toBe("en-US");
    expect(resolveMessageLanguage("auto", "zh-CN")).toBe("zh");
    expect(resolveMessageLanguage("auto", "en-US")).toBe("en");
    expect(resolveMessageLanguage("ja", "en-US")).toBe("ja");
  });

  test("systemPromptFor 返回非空模板", () => {
    expect(systemPromptFor("zh").length).toBeGreaterThan(0);
    expect(systemPromptFor("en").length).toBeGreaterThan(0);
  });
});

describe("computeStats", () => {
  test("统计文件、增删行数", () => {
    const stats = computeStats("diff --git a/a b/a\n+++ b/a\n+x\n-y\ndiff --git a/b b/b\n+++ b/b\n+z");
    expect(stats).toEqual({ filesChanged: 2, insertions: 2, deletions: 1 });
  });
});
