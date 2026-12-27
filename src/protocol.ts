/**
 * LSP 风格帧的 JSON-RPC 2.0 连接：stdin 收帧、stdout 发帧。
 * stdout 只允许出现协议帧，诊断一律走 stderr。
 */
import { Buffer } from "node:buffer";

export interface JsonRpcError {
  code: number;
  message: string;
  data?: unknown;
}

export interface JsonRpcMessage {
  jsonrpc?: "2.0";
  id?: number | string | null;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: JsonRpcError;
}

export class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
    readonly data?: unknown,
  ) {
    super(message);
    this.name = "RpcError";
  }
}

export function encodeFrame(message: unknown): Buffer {
  const body = Buffer.from(JSON.stringify(message), "utf8");
  const header = Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, "ascii");
  return Buffer.concat([header, body]);
}

const HEADER_SEPARATOR = Buffer.from("\r\n\r\n", "ascii");

export class FrameDecoder {
  private buffer: Buffer = Buffer.alloc(0);

  push(chunk: Buffer): unknown[] {
    this.buffer = this.buffer.length === 0 ? chunk : Buffer.concat([this.buffer, chunk]);
    const messages: unknown[] = [];

    for (;;) {
      const headerEnd = this.buffer.indexOf(HEADER_SEPARATOR);
      if (headerEnd < 0) break;

      const header = this.buffer.subarray(0, headerEnd).toString("ascii");
      const match = /content-length:\s*(\d+)/i.exec(header);
      if (!match) {
        // 无 Content-Length 的帧无法定位边界，丢弃到分隔符之后继续
        this.buffer = this.buffer.subarray(headerEnd + HEADER_SEPARATOR.length);
        continue;
      }

      const length = Number(match[1]);
      const bodyStart = headerEnd + HEADER_SEPARATOR.length;
      if (this.buffer.length < bodyStart + length) break;

      const body = this.buffer.subarray(bodyStart, bodyStart + length).toString("utf8");
      this.buffer = this.buffer.subarray(bodyStart + length);
      try {
        messages.push(JSON.parse(body));
      } catch {
        // 非 JSON 帧按协议要求忽略
      }
    }

    return messages;
  }
}

export type NotificationHandler = (method: string, params: unknown) => void;

interface Pending {
  resolve: (result: unknown) => void;
  reject: (error: RpcError) => void;
  cancel: () => void;
}

const DEFAULT_REQUEST_TIMEOUT_MS = 120_000;

export class RpcConnection {
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private closed = false;

  constructor(
    private readonly write: (data: Buffer) => void,
    private readonly onNotification: NotificationHandler,
    private readonly onIncomingRequest?: (method: string, params: unknown) => Promise<unknown>,
  ) {}

  handleMessage(message: unknown): void {
    if (!message || typeof message !== "object") return;
    const msg = message as JsonRpcMessage;

    if (msg.id !== undefined && msg.method === undefined) {
      const id = typeof msg.id === "number" ? msg.id : Number(msg.id);
      const entry = this.pending.get(id);
      if (!entry) return;
      this.pending.delete(id);
      entry.cancel();
      if (msg.error) {
        entry.reject(new RpcError(msg.error.code, msg.error.message, msg.error.data));
      } else {
        entry.resolve(msg.result);
      }
      return;
    }

    if (typeof msg.method !== "string") return;

    if (msg.id !== undefined && msg.id !== null) {
      const id = msg.id;
      if (!this.onIncomingRequest) {
        this.send({ jsonrpc: "2.0", id, error: { code: -32601, message: `method not found: ${String(msg.method)}` } });
        return;
      }
      this.onIncomingRequest(msg.method, msg.params).then(
        (result) => this.send({ jsonrpc: "2.0", id, result: result ?? null }),
        (error: unknown) =>
          this.send({
            jsonrpc: "2.0",
            id,
            error: { code: -32603, message: error instanceof Error ? error.message : String(error) },
          }),
      );
      return;
    }

    this.onNotification(msg.method, msg.params);
  }

  request<T = unknown>(method: string, params: unknown, timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS): Promise<T> {
    if (this.closed) return Promise.reject(new RpcError(-32000, "connection closed"));
    const id = this.nextId++;
    const { promise, resolve, reject } = Promise.withResolvers<T>();
    const handle = setTimeout(() => {
      this.pending.delete(id);
      reject(new RpcError(-32001, `request ${method} timed out`));
    }, timeoutMs);
    this.pending.set(id, {
      resolve: (value) => resolve(value as T),
      reject,
      cancel: () => clearTimeout(handle),
    });
    this.send({ jsonrpc: "2.0", id, method, params });
    return promise;
  }

  notify(method: string, params?: unknown): void {
    this.send({ jsonrpc: "2.0", method, params: params ?? {} });
  }

  close(): void {
    this.closed = true;
    for (const entry of this.pending.values()) entry.cancel();
    this.pending.clear();
  }

  private send(message: JsonRpcMessage): void {
    this.write(encodeFrame(message));
  }
}
