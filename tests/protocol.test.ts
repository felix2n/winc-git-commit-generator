import { describe, expect, test } from "bun:test";
import { Buffer } from "node:buffer";
import { FrameDecoder, RpcConnection, encodeFrame } from "../src/protocol.ts";

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

describe("encodeFrame", () => {
  test("Content-Length 与分隔符正确", () => {
    const frame = encodeFrame({ jsonrpc: "2.0", id: 1, method: "ping" });
    const text = frame.toString("utf8");
    const headerEnd = text.indexOf("\r\n\r\n");
    expect(headerEnd).toBeGreaterThan(0);
    expect(text.slice(0, headerEnd)).toBe(`Content-Length: ${Buffer.byteLength(text.slice(headerEnd + 4))}`);
    expect(JSON.parse(text.slice(headerEnd + 4))).toEqual({ jsonrpc: "2.0", id: 1, method: "ping" });
  });
});

describe("FrameDecoder", () => {
  test("完整帧一次解析", () => {
    const decoder = new FrameDecoder();
    const frame = encodeFrame({ jsonrpc: "2.0", method: "winc/initialize" });
    const messages = decoder.push(frame);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toEqual({ jsonrpc: "2.0", method: "winc/initialize" });
  });

  test("跨块拆分的帧能拼回", () => {
    const decoder = new FrameDecoder();
    const frame = encodeFrame({ jsonrpc: "2.0", id: 7, result: { value: "中文内容" } });
    const mid = Math.floor(frame.length / 2);
    expect(decoder.push(frame.subarray(0, mid))).toHaveLength(0);
    const messages = decoder.push(frame.subarray(mid));
    expect(messages).toHaveLength(1);
    expect(asRecord(messages[0])?.result).toEqual({ value: "中文内容" });
  });

  test("连续多帧与前导空行", () => {
    const decoder = new FrameDecoder();
    const first = encodeFrame({ jsonrpc: "2.0", method: "a" });
    const second = encodeFrame({ jsonrpc: "2.0", method: "b" });
    const messages = decoder.push(Buffer.concat([Buffer.from("\r\n\r\n"), first, second]));
    expect(messages.map((message) => asRecord(message)?.method)).toEqual(["a", "b"]);
  });
});

describe("RpcConnection", () => {
  function createConnection(onIncomingRequest?: (method: string, params: unknown) => Promise<unknown>) {
    const sent: string[] = [];
    const notifications: { method: string; params: unknown }[] = [];
    const connection = new RpcConnection(
      (frame) => sent.push(frame.toString("utf8")),
      (method, params) => notifications.push({ method, params }),
      onIncomingRequest,
    );
    return { connection, sent, notifications };
  }

  test("request 与响应按 id 匹配", async () => {
    const { connection, sent } = createConnection();
    const pending = connection.request("winc/run", { argv: ["git", "status"] }, 1000);
    expect(sent).toHaveLength(1);
    const requestId = JSON.parse(sent[0].slice(sent[0].indexOf("\r\n\r\n") + 4)).id;

    connection.handleMessage({ jsonrpc: "2.0", id: requestId, result: { code: 0 } });
    await expect(pending).resolves.toEqual({ code: 0 });
  });

  test("未知方法返回 -32601", async () => {
    const { connection, sent } = createConnection();
    connection.handleMessage({ jsonrpc: "2.0", id: 3, method: "no/such", params: {} });

    const reply = JSON.parse(sent[0].slice(sent[0].indexOf("\r\n\r\n") + 4));
    expect(reply.id).toBe(3);
    expect(reply.error.code).toBe(-32601);
  });

  test("通知进入 onNotification 且不产生回复", () => {
    const { connection, sent, notifications } = createConnection();
    connection.handleMessage({ jsonrpc: "2.0", method: "winc/action", params: { action: "generate" } });
    expect(notifications).toHaveLength(1);
    expect(sent).toHaveLength(0);
  });

  test("请求超时拒绝并清理", async () => {
    const { connection } = createConnection();
    await expect(connection.request("winc/run", {}, 20)).rejects.toThrow(/timed out/);
  });

  test("错误响应以 RpcError 拒绝", async () => {
    const { connection, sent } = createConnection();
    const pending = connection.request("winc/getSecret", { key: "apiKey" }, 1000);
    const requestId = JSON.parse(sent[0].slice(sent[0].indexOf("\r\n\r\n") + 4)).id;
    connection.handleMessage({ jsonrpc: "2.0", id: requestId, error: { code: -32010, message: "secret not declared" } });

    await expect(pending).rejects.toMatchObject({ name: "RpcError", code: -32010 });
  });
});
