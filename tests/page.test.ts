import { describe, expect, test } from "bun:test";
import { UI_MESSAGES } from "../src/i18n.ts";
import type { UiNode } from "../src/host.ts";
import { COMMIT_STYLES } from "../src/types.ts";
import { NODE_IDS, buildPageNodes, initialPageState, interpolate, styleOptions } from "../src/page.ts";

const messages = UI_MESSAGES["zh-CN"];

type TestRecord = Record<string, unknown>;

function asRecord(value: unknown): TestRecord | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as TestRecord) : undefined;
}

function records(nodes: UiNode[]): TestRecord[] {
  return nodes.map(asRecord).filter((entry): entry is TestRecord => entry !== undefined);
}

function buttonById(nodes: UiNode[], id: string): TestRecord | undefined {
  for (const node of nodes) {
    if (node.type !== "box" || !Array.isArray(node.children)) {
      continue;
    }
    const found = node.children.map(asRecord).find((child) => child?.id === id);
    if (found) {
      return found;
    }
  }
  return undefined;
}

function hasStatsText(nodes: UiNode[], fragment: string): boolean {
  return records(nodes).some((node) => node.type === "text" && typeof node.text === "string" && node.text.includes(fragment));
}

describe("interpolate", () => {
  test("替换 {0} 占位，未知占位保留", () => {
    expect(interpolate("{0} 个文件 +{1}", 3, 10)).toBe("3 个文件 +10");
    expect(interpolate("{2}", 1)).toBe("{2}");
  });
});

describe("buildPageNodes", () => {
  test("idle 态：无编辑器、提交禁用、重新生成禁用", () => {
    const state = initialPageState("conventional", messages);
    const nodes = buildPageNodes(state, messages);
    expect(nodes[0]?.type).toBe("heading");
    expect(nodes.filter((node) => node.type === "input")).toHaveLength(0);
    expect(buttonById(nodes, NODE_IDS.commit)?.disabled).toBe(true);
    expect(buttonById(nodes, NODE_IDS.regenerate)?.disabled).toBe(true);
  });

  test("ready 态：样式、标题、正文与统计信息", () => {
    const state = {
      ...initialPageState("semantic", messages),
      phase: "ready" as const,
      subject: "feat: add",
      body: "details",
      stats: { filesChanged: 2, insertions: 5, deletions: 1 },
    };
    const nodes = buildPageNodes(state, messages);
    expect(nodes.filter((node) => node.type === "input")).toHaveLength(2);

    const select = records(nodes).find((node) => node.type === "select");
    expect(select?.id).toBe(NODE_IDS.style);
    expect(select?.value).toBe(COMMIT_STYLES.indexOf("semantic"));
    expect(Array.isArray(select?.options) && select.options.length === COMMIT_STYLES.length).toBe(true);

    expect(buttonById(nodes, NODE_IDS.commit)?.disabled).toBe(false);
    expect(hasStatsText(nodes, "2 个文件")).toBe(true);
  });

  test("generating 态：无编辑器、按钮禁用、状态为生成中文案", () => {
    const state = { ...initialPageState("plain", messages), phase: "generating" as const, repoLabel: "repo", message: messages.generating };
    const nodes = buildPageNodes(state, messages);
    expect(nodes.filter((node) => node.type === "input")).toHaveLength(0);
    expect(hasStatsText(nodes, messages.generating)).toBe(true);
    expect(buttonById(nodes, NODE_IDS.commit)?.disabled).toBe(true);
  });

  test("error 态：保留编辑器且状态为错误色", () => {
    const state = { ...initialPageState("plain", messages), phase: "error" as const, subject: "feat: x", message: "boom" };
    const nodes = buildPageNodes(state, messages);
    expect(nodes.filter((node) => node.type === "input")).toHaveLength(2);
    const status = records(nodes).find((node) => node.type === "text" && node.text === "boom");
    expect(status?.tone).toBe("error");
  });
});

describe("styleOptions", () => {
  test("与 COMMIT_STYLES 一一对应", () => {
    expect(styleOptions(messages)).toEqual(COMMIT_STYLES.map((style) => messages.styleNames[style]));
  });
});
