# Changelog

All notable changes to **AiStudioPro** will be documented in this file.

## [1.0.0] - 2026-11-29

### Added
- System font picker (`chrome.fontSettings`) and custom `.woff2`/`.ttf`/`.otf` font upload.
- Strictly scoped typography for chat turns, prompt inputs, top title, History page, and floating `RECENT` menu while preserving code blocks, emojis, and Material/Google icons.
- Smart Persian-only RTL detection (`bidi.js`) leaving English/LTR text untouched, plus auto-growing inline edit textareas.
- Long raw Markdown re-renderer and nested Markdown fence balancer (`markdown.js`) with one-click **Unify Block** support.
- Integrated top-bar dock (`Pro`, scroll `↑ / ↓`, bulk code/message collapse & expand, scan & repair) matching Google AI Studio's native theme.
- Per-message and per-code-block jump buttons and manual message shortening.
- Live `CountTokens` network shield while typing (`page-bridge.js`), keystroke debounce shield, lightweight code streaming, offscreen turn hibernation, and `"Show more"` truncation / native `expand_less` auto-collapse.