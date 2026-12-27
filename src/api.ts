/**
 * OpenAI 兼容端点客户端：/chat/completions + 有限重试。
 * 零运行时依赖，只用 fetch。
 */
import { logger, preview } from "./logger.ts";
import { MAX_RETRIES, RETRY_DELAY_MS } from "./prompt.ts";
import type { ApiSettings } from "./types.ts";

export const CHAT_TIMEOUT_MS = 60_000;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function isApiConfigured(settings: ApiSettings): boolean {
  return settings.baseUrl.length > 0 && settings.model.length > 0;
}

function recordOf(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** 从响应体提取正文，纯函数便于测试。 */
export function extractContent(response: unknown): string {
  const choices = recordOf(response).choices;
  if (!Array.isArray(choices) || choices.length === 0) {
    return "";
  }
  const content = recordOf(recordOf(choices[0]).message).content;
  return typeof content === "string" ? content.trim() : "";
}

function wait(ms: number): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve, ms);
  return promise;
}

async function requestChat(promptText: string, settings: ApiSettings): Promise<string> {
  const url = `${settings.baseUrl}/chat/completions`;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (settings.apiKey) {
    headers.Authorization = `Bearer ${settings.apiKey}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CHAT_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: settings.model,
        messages: [{ role: "user", content: promptText }],
        temperature: 0.2,
        stream: false,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      const retryable = response.status === 408 || response.status === 429 || response.status >= 500;
      const detail = text.length > 0 ? preview(text, 300) : response.statusText;
      throw new ApiError(`HTTP ${response.status}: ${detail}`, retryable, response.status);
    }

    const json: unknown = await response.json();
    return extractContent(json);
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    const message =
      error instanceof Error && error.name === "AbortError"
        ? "request timed out"
        : error instanceof Error
          ? error.message
          : String(error);
    throw new ApiError(message, true);
  } finally {
    clearTimeout(timer);
  }
}

/** 带重试的生成请求；错误分级只在可重试时退避。 */
export async function requestChatWithRetry(promptText: string, settings: ApiSettings): Promise<string> {
  let lastError = new ApiError("request failed", false);

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      const content = await requestChat(promptText, settings);
      if (content.length === 0) {
        throw new ApiError("the endpoint returned an empty completion", true);
      }
      return content;
    } catch (error) {
      lastError = error instanceof ApiError ? error : new ApiError(String(error), false);
      logger.warn(`API attempt ${attempt}/${MAX_RETRIES} failed: ${lastError.message}`);
      if (!lastError.retryable || attempt === MAX_RETRIES) {
        throw lastError;
      }
      await wait(RETRY_DELAY_MS * attempt);
    }
  }

  throw lastError;
}
