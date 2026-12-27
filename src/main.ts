#!/usr/bin/env bun
/**
 * Winc code 插件入口：stdin/stdout 上的 LSP 式协议（Content-Length 帧）。
 * stdout 只写协议帧，诊断一律走 stderr（见 src/logger.ts）。
 */
import { Buffer } from "node:buffer";
import { App } from "./app.ts";
import { GitService } from "./git.ts";
import { WincHost } from "./host.ts";
import { logger } from "./logger.ts";
import { FrameDecoder, RpcConnection } from "./protocol.ts";

let app: App | undefined;

const connection = new RpcConnection(
  (frame) => process.stdout.write(frame),
  (method, params) => {
    if (app) {
      void app.handle(method, params);
    }
  },
);

const host = new WincHost(connection);
app = new App(host, new GitService(host));

const decoder = new FrameDecoder();

// Bun 中 process.stdin 的 "end" 事件与异步迭代对立即 EOF 的管道都不可靠，
// 改用 Bun.stdin.stream() 的 reader；Winc 运行时 stdin 是长连接，不会 EOF。
void (async () => {
  const reader = Bun.stdin.stream().getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    for (const message of decoder.push(Buffer.from(value))) {
      connection.handleMessage(message);
    }
  }
  connection.close();
  process.exit(0);
})();

process.on("SIGTERM", () => process.exit(0));
process.on("uncaughtException", (error: Error) => {
  logger.error(`uncaught exception: ${error.stack ?? error.message}`);
});
process.on("unhandledRejection", (reason: unknown) => {
  logger.error(`unhandled rejection: ${reason instanceof Error ? reason.stack ?? reason.message : String(reason)}`);
});

logger.info("plugin started");
