# Winc Git Commit Generator

Generate Git commit messages inside [Winc](https://winc.dev) (code) with an OpenAI-compatible endpoint.

A code plugin for Winc, ported from [`dawn1095/vscode-git-commit-generator`](https://github.com/dawn1095/vscode-git-commit-generator) (VS Code extension). Same commit styles, Gitmoji support, message languages, prompt compression and `excludeFiles` filtering — running on Winc's plugin protocol instead of the VS Code API.

## Features

- **15 commit styles** — Conventional Commits, Angular, Atom, ESLint, jQuery, Ember, Linux kernel, Symfony, Rails, GraphQL, Docker, Karma, Semantic, Plain, Bitbucket.
- **Gitmoji** prefixes (optional).
- **8 message languages** — English, Spanish, French, German, Italian, Portuguese, Japanese, Chinese (`auto` follows the Winc UI locale).
- **Smart body generation** — body included only when the staged change is large enough (`bodyThreshold`).
- **Large-diff handling** — prompt compression by file/hunk/line boundaries against `apiMaxInputTokens`.
- **Exclude files** — glob patterns (one per line) filtered out of the diff before prompting.
- **Review before commit** — the result opens in a Winc tab where you can edit the subject and body, then commit with `git commit -F -` (message passed via stdin).

## Requirements

- Winc **0.4.0** or newer.
- An OpenAI-compatible chat endpoint: base URL + model name; API key optional (stored as a Winc `secret`).

## Install (development)

Winc plugins cannot be installed from a registry yet; load this repository as a development plugin:

1. Winc → **Settings → Plugins → Development plugins**, register this directory.
2. Enable `dawn1095.winc-git-commit-generator`.
3. Approve the permissions: `git` and the plugin binary under `.winc-bin/`.
4. Open a Git repository, then run **Generate Commit Message** from the Git view repository menu (or the status bar button).

`bun run dev` prints the same steps and checks that the entry wrapper exists.

Only **staged** changes are sent to the model and committed. Stage what you want first.

## Settings

All settings live under the plugin's settings page in Winc:

| Key | Default | Description |
| --- | --- | --- |
| `apiBaseUrl` | _(empty)_ | OpenAI-compatible base URL, e.g. `http://localhost:8317/v1`. Empty disables generation. |
| `apiModel` | `deepseek/deepseek-flash` | Model name sent as `model` in chat requests. |
| `apiKey` | _(secret)_ | Optional bearer token, stored via Winc secrets. |
| `apiMaxInputTokens` | `128000` | Context budget used for prompt compression (1000–10,000,000). |
| `style` | `conventional` | One of the 15 commit styles above. |
| `language` | `auto` | Commit message language; `auto` = Chinese for zh-CN UI, English otherwise. |
| `useGitmojis` | `true` | Prefix the subject with a gitmoji. |
| `includeBody` | `true` | Ask the model for a body when the change is big enough. |
| `bodyThreshold` | `5` | Minimum changed files before a body is requested (0–1000). |
| `excludeFiles` | `**/package-lock.json`, `**/.env*` | One glob per line, excluded from the diff. |
| `recentCommitsCount` | `10` | Recent commit subjects included as style reference (0–50). |

## Permissions

- `process: git` — all repository operations go through `git` via `winc/run`.
- `process: ${plugin:dir}/.winc-bin/winc-git-commit-generator[.exe]` — the plugin's own entry binary.

The plugin talks to the HTTP endpoint directly from its own process; no network permission is required. The API key never leaves the plugin process except as the `Authorization` header of chat requests.

## Development

Requires [Bun](https://bun.sh) 1.2+.

```bash
bun install
bun run typecheck   # tsc --noEmit
bun run test        # bun:test unit tests
bun run check       # winc plugin check (manifest validation)
bun run dev         # development-plugin loading guide
bun run build       # compile binaries for 5 platforms into dist/bin/
bun run package     # winc plugin pack
```

Architecture overview: [`OVERVIEW.md`](OVERVIEW.md).

## License

MIT — derived from `dawn1095/vscode-git-commit-generator` (MIT). See [LICENSE](LICENSE).
