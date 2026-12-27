/**
 * 插件设置：Winc 推送的原始值归一化，非法值回落到默认。
 * apiKey 是 secret，不在这里，运行时用 winc/getSecret 读取。
 */
import { parseExcludePatterns } from "./glob.ts";
import { COMMIT_STYLES, MESSAGE_LANGUAGES } from "./types.ts";
import type { CommitStyle, LanguageSetting } from "./types.ts";

export interface Settings {
  apiBaseUrl: string;
  apiModel: string;
  apiMaxInputTokens: number;
  style: CommitStyle;
  language: LanguageSetting;
  useGitmojis: boolean;
  includeBody: boolean;
  bodyThreshold: number;
  excludeFiles: string[];
  recentCommitsCount: number;
}

const DEFAULT_EXCLUDE_RAW = "**/package-lock.json\n**/.env*";

export const DEFAULT_SETTINGS: Settings = {
  apiBaseUrl: "",
  apiModel: "deepseek/deepseek-flash",
  apiMaxInputTokens: 128000,
  style: "conventional",
  language: "auto",
  useGitmojis: true,
  includeBody: true,
  bodyThreshold: 5,
  excludeFiles: parseExcludePatterns(DEFAULT_EXCLUDE_RAW),
  recentCommitsCount: 10,
};

function asString(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function asInteger(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(value)));
}

function asOneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/** 接受 `winc/initialize` 的对象形态与 `winc/settingsChanged` 的两种形态。 */
export function settingsMap(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object") {
    return {};
  }

  const holder = raw as Record<string, unknown>;
  const source = "settings" in holder ? holder.settings : raw;

  if (Array.isArray(source)) {
    const map: Record<string, unknown> = {};
    for (const entry of source) {
      if (entry && typeof entry === "object") {
        const item = entry as Record<string, unknown>;
        if (typeof item.key === "string") {
          map[item.key] = item.value;
        }
      }
    }
    return map;
  }

  if (source && typeof source === "object") {
    return source as Record<string, unknown>;
  }
  return {};
}

export function parseSettings(raw: unknown): Settings {
  const map = settingsMap(raw);

  return {
    apiBaseUrl: asString(map.apiBaseUrl, DEFAULT_SETTINGS.apiBaseUrl).trim().replace(/\/+$/, ""),
    apiModel: asString(map.apiModel, DEFAULT_SETTINGS.apiModel).trim(),
    apiMaxInputTokens: asInteger(map.apiMaxInputTokens, DEFAULT_SETTINGS.apiMaxInputTokens, 1000, 10_000_000),
    style: asOneOf(map.style, COMMIT_STYLES, DEFAULT_SETTINGS.style),
    language: asOneOf(map.language, MESSAGE_LANGUAGES, DEFAULT_SETTINGS.language),
    useGitmojis: asBoolean(map.useGitmojis, DEFAULT_SETTINGS.useGitmojis),
    includeBody: asBoolean(map.includeBody, DEFAULT_SETTINGS.includeBody),
    bodyThreshold: asInteger(map.bodyThreshold, DEFAULT_SETTINGS.bodyThreshold, 0, 1000),
    excludeFiles: parseExcludePatterns(asString(map.excludeFiles, DEFAULT_EXCLUDE_RAW)),
    recentCommitsCount: asInteger(map.recentCommitsCount, DEFAULT_SETTINGS.recentCommitsCount, 0, 50),
  };
}
