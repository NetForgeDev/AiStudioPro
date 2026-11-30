# Changelog

All notable changes to **AiStudioPro** will be documented in this file.

## [1.2.0] - 2026-11-30

### Added
- Inline zero-lag fast input support for in-chat message edit textareas (`ms-chat-turn textarea`) without altering the edit UI.
- Dynamic version display in the settings modal and popup (`v1.2.0`).
- Rate-limit-safe GitHub update checker with 12-hour cache, `ETag` (`If-None-Match`) validation, 403/429 backoff, unobtrusive `Pro ↑` indicator, and release notes banner.

### Fixed
- Moved per-message top/bottom jump controls to hover-only border edges so they never cover the first line of message text.
- Organized the `Bulk Actions & Top Bar` section into a clean left-to-right 2-column grid.

## [1.1.0] - 2026-11-29

### Added
- Inline lag-free prompt composer seamlessly integrated into AI Studio's chat input box (active only inside chat views, with auto-grow up to 42% viewport height).
- Top-bar quick toggle (`⚡`) to enable or disable Fast Input directly from the chat header.
- Offscreen turn hibernation option and lightweight code streaming mode to reduce memory/GPU and CPU usage.

### Fixed
- Eliminated per-keystroke typing delay by isolating typing events from Angular/`Zone.js` and avoiding synchronous layout reflows.
- Fixed instant Persian RTL alignment for newly sent user messages while AI is in `Thinking` mode.
- Fixed `Show more` message truncation layout and contradictory per-message jump buttons.

## [1.0.0] - 2026-11-29

### Added
- System font picker (`chrome.fontSettings`) and custom `.woff2`/`.ttf`/`.otf` font upload.
- Strictly scoped typography for chat turns, prompt inputs, top title, History page, and floating `RECENT` menu while preserving code blocks, emojis, and Material/Google icons.
- Smart Persian-only RTL detection (`bidi.js`) leaving English/LTR text untouched, plus auto-growing inline edit textareas.
- Long raw Markdown re-renderer and nested Markdown fence balancer (`markdown.js`) with one-click **Unify Block** support.
- Integrated top-bar dock (`Pro`, scroll `↑ / ↓`, bulk code/message collapse & expand, scan & repair) matching Google AI Studio's native theme.
- Per-message and per-code-block jump buttons and manual message shortening.
- Live `CountTokens` network shield while typing (`page-bridge.js`), keystroke debounce shield, lightweight code streaming, offscreen turn hibernation, and `"Show more"` truncation / native `expand_less` auto-collapse.