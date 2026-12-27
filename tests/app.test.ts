import { describe, expect, test } from "bun:test";
import { App } from "../src/app.ts";
import type { GitService } from "../src/git.ts";
import type { Host, RunResult } from "../src/host.ts";

const RUN_OK: RunResult = { code: 0, stdout: "", stderr: "", stdoutTruncated: false, stderrTruncated: false, timedOut: false };

interface Harness {
  app: App;
  notified: string[];
  nextNotify: () => Promise<string>;
  resolveRepo: () => void;
  resolveCalls: () => number;
}

function makeHarness(blockRepo: boolean): Harness {
  const notified: string[] = [];
  const waiters: Array<(message: string) => void> = [];
  let resolveCalls = 0;
  let releaseRepo: (() => void) | null = null;
  const pending = blockRepo
    ? new Promise<void>((resolve) => {
        releaseRepo = resolve;
      })
    : null;
  const host: Host = {
    run: async () => RUN_OK,
    getSecret: async () => null,
    notify: (message) => {
      notified.push(message);
      for (const waiter of waiters.splice(0)) {
        waiter(message);
      }
    },
    render: () => {},
    update: () => {},
    setTitle: () => {},
  };
  const git = {
    resolveLocation: async () => {
      resolveCalls += 1;
      await pending;
      return { path: "/repo", remote: null };
    },
  } as unknown as GitService;
  return {
    app: new App(host, git),
    notified,
    nextNotify: () => new Promise((resolve) => waiters.push(resolve)),
    resolveRepo: () => releaseRepo?.(),
    resolveCalls: () => resolveCalls,
  };
}

function initialize(app: App): void {
  app.handle("winc/initialize", {
    locale: "zh-CN",
    workspace: { path: "/repo", remote: null },
    settings: {},
  });
}

describe("页面打开自动生成", () => {
  test("pageOpened 自动触发生成（未配置 API 时中文报错）", async () => {
    const { app, nextNotify, resolveCalls } = makeHarness(false);
    initialize(app);
    app.handle("winc/pageOpened", { page: "result" });
    const message = await nextNotify();
    expect(resolveCalls()).toBe(1);
    expect(message).toContain("API");
  });

  test("busy 期间的重复 pageOpened 不会并发生成", async () => {
    const { app, nextNotify, resolveRepo, resolveCalls } = makeHarness(true);
    initialize(app);
    app.handle("winc/pageOpened", { page: "result" });
    expect(resolveCalls()).toBe(1);
    app.handle("winc/pageOpened", { page: "result" });
    resolveRepo();
    const message = await nextNotify();
    expect(resolveCalls()).toBe(1);
    expect(message).toContain("API");
  });
});
