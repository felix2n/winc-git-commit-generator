/**
 * Winc 宿主能力封装：进程执行、机密读取、页面渲染与通知。
 */
import type { RpcConnection } from "./protocol.ts";
import type { RepoLocation } from "./types.ts";

/** 页面节点：字段随 type 而定，构造处集中管理。 */
export type UiNode = Record<string, unknown> & { type: string };

export interface RunResult {
  code: number | null;
  stdout: string;
  stderr: string;
  stdoutTruncated: boolean;
  stderrTruncated: boolean;
  timedOut: boolean;
}

export interface RunOptions {
  cwd?: RepoLocation;
  stdin?: string;
  /** 秒，上限 600，默认由 Winc 决定（60）。 */
  timeoutSeconds?: number;
}

export interface Host {
  run(argv: string[], options?: RunOptions): Promise<RunResult>;
  getSecret(key: string): Promise<string | null>;
  notify(message: string, level?: "error"): void;
  render(page: string, nodes: UiNode[]): void;
  update(page: string, id: string, node: UiNode | null): void;
  setTitle(page: string, title: string): void;
}

function toCwd(location: RepoLocation): { path: string } | { remote: { host: string; path: string } } {
  if (location.remote) {
    return { remote: location.remote };
  }
  if (location.path) {
    return { path: location.path };
  }
  throw new Error("repository location has neither path nor remote");
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export class WincHost implements Host {
  constructor(private readonly rpc: RpcConnection) {}

  async run(argv: string[], options: RunOptions = {}): Promise<RunResult> {
    const params: Record<string, unknown> = { argv };
    if (options.cwd) {
      params.cwd = toCwd(options.cwd);
    }
    if (options.stdin !== undefined) {
      params.stdin = options.stdin;
    }
    if (options.timeoutSeconds !== undefined) {
      params.timeout = options.timeoutSeconds;
    }

    const result = await this.rpc.request<Record<string, unknown>>("winc/run", params, 620_000);
    return {
      code: typeof result.code === "number" ? result.code : null,
      stdout: textOf(result.stdout),
      stderr: textOf(result.stderr),
      stdoutTruncated: result.stdoutTruncated === true,
      stderrTruncated: result.stderrTruncated === true,
      timedOut: result.timedOut === true,
    };
  }

  async getSecret(key: string): Promise<string | null> {
    const result = await this.rpc.request<{ value?: string | null }>("winc/getSecret", { key });
    return typeof result.value === "string" && result.value.length > 0 ? result.value : null;
  }

  notify(message: string, level?: "error"): void {
    const params: Record<string, unknown> = { message: message.slice(0, 500) };
    if (level) params.level = level;
    this.rpc.notify("winc/notify", params);
  }

  render(page: string, nodes: UiNode[]): void {
    this.rpc.notify("winc/render", { page, nodes });
  }

  update(page: string, id: string, node: UiNode | null): void {
    this.rpc.notify("winc/update", { page, id, node });
  }

  setTitle(page: string, title: string): void {
    this.rpc.notify("winc/setTitle", { page, title });
  }
}
