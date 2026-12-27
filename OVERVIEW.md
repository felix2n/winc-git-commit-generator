# Architecture Overview

Winc code plugin (`type: "code"`): a long-lived Bun process speaking LSP-style JSON-RPC over stdin/stdout (`Content-Length` frames). stdout carries protocol frames only; diagnostics go to stderr.

## Process model

```
Winc ──stdin──▶ FrameDecoder ──▶ RpcConnection ──▶ App.handle(method, params)
Winc ◀─stdout── FrameEncoder ◀── RpcConnection.request/notify ◀── Host / App
```

- `src/protocol.ts` — frame codec + request/response correlation (ids, timeouts, `-32601` for unsupported incoming requests).
- `src/host.ts` — typed wrappers for `winc/run`, `winc/getSecret`, `winc/notify`, `winc/render`, `winc/setTitle`.
- `src/main.ts` — entry: stdin reader (`Bun.stdin.stream()`), wires connection → `App`.

## Generation flow

1. `winc/action` (`generate`) from the repository menu, or the regenerate button.
2. `App.resolveRepository` — `git rev-parse --show-toplevel` via `winc/run` (context repository → last repo → workspace).
3. `GitService.getStagedDiff` — `git diff --staged`; per-file fallback when output is truncated; `excludeFiles` globs filtered per diff section.
4. `compressContext` — token budget (`apiMaxInputTokens − 2000 headroom`), diff reduced by file/hunk/line boundaries.
5. `requestChatWithRetry` — `POST {apiBaseUrl}/chat/completions`, 3 retries on 408/429/5xx/timeouts.
6. `parseCommitMessage` → page state `ready` → `winc/render`.
7. User edits subject/body → `winc/input` updates state only (Winc preserves in-progress input).
8. Commit button → `git commit -F -` with the message on stdin → page `committed`.

## Key decisions

- **Staged-only scope** — `git commit` commits the index; generating from anything else would lie about what gets committed.
- **HTTP from the plugin process** — no `winc/run` needed for the model call; only `git` and the plugin binary need permissions.
- **`git commit -F -`** — message via stdin, no shell, no temp files, no extra permission.
- **No runtime dependencies** — Bun/Node builtins only; `bun build --compile` produces the shipped binaries.
- **Token estimation** — `ceil(chars / 3.5)`; Winc has no `LanguageModel.countTokens` equivalent.
