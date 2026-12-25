# AGENTS.md

**AiStudioPro** (`NetForgeDev/AiStudioPro`) — Vanilla JS Chrome Extension (Manifest V3) for `https://aistudio.google.com/*` adding scoped Persian typography, Persian-only RTL, long/nested Markdown repair, bilingual `EN`/`FA` UI, and long-chat performance optimizations.
- **No build step / bundler** — edit source files directly and reload in `chrome://extensions`.
- **License:** `All Rights Reserved` (Copyright © 2026 NetForgeDev). Never change license notices to MIT/OSS without explicit approval.
- **Current Version:** `1.7.0` (must stay synced across `manifest.json`, `popup/popup.html`, `content/settings-ui.js`, and `CHANGELOG.md`).

## Workflow & Release Commands

- **Test locally:** Open `chrome://extensions` → click Reload on AiStudioPro → refresh `https://aistudio.google.com/`.
- **Release (Windows PowerShell 5 — never chain with `&&`; run line by line):**
  ```powershell
  git add .
  git commit -m "type: concise summary (vX.Y.Z)"
  git push
  git tag -a vX.Y.Z -m "Release vX.Y.Z"
  git push origin vX.Y.Z
  ```
- Pushing a `v*` tag runs `.github/workflows/release.yml`, packaging `manifest.json` at ZIP root (with `README.md`, `README.fa.md`, `LICENSE`, `CHANGELOG.md`, `icons/`, `shared/`, `content/`, `popup/`, `background.js`) and generating release notes from the tag message or matching `CHANGELOG.md` section.

## Architecture & File Boundaries

| Path | Responsibility |
| :--- | :--- |
| `manifest.json` | MV3 config; loads `content/page-bridge.js` in `world: "MAIN"` at `document_start`, and isolated scripts (`defaults.js`, `i18n.js`, `utils.js`, `bidi.js`, `markdown.js`, `performance.js`, `settings-ui.js`, `main.js`) at `document_idle`. |
| `background.js` | System font list (`chrome.fontSettings`), custom font `@font-face` injection (`chrome.scripting.insertCSS`), and GitHub Releases update check (`12h` TTL + `ETag` + `403`/`429` backoff; respects `autoCheckUpdates`). |
| `shared/defaults.js` | Single source of truth for settings (`globalThis.__AIS_DEFAULTS`). |
| `shared/i18n.js` | Centralized `en` (default) & `fa` dictionary (`t()`, `applyDomTranslations()`) with automatic English fallback. |
| `content/page-bridge.js` | MAIN-world `fetch` & `XMLHttpRequest` interceptor for `countTokens` only during active typing (`3.2s` window); passes real requests through while idle/saving/streaming. |
| `content/utils.js` | Storage sync, legacy migration, `debounce`, `rafThrottle`, `escapeHtml`, clipboard copy, toast, and shared `findChatScroller`, `isGlobalStreaming`, `isTurnStreaming` helpers. |
| `content/bidi.js` | Persian-only RTL detector (`syncRtlOnly`, `600`-char sampling, chunked RAF for `>120` nodes), Unicode LRI/PDI token isolation (skipping `>4000`-char blocks), and `copy`-event LRI stripper. |
| `content/markdown.js` | Long raw Markdown re-renderer, nested Markdown fence balancer/merger, clean copy serializer for `...` menu (`google.com/url?q=` unwrap), and non-invasive border-edge hover turn controls (`↓`/`⊟` top-right, `↑` bottom-center). |
| `content/performance.js` | Unified `createIsolatedFastTextarea` for chat & edit boxes, fallback debounce shield, batched `content-visibility: hidden` offscreen hibernation, scroll-safe auto-collapse/truncate (`distFromBottom < 450`), and bulk actions. |
| `content/settings-ui.js` | Top-bar `.ais-header-dock` (`Pro`, scroll, `⚡`, bulk fold, repair) and schema-driven 5-tab settings modal (`Typography`, `BiDi`, `Markdown`, `Speed`, `About`). |
| `content/main.js` | Scoped `MutationObserver` (`childList` + `subtree` only), CSS variable/class applier (`--ais-font-stack`, `--ais-persian-font`, `ais-ui-rtl`), popup message router. |
| `content/styles.css` | Adaptive dark/light styles (`--mat-sys-*` fallbacks) using CSS Logical Properties (`border-inline-end`, `text-align: start`). |
| `popup/` | Toolbar popup (`popup.html`, `popup.css`, `popup.js`) synced with `shared/i18n.js`, pinned active font picker, and `Performance Shield` toggle. |

## Critical Invariants & Project-Specific Gotchas

### Typography & Icons
- Scope custom fonts strictly to chat prose, prompt/edit `textarea`s, top chat title (`h1.mode-title`, `.mode-title`), History page, and `.cdk-overlay-pane` prompt links.
- Never override `font-family` on `ms-code-block`, `pre`, `code`, `.ais-code-wrapper`, `mat-icon`, `.material-icons`, `.material-symbols-*`, `[class*="google-symbols"]`, `[aria-hidden="true"]`, or `.notranslate`.
- Never use `[class*="recent"]` in CSS — it collides with `.ais-turn-recent` and breaks the `Rerun this turn` icon.
- Google AI Studio loads a **subsetted** `Google Symbols` font (`content_copy`, `check`, `more_vert`, `expand_less`, `expand_more` exist; `arrow_downward` / `unfold_less` do **not**). Always use inline `<svg>` for custom toolbar icons.

### Performance & Scroll Safety (3,000+ Line Chats)
- Never use `*` wildcards, `:has()` inside `ms-chat-turn`, `mask-image`, or `backdrop-filter` on per-turn elements.
- Never enable `characterData: true` on the root `MutationObserver`.
- `GPU Saver Mode` (`html body.ais-pro-enabled.ais-gpu-saver`) stops infinite/class-toggled animations (`animation-iteration-count: 1`, `animation-duration: 0.01ms`, `will-change: auto`) so it overrides lazy-loaded Angular `<style>` tags across SPA route changes, strips `backdrop-filter`, and never applies `filter: none` globally to `img`/`svg` or breaks `ms-thinking-level-setting`.
- Never call `getComputedStyle()` or `offsetHeight` inside loops that mutate DOM (`insertBefore`, `classList.add`) — causes O(N²) layout thrashing and Chrome "Page Unresponsive" freezes.
- Pause observer & hibernation writes during `isScrolling()`, and use `IntersectionObserverEntry.boundingClientRect.height` + `content-visibility: hidden` for offscreen hibernation.
- Never run automatic collapse/truncation while scrolled up (`distFromBottom >= 450`), and preserve `scroller.scrollTop` when collapsing/shortening turns.
- Never run concurrent smooth `scrollIntoView()` and `pre.scrollTo()`; compute `topPos` directly on the real chat scroller with `.ais-code-jump-group { direction: ltr !important; }`.
- In `bidi.js`, sample at most `600` chars per node, chunk passes over `>120` nodes with `requestAnimationFrame`, and require `[A-Za-z]` in `TECH_TOKEN_RE` (so subtitle timestamps like `00:01:23 --> 00:01:25` are never mutated).
- In `markdown.js`, `looksLikeUnrenderedMarkdown()` must exit early when `node.querySelectorAll("p").length > 3` so already-parsed long texts (e.g., 3,000-line subtitles) are skipped immediately.

### Inline Fast Composers (Chat & Edit) & Token Shield
- On `.ais-inline-fast-ta`, stop propagation of `beforeinput`, `keydown`, `keyup`, `keypress`, `textInput`, `composition*`, and `input` (except `Ctrl+Enter`/`Cmd+Enter` submit) so Angular/`Zone.js` runs zero Change Detection per keystroke.
- Never run `ta.style.height = "auto"; ta.scrollHeight` on every keystroke (`bidi.js` `syncEditTextareaHeight` must skip `.ais-inline-fast-ta`).
- Copy `gridArea` onto `.ais-inline-fast-ta` and hide `visibility: hidden` mirror siblings in CSS Grid wrappers (`ms-autosize-textarea`); restore on teardown.
- On file/image `paste` into `.ais-inline-fast-ta`, call `preventDefault()`, `stopPropagation()`, and `stopImmediatePropagation()` before dispatching a single `ClipboardEvent` on `nativeTa` (prevents duplicate image uploads).
- Always check `inlineFastPair.fastTa.isConnected && inlineFastPair.nativeTa.isConnected` before searching for a visible native textarea (`ais-native-ta-hidden` has `width: 0`).
- `findComposerSendButton()` must exclude `ms-chat-turn` so it never clicks `"Rerun this turn"`; only clear `fastTa.value` after verifying `nativeTa.value === ""` or `isGlobalStreaming()`.
- In `page-bridge.js`, never open the `countTokens` allow-window on plain `Enter` (only `Ctrl+Enter` / `Cmd+Enter`, Run click, or `ais-allow-token-count`).

### Native UI Placement, BiDi & i18n
- Always inspect `m.addedNodes` in `MutationObserver` so newly sent Persian user messages become RTL immediately during `Thinking` mode.
- `syncRtlOnly()` sets `dir="rtl"` only for Persian-dominant blocks; leave English/LTR untouched.
- `TECH_TOKEN_RE` in `bidi.js` must match full `https?://...` URLs first and include `:` in its lookbehind (otherwise `https://...` splits as `//...:https`), and `ms-chat-turn a` must keep `unicode-bidi: isolate`.
- Never mount a bottom-right `.ais-fab`. Anchor `.ais-header-dock` from `h1.mode-title` (or `tokens`) strictly excluding `ms-right-side-panel, ms-run-settings, ms-settings-panel, mat-drawer, aside, .cdk-overlay-container` so it never collides with the Run Settings drawer or its close button; auto-compact secondary tools into `.ais-header-more-menu` when toolbar width `< 720px` or `window.innerWidth < 1040px`.
- Never inject buttons inside Angular's native turn-options pill (protects `Rerun this turn` icon and native `Copy` in the Dec 2026 UI); mount `.ais-turn-controls` on `pointerover` at outer border edges (`top: -11px; right: 16px;` and `bottom: -11px`) and wrap DOM passes in `withScrollPreserved()`.
- Measure **non-code** lines/height (`getNonCodeTurnMetrics`) for message auto-shortening, and never auto-shorten the latest AI turn.
- Add all new UI strings to both `en` and `fa` in `shared/i18n.js`, use CSS Logical Properties, and keep all `OWN_UI_SELECTOR` classes registered in `content/main.js`.