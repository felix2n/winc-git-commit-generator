/**
 * 结果页：节点树构造与页面状态。
 * 整页 `winc/render` 替换；用户正在输入的输入框文字由 Winc 保留。
 */
import { COMMIT_STYLES } from "./types.ts";
import type { CommitStyle, GitDiffStats } from "./types.ts";
import type { UiNode } from "./host.ts";
import type { Messages } from "./i18n.ts";

export type Phase = "idle" | "generating" | "ready" | "committing" | "committed" | "error";

export interface PageState {
  phase: Phase;
  style: CommitStyle;
  subject: string;
  body: string;
  stats: GitDiffStats | null;
  repoLabel: string;
  message: string;
  messageTone?: "info" | "success" | "warning" | "error";
}

export const NODE_IDS = {
  style: "style",
  subject: "subject",
  body: "body",
  commit: "commit",
  regenerate: "regenerate",
} as const;

export function interpolate(template: string, ...values: (string | number)[]): string {
  return template.replace(/\{(\d+)\}/g, (match, index: string) => {
    const value = values[Number(index)];
    return value === undefined ? match : String(value);
  });
}

export function initialPageState(style: CommitStyle, messages: Messages): PageState {
  return {
    phase: "idle",
    style,
    subject: "",
    body: "",
    stats: null,
    repoLabel: "",
    message: messages.idleHint,
    messageTone: undefined,
  };
}

export function styleOptions(messages: Messages): string[] {
  return COMMIT_STYLES.map((style) => messages.styleNames[style]);
}

function inputNode(id: string, label: string, value: string, disabled: boolean, extra: Record<string, unknown> = {}): UiNode {
  const node: UiNode = { type: "input", id, label, value: value.slice(0, 10_000), disabled, ...extra };
  return node;
}

export function buildPageNodes(state: PageState, messages: Messages): UiNode[] {
  const nodes: UiNode[] = [{ type: "heading", text: messages.heading }];

  if (state.repoLabel) {
    nodes.push({ type: "text", text: state.repoLabel, muted: true, mono: true });
  }

  const busy = state.phase === "generating" || state.phase === "committing";
  const showEditor = state.phase !== "idle" && state.phase !== "generating";

  if (showEditor) {
    if (state.stats) {
      nodes.push({
        type: "text",
        text: interpolate(messages.statsLine, state.stats.filesChanged, state.stats.insertions, state.stats.deletions),
        muted: true,
        mono: true,
      });
    }

    nodes.push({
      type: "select",
      id: NODE_IDS.style,
      label: messages.styleLabel,
      options: styleOptions(messages),
      value: Math.max(0, COMMIT_STYLES.indexOf(state.style)),
    });

    nodes.push(inputNode(NODE_IDS.subject, messages.subjectLabel, state.subject, busy));
    nodes.push(inputNode(NODE_IDS.body, messages.bodyLabel, state.body, busy, { multiline: true }));
  }

  nodes.push({
    type: "box",
    direction: "row",
    gap: 8,
    children: [
      {
        type: "button",
        id: NODE_IDS.commit,
        text: messages.commitButton,
        primary: true,
        disabled: state.phase !== "ready",
      },
      {
        type: "button",
        id: NODE_IDS.regenerate,
        text: messages.regenerateButton,
        disabled: busy || state.phase === "idle",
      },
    ],
  });

  const status: UiNode = { type: "text", text: state.message };
  if (state.phase === "error") {
    status.tone = state.messageTone ?? "error";
  } else if (state.phase === "committing") {
    status.tone = state.messageTone ?? "warning";
  } else if (state.messageTone) {
    status.tone = state.messageTone;
  } else {
    status.muted = true;
  }
  nodes.push(status);

  return nodes;
}
