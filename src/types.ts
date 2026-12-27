/** 共享类型定义。 */

export type CommitStyle =
  | "conventional"
  | "angular"
  | "atom"
  | "eslint"
  | "jquery"
  | "ember"
  | "linux"
  | "symfony"
  | "rails"
  | "graphql"
  | "docker"
  | "karma"
  | "semantic"
  | "plain"
  | "bitbucket";

export const COMMIT_STYLES: readonly CommitStyle[] = [
  "conventional",
  "angular",
  "atom",
  "eslint",
  "jquery",
  "ember",
  "linux",
  "symfony",
  "rails",
  "graphql",
  "docker",
  "karma",
  "semantic",
  "plain",
  "bitbucket",
];

export type MessageLanguage = "en" | "es" | "fr" | "de" | "it" | "pt" | "ja" | "zh";

export type LanguageSetting = "auto" | MessageLanguage;

export const MESSAGE_LANGUAGES: readonly LanguageSetting[] = [
  "auto",
  "en",
  "es",
  "fr",
  "de",
  "it",
  "pt",
  "ja",
  "zh",
];

export const LANGUAGE_NAMES: Record<MessageLanguage, string> = {
  en: "English",
  es: "Spanish",
  fr: "French",
  de: "German",
  it: "Italian",
  pt: "Portuguese",
  ja: "Japanese",
  zh: "Simplified Chinese",
};

export interface GitDiffStats {
  filesChanged: number;
  insertions: number;
  deletions: number;
}

/** Git 仓库位置：本机绝对路径，或 SSH 主机上的路径。 */
export interface RepoLocation {
  path: string | null;
  remote: { host: string; path: string } | null;
}

export interface ApiSettings {
  baseUrl: string;
  model: string;
  apiKey: string;
  maxInputTokens: number;
}

export interface GenerationContext {
  diff: string;
  stats: GitDiffStats;
  style: CommitStyle;
  useGitmojis: boolean;
  includeBody: boolean;
  language: MessageLanguage;
  recentCommits: string[];
}

export interface ParsedCommitMessage {
  subject: string;
  body?: string;
}

export interface DiffResult {
  content: string;
  stats: GitDiffStats;
  /** 输出被 Winc 截断（仅逐文件回退路径可恢复全部内容）。 */
  truncated: boolean;
}

export interface StatusCounts {
  staged: number;
  unstaged: number;
  untracked: number;
}
