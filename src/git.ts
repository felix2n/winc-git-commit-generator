/**
 * Git 操作：一律经 `winc/run` 执行，不直接 spawn，权限边界留在 Winc。
 * 生成只针对已暂存更改（`git commit` 提交的就是这部分）。
 */
import { isExcluded, filterDiffSections } from "./glob.ts";
import { logger, preview } from "./logger.ts";
import type { Host, RunResult } from "./host.ts";
import type { DiffResult, GitDiffStats, RepoLocation, StatusCounts } from "./types.ts";

const GIT_TIMEOUT_SECONDS = 30;
const COMMIT_TIMEOUT_SECONDS = 120;

/** 单次 winc/run 输出上限 4 MiB，逐文件回退时按字符预算收口。 */
const DIFF_CHAR_BUDGET = 600_000;
const FILE_DIFF_CONCURRENCY = 4;

function firstLine(text: string): string {
  const line = text.split("\n").find((entry) => entry.trim().length > 0);
  return (line ?? "").trim();
}

function errorMessage(result: RunResult): string {
  return preview(firstLine(result.stderr) || firstLine(result.stdout) || `git exited with code ${result.code ?? "unknown"}`, 300);
}

export function computeStats(diff: string): GitDiffStats {
  let filesChanged = 0;
  let insertions = 0;
  let deletions = 0;

  for (const line of diff.split("\n")) {
    if (line.startsWith("diff --git ")) {
      filesChanged += 1;
    } else if (line.startsWith("+") && !line.startsWith("+++")) {
      insertions += 1;
    } else if (line.startsWith("-") && !line.startsWith("---")) {
      deletions += 1;
    }
  }

  return { filesChanged, insertions, deletions };
}

export class GitNotAvailableError extends Error {}

export class GitService {
  constructor(private readonly host: Host) {}

  private runGit(location: RepoLocation, args: string[], options: { stdin?: string; timeoutSeconds?: number } = {}): Promise<RunResult> {
    return this.host.run(["git", ...args], {
      cwd: location,
      stdin: options.stdin,
      timeoutSeconds: options.timeoutSeconds ?? GIT_TIMEOUT_SECONDS,
    });
  }

  /** 用 `rev-parse --show-toplevel` 校正仓库根；不是仓库返回 null。 */
  async resolveLocation(location: RepoLocation): Promise<RepoLocation | null> {
    let result: RunResult;
    try {
      result = await this.runGit(location, ["rev-parse", "--show-toplevel"]);
    } catch (error) {
      throw new GitNotAvailableError(error instanceof Error ? error.message : String(error));
    }

    if (result.code !== 0) {
      return null;
    }

    const top = firstLine(result.stdout);
    if (!top) {
      return null;
    }

    if (location.remote) {
      return { path: null, remote: { host: location.remote.host, path: top } };
    }
    return { path: top, remote: null };
  }

  async getStagedDiff(location: RepoLocation, excludePatterns: string[]): Promise<DiffResult | null> {
    const result = await this.runGit(location, ["diff", "--no-ext-diff", "--no-textconv", "--staged"]);

    if (result.timedOut) {
      throw new Error("git diff timed out");
    }
    if (result.code !== 0) {
      throw new Error(errorMessage(result));
    }

    // 单次输出被截断时改走逐文件路径，避免把半截 diff 交给模型
    if (result.stdoutTruncated) {
      logger.warn("git diff output truncated, falling back to per-file diff");
      return this.getStagedDiffPerFile(location, excludePatterns);
    }

    const content = filterDiffSections(result.stdout, excludePatterns);
    if (content.trim().length === 0) {
      return null;
    }
    return { content, stats: computeStats(content), truncated: false };
  }

  private async getStagedDiffPerFile(location: RepoLocation, excludePatterns: string[]): Promise<DiffResult | null> {
    const names = await this.runGit(location, ["diff", "--staged", "--name-only", "-z"]);
    if (names.timedOut) {
      throw new Error("git diff timed out");
    }
    if (names.code !== 0) {
      throw new Error(errorMessage(names));
    }

    const paths = names.stdout.split("\u0000").filter((file) => file.length > 0 && !isExcluded(file, excludePatterns));
    const sections: string[] = [];
    let total = 0;
    let truncated = false;

    for (let start = 0; start < paths.length; start += FILE_DIFF_CONCURRENCY) {
      const batch = paths.slice(start, start + FILE_DIFF_CONCURRENCY);
      const results = await Promise.all(
        batch.map((file) => this.runGit(location, ["diff", "--no-ext-diff", "--no-textconv", "--staged", "--", file])),
      );

      for (const result of results) {
        if (result.timedOut || result.code !== 0) {
          truncated = true;
          continue;
        }
        if (result.stdoutTruncated) {
          truncated = true;
        }
        if (total >= DIFF_CHAR_BUDGET) {
          truncated = true;
          continue;
        }
        const text = result.stdout.replace(/\n+$/, "");
        if (text.length > 0) {
          sections.push(text);
          total += text.length;
        }
      }
    }

    const content = sections.join("\n");
    if (content.trim().length === 0) {
      return null;
    }
    return { content, stats: computeStats(content), truncated };
  }

  async getStatusCounts(location: RepoLocation): Promise<StatusCounts> {
    const counts: StatusCounts = { staged: 0, unstaged: 0, untracked: 0 };
    const result = await this.runGit(location, ["status", "--porcelain"]);
    if (result.code !== 0) {
      return counts;
    }

    for (const line of result.stdout.split("\n")) {
      if (line.length < 4) {
        continue;
      }
      const index = line[0] ?? " ";
      const worktree = line[1] ?? " ";
      if (index === "?" && worktree === "?") {
        counts.untracked += 1;
        continue;
      }
      if (index !== " " && index !== "!") {
        counts.staged += 1;
      }
      if (worktree !== " " && worktree !== "!") {
        counts.unstaged += 1;
      }
    }

    return counts;
  }

  async getRecentCommits(location: RepoLocation, count: number): Promise<string[]> {
    if (count <= 0) {
      return [];
    }

    const result = await this.runGit(location, ["log", `--max-count=${count}`, "--pretty=format:%s"]);
    if (result.code !== 0) {
      return [];
    }

    return result.stdout
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .slice(0, count);
  }

  async commitStaged(location: RepoLocation, message: string): Promise<{ ok: boolean; summary?: string; error?: string }> {
    const result = await this.runGit(location, ["commit", "-F", "-"], {
      stdin: message,
      timeoutSeconds: COMMIT_TIMEOUT_SECONDS,
    });

    if (result.timedOut) {
      return { ok: false, error: "git commit timed out" };
    }
    if (result.code !== 0) {
      return { ok: false, error: errorMessage(result) };
    }
    return { ok: true, summary: firstLine(result.stdout) };
  }
}
