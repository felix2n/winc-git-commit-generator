/**
 * 流程编排：Winc 通知 → 设置/仓库解析 → diff → 提示词 → HTTP → 页面 → 提交。
 */
import { ApiError, isApiConfigured, requestChatWithRetry } from "./api.ts";
import { GitNotAvailableError, GitService } from "./git.ts";
import { UI_MESSAGES, normalizeLocale, resolveMessageLanguage } from "./i18n.ts";
import type { UiLocale, Messages } from "./i18n.ts";
import { DEFAULT_SETTINGS, parseSettings } from "./settings.ts";
import type { Settings } from "./settings.ts";
import { NODE_IDS, buildPageNodes, initialPageState, interpolate } from "./page.ts";
import type { PageState } from "./page.ts";
import { PromptTooLargeError, composePrompt, compressContext, parseCommitMessage } from "./prompt.ts";
import { logger } from "./logger.ts";
import { COMMIT_STYLES } from "./types.ts";
import type { Host } from "./host.ts";
import type { ApiSettings, GenerationContext, RepoLocation } from "./types.ts";

const PAGE_ID = "result";
const SECRET_KEY = "apiKey";
const INPUT_MAX_CHARS = 10_000;

function recordOf(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function toLocationFrom(value: unknown): RepoLocation | null {
  const record = recordOf(value);
  const path = record.path;
  if (typeof path === "string" && path.length > 0) {
    return { path, remote: null };
  }

  const remote = recordOf(record.remote);
  const host = remote.host;
  const remotePath = remote.path;
  if (typeof host === "string" && typeof remotePath === "string") {
    return { path: null, remote: { host, path: remotePath } };
  }
  return null;
}

function repoLabel(location: RepoLocation): string {
  const raw = location.path ?? (location.remote ? `${location.remote.host}:${location.remote.path}` : "");
  const trimmed = raw.replace(/[\\/]+$/, "");
  const segments = trimmed.split(/[\\/]/);
  return segments[segments.length - 1] ?? trimmed;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class App {
  private settings: Settings = DEFAULT_SETTINGS;
  private locale: UiLocale = "en-US";
  private workspace: RepoLocation | null = null;
  private lastRepo: RepoLocation | null = null;
  private state: PageState;
  private busy = false;

  constructor(
    private readonly host: Host,
    private readonly git: GitService,
  ) {
    this.state = initialPageState(DEFAULT_SETTINGS.style, this.messages);
  }

  handle(method: string, params: unknown): void {
    switch (method) {
      case "winc/initialize":
        this.onInitialize(params);
        break;
      case "winc/settingsChanged":
        this.settings = parseSettings(params);
        this.onSettingsChanged();
        break;
      case "winc/workspaceChanged":
      case "winc/connectionChanged":
        this.workspace = toLocationFrom(recordOf(params).workspace);
        break;
      case "winc/pageOpened":
        this.render();
        // 入口统一为 page: 目标后，打开页面即生成；busy 时静默跳过（如重启后重发的 pageOpened）
        if (!this.busy) {
          void this.generate(null);
        }
        break;
      case "winc/action":
        void this.onAction(params);
        break;
      case "winc/click":
        void this.onClick(params);
        break;
      case "winc/input":
        this.onInput(params);
        break;
      case "winc/change":
        void this.onChange(params);
        break;
      default:
        logger.debug(`ignored notification ${method}`);
    }
  }

  private get messages(): Messages {
    return UI_MESSAGES[this.locale];
  }

  private render(): void {
    this.host.render(PAGE_ID, buildPageNodes(this.state, this.messages));
  }

  private showStatus(message: string, tone: NonNullable<PageState["messageTone"]>, phase?: PageState["phase"]): void {
    this.state = { ...this.state, phase: phase ?? this.state.phase, message, messageTone: tone };
    this.render();
  }

  private fail(message: string): void {
    this.state = { ...this.state, phase: "error", message, messageTone: "error" };
    this.render();
    this.host.notify(message, "error");
    logger.error(message);
  }

  private onInitialize(params: unknown): void {
    const source = recordOf(params);
    const locale = source.locale;
    this.locale = normalizeLocale(typeof locale === "string" ? locale : undefined);
    this.settings = parseSettings(source);
    this.workspace = toLocationFrom(source.workspace);
    this.state = initialPageState(this.settings.style, this.messages);
    logger.info(`initialized (locale: ${this.locale}, apiBaseUrl: ${this.settings.apiBaseUrl || "unset"}, model: ${this.settings.apiModel || "unset"})`);
  }

  private onSettingsChanged(): void {
    if (!this.busy && (this.state.phase === "idle" || this.state.phase === "error")) {
      this.state = { ...this.state, style: this.settings.style };
    }
    this.render();
  }

  private onAction(params: unknown): Promise<void> {
    const source = recordOf(params);
    if (source.action !== "generate") {
      logger.debug(`unknown action ${String(source.action)}`);
      return Promise.resolve();
    }

    const context = recordOf(source.context);
    const repository = toLocationFrom(context.repository) ?? toLocationFrom({ path: context.path, remote: context.remote });
    return this.generate(repository);
  }

  private onClick(params: unknown): Promise<void> {
    const source = recordOf(params);
    if (source.page !== PAGE_ID) {
      return Promise.resolve();
    }

    if (source.id === NODE_IDS.commit) {
      return this.commit();
    }
    if (source.id === NODE_IDS.regenerate) {
      return this.generate(null);
    }
    return Promise.resolve();
  }

  private onInput(params: unknown): void {
    const source = recordOf(params);
    if (source.page !== PAGE_ID || typeof source.value !== "string") {
      return;
    }

    const value = source.value.slice(0, INPUT_MAX_CHARS);
    if (source.id === NODE_IDS.subject) {
      this.state = { ...this.state, subject: value };
    } else if (source.id === NODE_IDS.body) {
      this.state = { ...this.state, body: value };
    }
  }

  private onChange(params: unknown): Promise<void> {
    const source = recordOf(params);
    if (source.page !== PAGE_ID || source.id !== NODE_IDS.style || source.property !== "value") {
      return Promise.resolve();
    }

    const value = source.value;
    const index = typeof value === "number" ? value : -1;
    const style = COMMIT_STYLES[index];
    if (!style) {
      return Promise.resolve();
    }

    this.state = { ...this.state, style };
    if (this.busy) {
      this.render();
      return Promise.resolve();
    }

    if (this.lastRepo && this.state.phase !== "idle") {
      return this.generate(null);
    }
    this.render();
    return Promise.resolve();
  }

  private async resolveRepository(preferred: RepoLocation | null): Promise<RepoLocation | null> {
    const candidates = [preferred, this.lastRepo, this.workspace];
    for (const candidate of candidates) {
      if (!candidate) {
        continue;
      }
      const resolved = await this.git.resolveLocation(candidate);
      if (resolved) {
        return resolved;
      }
    }
    return null;
  }

  private async readApiSettings(): Promise<ApiSettings> {
    let apiKey = "";
    try {
      apiKey = (await this.host.getSecret(SECRET_KEY)) ?? "";
    } catch (error) {
      logger.warn(`secret ${SECRET_KEY} unavailable: ${messageOf(error)}`);
    }

    return {
      baseUrl: this.settings.apiBaseUrl,
      model: this.settings.apiModel,
      apiKey,
      maxInputTokens: this.settings.apiMaxInputTokens,
    };
  }

  async generate(contextRepo: RepoLocation | null): Promise<void> {
    const messages = this.messages;
    if (this.busy) {
      this.host.notify(messages.busy);
      return;
    }

    // 锁提前到入口：resolveRepository/readApiSettings 期间到达的再次触发不得并发
    this.busy = true;
    try {
      await this.runGeneration(contextRepo, messages);
    } finally {
      this.busy = false;
    }
  }

  private async runGeneration(contextRepo: RepoLocation | null, messages: Messages): Promise<void> {
    let repo: RepoLocation | null;
    try {
      repo = await this.resolveRepository(contextRepo);
    } catch (error) {
      this.fail(interpolate(messages.errorGit, messageOf(error)));
      return;
    }

    if (!repo) {
      this.fail(messages.errorNotRepository);
      return;
    }
    this.lastRepo = repo;

    const api = await this.readApiSettings();
    if (!isApiConfigured(api)) {
      this.fail(messages.errorNoApi);
      return;
    }

    this.state = {
      ...this.state,
      phase: "generating",
      repoLabel: repoLabel(repo),
      message: messages.generating,
      messageTone: "info",
    };
    this.render();

    try {
      const diff = await this.git.getStagedDiff(repo, this.settings.excludeFiles);
      if (!diff) {
        const counts = await this.git.getStatusCounts(repo);
        this.fail(interpolate(messages.errorNoStaged, counts.unstaged, counts.untracked));
        return;
      }

      const recentCommits = await this.git.getRecentCommits(repo, this.settings.recentCommitsCount);
      const context: GenerationContext = {
        diff: diff.content,
        stats: diff.stats,
        style: this.state.style,
        useGitmojis: this.settings.useGitmojis,
        includeBody: this.settings.includeBody && diff.stats.filesChanged >= this.settings.bodyThreshold,
        language: resolveMessageLanguage(this.settings.language, this.locale),
        recentCommits,
      };

      let compressed: GenerationContext;
      try {
        compressed = compressContext(context, api.maxInputTokens);
      } catch (error) {
        if (error instanceof PromptTooLargeError) {
          this.fail(messages.errorPromptTooLarge);
          return;
        }
        throw error;
      }

      const raw = await requestChatWithRetry(composePrompt(compressed), api);
      const parsed = parseCommitMessage(raw);
      if (!parsed) {
        this.fail(messages.errorInvalidResponse);
        return;
      }

      this.state = {
        ...this.state,
        phase: "ready",
        subject: parsed.subject,
        body: parsed.body ?? "",
        stats: diff.stats,
        message: messages.readyHint,
        messageTone: undefined,
      };
      this.render();
      logger.info(`generated message for ${repoLabel(repo)} (${diff.stats.filesChanged} files${diff.truncated ? ", truncated diff" : ""})`);
    } catch (error) {
      this.fail(this.describeFailure(error));
    }
  }

  private describeFailure(error: unknown): string {
    const messages = this.messages;
    if (error instanceof ApiError) {
      return interpolate(messages.errorApi, error.message);
    }
    if (error instanceof PromptTooLargeError) {
      return messages.errorPromptTooLarge;
    }
    if (error instanceof GitNotAvailableError || error instanceof Error) {
      return interpolate(messages.errorGit, messageOf(error));
    }
    return interpolate(messages.errorGit, String(error));
  }

  async commit(): Promise<void> {
    const messages = this.messages;
    if (this.busy) {
      this.host.notify(messages.busy);
      return;
    }

    const repo = this.lastRepo;
    if (!repo || this.state.phase !== "ready") {
      return;
    }

    const subject = this.state.subject.trim();
    if (subject.length === 0) {
      this.showStatus(messages.errorEmptySubject, "error");
      return;
    }

    const body = this.state.body.trim();
    const message = body.length > 0 ? `${subject}\n\n${body}` : subject;

    this.busy = true;
    this.showStatus(messages.committing, "warning", "committing");

    try {
      const result = await this.git.commitStaged(repo, message);
      if (result.ok) {
        this.state = {
          ...this.state,
          phase: "committed",
          subject: "",
          body: "",
          stats: null,
          message: result.summary ? `${messages.committed} ${result.summary}` : messages.committed,
          messageTone: "success",
        };
        this.render();
        this.host.notify(messages.committed);
        logger.info(`committed ${repoLabel(repo)}`);
      } else {
        const detail = interpolate(messages.errorCommit, result.error ?? "unknown error");
        this.showStatus(detail, "error", "ready");
        this.host.notify(detail, "error");
        logger.error(detail);
      }
    } finally {
      this.busy = false;
    }
  }
}
