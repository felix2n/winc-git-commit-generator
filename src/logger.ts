/**
 * 日志：协议通道占用 stdout，诊断只写 stderr。
 * 禁止记录 API 密钥等机密。
 */

type Level = "debug" | "info" | "warn" | "error";

const ORDER: Record<Level, number> = { debug: 0, info: 1, warn: 2, error: 3 };

let minLevel = 1;

export function setLogLevel(level: Level): void {
  minLevel = ORDER[level];
}

function emit(level: Level, message: string): void {
  if (ORDER[level] < minLevel) return;
  const line = `[winc-git-commit-generator] ${level.toUpperCase()} ${message}\n`;
  try {
    process.stderr.write(line);
  } catch {
    // stderr 不可用时静默，日志不是主流程
  }
}

export const logger = {
  debug: (message: string) => emit("debug", message),
  info: (message: string) => emit("info", message),
  warn: (message: string) => emit("warn", message),
  error: (message: string) => emit("error", message),
};

/** 截断过长的外部输出，避免日志淹没。 */
export function preview(text: string, max = 500): string {
  return text.length <= max ? text : `${text.slice(0, max)}…`;
}
