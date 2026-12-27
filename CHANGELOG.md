# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-28

### Added

- Initial release: Winc code plugin that generates Git commit messages from staged changes via an OpenAI-compatible endpoint.
- 15 commit styles, optional Gitmoji prefixes, 8 message languages with `auto` locale detection.
- Smart body generation with `bodyThreshold`, prompt compression for large diffs, and `excludeFiles` glob filtering.
- Result page with editable subject/body and one-click commit via `git commit -F -`.
- Settings: API endpoint/model/key (secret), context budget, style, language, Gitmoji, body, exclude patterns, recent-commit reference.
- Unit tests for glob matching, prompt compression/parsing, settings normalization, protocol framing and page rendering.
