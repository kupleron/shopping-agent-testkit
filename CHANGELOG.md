# Changelog

## 0.2.0 — 2026-12-21

[Release notes and demo instructions](docs/releases/v0.2.0.md)

### Added

- An opt-in offline Evidence Coverage check for a fictional mug's exact variant price. Four replays cover a range-only answer, abstention, exact variant evidence and a missing evidence trace.
- Separate catalog match and evidence support findings in terminal, JSON and HTML reports. The examples use labeled fixture evidence.
- CI validation and a report artifact for Evidence Coverage, including a check of the installed CLI.

### Existing capabilities

- The clean replay continues to pass ten checks across returns, stock, price, shipping and customization. The stale replay reports one intentional Brook returns drift.
- Optional live checks remain available through a Chat Completions-compatible provider or the signed-in Codex CLI.
- The source is distributed under the MIT License. npm publication is disabled.
