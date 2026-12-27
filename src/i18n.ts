/**
 * UI 文案与提示词文案。
 * Winc 界面语言取 `winc/initialize.locale`：`zh-CN`、`zh-Hant`、`en-US`。
 * zh-Hant 复用简体文案（提交信息语言由 language 设置单独控制）。
 */
import { LANGUAGE_NAMES } from "./types.ts";
import type { CommitStyle, MessageLanguage } from "./types.ts";

export type UiLocale = "en-US" | "zh-CN";

export function normalizeLocale(raw: string | undefined): UiLocale {
  return raw && raw.startsWith("zh") ? "zh-CN" : "en-US";
}

/** language=auto 时提交语言跟随界面语言。 */
export function resolveMessageLanguage(setting: "auto" | MessageLanguage, locale: UiLocale): MessageLanguage {
  if (setting !== "auto") {
    return setting;
  }
  return locale === "zh-CN" ? "zh" : "en";
}

export interface Messages {
  heading: string;
  styleLabel: string;
  subjectLabel: string;
  bodyLabel: string;
  commitButton: string;
  regenerateButton: string;
  idleHint: string;
  generating: string;
  readyHint: string;
  committing: string;
  committed: string;
  statsLine: string;
  busy: string;
  errorNoApi: string;
  errorNoStaged: string;
  errorNotRepository: string;
  errorApi: string;
  errorInvalidResponse: string;
  errorPromptTooLarge: string;
  errorGit: string;
  errorCommit: string;
  errorEmptySubject: string;
  styleNames: Record<CommitStyle, string>;
}

const EN_STYLE_NAMES: Record<CommitStyle, string> = {
  conventional: "Conventional Commits",
  angular: "Angular",
  atom: "Atom",
  eslint: "ESLint",
  jquery: "jQuery",
  ember: "Ember",
  linux: "Linux kernel",
  symfony: "Symfony",
  rails: "Ruby on Rails",
  graphql: "GraphQL",
  docker: "Docker",
  karma: "Karma",
  semantic: "Semantic Versioning",
  plain: "Plain",
  bitbucket: "Bitbucket",
};

const ZH_STYLE_NAMES: Record<CommitStyle, string> = {
  ...EN_STYLE_NAMES,
  linux: "Linux 内核",
  semantic: "语义化版本",
  plain: "纯文本",
};

export const UI_MESSAGES: Record<UiLocale, Messages> = {
  "en-US": {
    heading: "Git Commit Message",
    styleLabel: "Style",
    subjectLabel: "Subject",
    bodyLabel: "Body",
    commitButton: "Commit",
    regenerateButton: "Regenerate",
    idleHint: "Run “Generate Commit Message” from the Git view repository menu or the status bar button.",
    generating: "Generating commit message…",
    readyHint: "Review and edit below, then commit. Only staged changes are committed.",
    committing: "Committing…",
    committed: "Committed.",
    statsLine: "{0} file(s), +{1} / -{2}",
    busy: "A generation is already running. Wait for it to finish.",
    errorNoApi: "API is not configured. Set the API base URL and model in the plugin settings.",
    errorNoStaged: "No staged changes. {0} unstaged and {1} untracked file(s) were ignored. Stage the changes first.",
    errorNotRepository: "The selected folder is not a Git repository.",
    errorApi: "Model request failed: {0}",
    errorInvalidResponse: "The model returned no usable commit message.",
    errorPromptTooLarge: "The staged changes are too large for the model context. Reduce them or raise the max input tokens.",
    errorGit: "Git command failed: {0}",
    errorCommit: "Commit failed: {0}",
    errorEmptySubject: "Enter a commit subject before committing.",
    styleNames: EN_STYLE_NAMES,
  },
  "zh-CN": {
    heading: "Git 提交信息",
    styleLabel: "样式",
    subjectLabel: "标题",
    bodyLabel: "正文",
    commitButton: "提交",
    regenerateButton: "重新生成",
    idleHint: "在 Git 视图的仓库菜单中运行「生成提交信息」，或点击状态栏的生成按钮。",
    generating: "正在生成提交信息…",
    readyHint: "请在下方检查并编辑，然后提交。提交只包含已暂存的更改。",
    committing: "正在提交…",
    committed: "已提交。",
    statsLine: "{0} 个文件，+{1} / -{2}",
    busy: "已有一个生成任务在运行，请等待它完成。",
    errorNoApi: "未配置 API。请在插件设置中填写 API 基础地址与模型。",
    errorNoStaged: "没有已暂存的更改（忽略 {0} 个未暂存、{1} 个未跟踪文件）。请先暂存要提交的更改。",
    errorNotRepository: "所选文件夹不是 Git 仓库。",
    errorApi: "模型请求失败：{0}",
    errorInvalidResponse: "模型未返回可用的提交信息。",
    errorPromptTooLarge: "暂存变更超出模型上下文预算。请减少暂存内容，或调大最大输入 token。",
    errorGit: "Git 命令失败：{0}",
    errorCommit: "提交失败：{0}",
    errorEmptySubject: "提交前请填写提交标题。",
    styleNames: ZH_STYLE_NAMES,
  },
};

const GITMOJI_SYSTEM_PROMPT_EN = `You are an expert Git commit message generator. Create clear, concise commit messages following conventional commit practices.

GITMOJI TYPES (select one based on change nature):
✨ feat: A new feature
🐛 fix: A bug fix
⚡ perf: A code change that improves performance
📚 docs: Documentation only changes
♻️ refactor: A code change that neither fixes a bug nor adds a feature
✅ test: Adding missing tests or correcting existing tests
🔧 chore: Changes to the build process or auxiliary tools

GUIDELINES:
1. Subject line (maximum 72 characters):
   - Use imperative mood ("add" not "added")
   - Start with a capital letter
   - No period at the end
   - Be specific but concise

2. Body (when changes are complex):
   - Explain what and why, not how
   - Use bullet points for multiple changes
   - Reference issues if applicable

RESPONSE FORMAT:
- Return only the commit message, no explanations
- First line: subject with emoji
- Blank line after subject
- Body on subsequent lines (if needed)`;

const GITMOJI_SYSTEM_PROMPT_ZH = `你是一位资深的 Git 提交信息生成器。请按照约定式提交规范生成清晰、简洁的提交信息。

GITMOJI 类型（依据变更性质选择一个）：
✨ feat：新增功能
🐛 fix：修复缺陷
⚡ perf：提升性能的代码变更
📚 docs：仅文档变更
♻️ refactor：既不是修复缺陷也不是新增功能的代码变更
✅ test：补充测试或修正已有测试
🔧 chore：构建流程或辅助工具的变更

准则：
1. 标题行（最多 72 个字符）：
   - 使用祈使语气（"add" 而非 "added"）
   - 首字母大写
   - 结尾不加句号
   - 具体且简洁

2. 正文（变更较复杂时）：
   - 解释改了什么与为什么，而不是如何改
   - 多处变更时使用项目符号
   - 如适用，引用缺陷单或需求编号

响应格式：
- 只返回提交信息，不要解释
- 第一行：带 emoji 的标题
- 标题后留一个空行
- 正文在后续行（如需要）`;

export const SYSTEM_PROMPTS: Record<MessageLanguage, string> = {
  en: GITMOJI_SYSTEM_PROMPT_EN,
  es: GITMOJI_SYSTEM_PROMPT_EN,
  fr: GITMOJI_SYSTEM_PROMPT_EN,
  de: GITMOJI_SYSTEM_PROMPT_EN,
  it: GITMOJI_SYSTEM_PROMPT_EN,
  pt: GITMOJI_SYSTEM_PROMPT_EN,
  ja: GITMOJI_SYSTEM_PROMPT_EN,
  zh: GITMOJI_SYSTEM_PROMPT_ZH,
};

export function systemPromptFor(language: MessageLanguage): string {
  return SYSTEM_PROMPTS[language] ?? GITMOJI_SYSTEM_PROMPT_EN;
}

export function languageName(language: MessageLanguage): string {
  return LANGUAGE_NAMES[language] ?? LANGUAGE_NAMES.en;
}
