# Changelog

All notable changes to **AiStudioPro** will be documented in this file.

## [1.7.0] - 2026-12-25

### Added
- Added **GPU Saver Mode** (`perfGpuSaver`, enabled by default in `Speed & Collapse` and synced with popup `Performance Shield`) to stop infinite CSS glow/shimmer animations (including `.upgrade-card-wrapper`) and remove expensive `backdrop-filter` blurs that cause high idle GPU usage on `aistudio.google.com`.

### Fixed
- Prevented `.ais-header-dock` from stretching horizontally across the top toolbar spacer and squeezing `h1.mode-title`, and relaxed toolbar row discovery to support CSS Grid/block layouts cleanly.
- Boosted `GPU Saver Mode` CSS specificity (`html body.ais-pro-enabled.ais-gpu-saver`) with `animation-duration: 0.01ms` and `will-change: auto` so it stays effective after Angular SPA route changes and lazy `<style>` injections, and honored Light Theme on the compact dropdown menu.
- Consolidated duplicated `findChatScroller`, `isGlobalStreaming`, and `isTurnStreaming` helpers into `content/utils.js` (DRY) and hardened fallback clipboard copy against focus scroll jumps.

## [1.6.0] - 2026-12-15

### Added
- Added `Show Top Bar Quick Tools (⚡, Fold, Repair)` toggle (`showHeaderQuickActions`) in Settings so users can show or hide top-bar quick tools independently from the `Pro` and chat `↑`/`↓` buttons.
- Responsive Compact Mode for the top header dock (`ResizeObserver` + viewport check): automatically collapses secondary tools into a clean dropdown (`⋯`) on narrow windows or when the right `Run settings` panel is open.
- Smooth scroll-to-message-top (`scrollToTurnTopSmooth`) when manually or visibly shortening messages/code blocks, plus `0ms` sync-on-mount code truncation (`processAddedNodesSync`) to prevent virtual-scroll height jumps.

### Fixed
- Fixed `https://...` URL reversal in Persian messages (prevented `TECH_TOKEN_RE` from splitting `https:` from `//...` and added `unicode-bidi: isolate` on links).
- Prevented `.ais-header-dock` from mounting inside the right `Run settings` drawer or blocking its close button by anchoring from `h1.mode-title` and strictly excluding side panels/drawers.
- Fixed remaining `3,000+` line subtitle chat load freezes (removed `characterData: true` from `MutationObserver`, limited `TECH_TOKEN_RE` to `[A-Za-z]` tokens on blocks `<= 4000` chars, sampled `600` chars per node with chunked RAF, and exited early on multi-paragraph texts in `looksLikeUnrenderedMarkdown`).
- Added `Automatic Update Check` toggle in the `About` tab.

## [1.5.2] - 2026-12-13

### Fixed
- Eliminated scroll-position jumping/teleporting when scrolling up to older messages or manually/automatically collapsing, truncating (`Show more`/`Show less`), hibernating, or applying RTL/Markdown repairs via `withScrollPreserved()` anchoring and `distFromBottom < 450` gating.
- Stopped mutating Angular's native turn action pill so the `Rerun this turn` icon and AI Studio's new built-in `Copy` button work cleanly without overlap or missing icons, and added defensive icon-font protection in `styles.css`.
- Moved hover-only per-message controls to the outer border edges (`top: -11px; right: 16px;` for `↓` / `⊟` and `bottom: -11px` for `↑`) so they never cover line 1 of Persian/English messages.
- Restricted `page-bridge.js` `CountTokens` interception strictly to active typing (`3.2s` window) with full XHR metadata (`responseURL`, `getAllResponseHeaders`) and expanded `isGlobalStreaming()` detection so auto-save and streaming connections are never interfered with.
- Fixed code block jump arrows (`↑` / `↓`) in Persian UI mode using `direction: ltr !important` and single-container `scrollTargetToEdge()` scrolling.

## [1.5.1] - 2026-12-02

### Fixed
- Integrated per-message jump-to-bottom (`↓`) and shorten buttons directly inside AI Studio's native floating turn options pill using crisp inline SVGs, eliminating overlap with the Edit button and subsetted Google Symbols font fallback issues.
- Prevented turn action buttons from injecting onto the message header (`User • ...`) on newly created messages before native toolbar buttons finish mounting.

## [1.5.0] - 2026-12-02

### Added
- Native-styled one-click Copy button (`content_copy`) placed horizontally in every turn's outer hover toolbar (lazily mounted on hover with zero load-time reflow).
- Clean recursive message copy serializer (`extractCleanTurnText`) that preserves intentional line breaks and unwraps Google redirect links (`google.com/url?q=...`) for both the outer Copy button and `Copy as text` / `Copy as markdown`.
- Unicode BiDi token isolation (`\u2066...\u2069`) for filenames and technical tokens (e.g. `_worker.zip`, `.github/...`) across all Persian messages (User & AI), with automatic stripping of invisible isolate characters on manual `Ctrl+C`.
- Live translation of already-mounted in-page buttons & toasts when switching `EN ↔ FA`, right-to-left toggle switch direction in Persian UI, and `README.fa.md` bundled in GitHub Release ZIPs.

### Fixed
- Fixed duplicate image pasting in the inline fast composer by stopping event bubbling before forwarding file pastes to the native textarea.
- Fixed page-load freeze on long chats caused by synchronous `getComputedStyle` layout thrashing during turn button injection.
- Synced popup `Performance Shield` toggle across all 4 speed shields (`perfScrollIsolation`, `perfDebounceInput`, `perfBlockLiveTokenCount`, `perfFastInputBox`) and tied `ais-perf-input-iso` cleanly to Fast Input.
- Tightened `more_vert` detection, deduplicated inline code CSS rules, and removed unused i18n keys.

## [1.4.0] - 2026-12-02

### Added
- Full bilingual extension interface (`English` default and `Persian` RTL) via centralized `shared/i18n.js` with English fallback and instant `EN / FA` switching in both the popup and settings modal.
- Readable Persian UI font stack (`--ais-ui-persian-stack` & `--ais-popup-persian-font`) automatically honoring selected system or uploaded custom fonts.

### Changed
- Refactored `content/settings-ui.js` to a compact schema-driven renderer and updated `content/styles.css` to CSS Logical Properties for seamless automatic LTR/RTL mirroring.

### Fixed
- Eliminated unwanted scrollbar in the extension popup when switched to Persian RTL mode.

## [1.3.2] - 2026-12-01

### Improved
- Redesigned `icons/logo.svg` with bolder high-contrast geometry and added a dedicated pixel-sharp `16x16` toolbar icon in `scripts/make-icons.html` (`icon16.png`, `icon48.png`, `icon128.png`).

## [1.3.1] - 2026-12-01

### Changed
- Updated project license to **All Rights Reserved** (personal use only; prohibits unauthorized redistribution or Chrome Web Store re-uploads).
- Updated `About` tab license attribution and fallback version string to `1.3.1`.
- Added `AI_CONTEXT.md` developer architecture and red-line guide to the repository.

### Fixed
- Restored custom font and smart Persian RTL support for the top-left chat title (`h1.mode-title`).

## [1.3.0] - 2026-12-01

### Changed
- Refactored `performance.js` and `settings-ui.js` into cleaner, DRY, modular helpers (eliminated dead/duplicate code and unified inline chat & edit composer isolation).
- Moved version badge, update checker, and `Reset Defaults` cleanly into the `About` tab, keeping `Speed & Collapse` focused.

### Fixed
- Eliminated scroll lag by removing wildcard (`*`) / `:has()` CSS selectors, removing GPU-heavy `mask-image` layers on truncated code/messages, pausing `MutationObserver` & BiDi during active scroll, and chunking offscreen turn wake-ups.
- Fixed `Hibernate Offscreen Messages` initial freeze by replacing synchronous `offsetHeight` reads with zero-reflow `IntersectionObserver` rect heights and batched `content-visibility: hidden`.
- Fixed `Ctrl+Enter` sometimes wiping unsent prompts (prevented matching `"Rerun this turn"` buttons and verified send before clearing).
- Fixed selected system & custom uploaded font display in both the extension popup and advanced settings modal (pins active font at the top).
- Fixed inline fast composer teardown bug, added clipboard image/file paste forwarding to native input, and stopped plain `Enter` from unlocking live token counting.

## [1.3.0] - 2026-12-01

### Added
- Cleanly refactored `performance.js` and `settings-ui.js` using shared DRY helpers for both chat composer and edit textareas.
- Image/file clipboard paste forwarding inside inline Fast Input so pasting screenshots uploads natively.
- Non-blocking chunked offscreen turn hibernation using `entry.boundingClientRect.height` (zero layout thrashing freeze on load).

### Improved
- Pinned active system font (and custom uploaded font) at the top of both the popup and settings font pickers so selected fonts are never truncated on systems with 150+ fonts.
- Moved version badge, update checker, and `Reset Defaults` exclusively into the `About` tab for a cleaner `Speed & Collapse` view.
- Removed `backdrop-filter` GPU surfaces and heavy `:has()` selectors from per-turn controls for smoother scrolling.

### Fixed
- Fixed inline Fast Input teardown on secondary sync passes (`width === 0` on hidden native textarea) and stopped plain `Enter` from triggering live `CountTokens`.
- Fixed CSS selector leakage (`[class*="recent"]` matching `.ais-turn-recent`) and protected icon/symbol spans from font overrides.

## [1.2.1] - 2026-11-30

### Added
- Inline zero-lag fast input support for in-chat message edit textareas (`ms-chat-turn textarea`) without altering the edit UI.
- Dynamic version display in the settings modal and popup (`v1.2.1`).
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