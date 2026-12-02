# AiStudioPro — AI Development Context & Architecture Guide

> Paste or attach this file at the start of any new AI coding session so the assistant immediately understands the architecture, features, design standards, performance rules, and hard constraints of **AiStudioPro**.

---

## 1. Project Overview
- **Name:** `AiStudioPro` (`NetForgeDev/AiStudioPro`)
- **Type:** Chrome Extension (**Manifest V3**) targeting `https://aistudio.google.com/*`
- **Current Version:** `1.4.0`
- **License:** All Rights Reserved — Copyright © 2026 NetForgeDev (no redistribution or store re-uploads without written permission)
- **UI Language:** Bilingual (`en` default, switchable to `fa` RTL via `shared/i18n.js`), matching Google AI Studio's native Material Design (`--mat-sys-*` dark/light variables) and rendering Persian UI with `--ais-ui-persian-stack`.
- **Goal:** Upgrade Google AI Studio with targeted Persian typography, smart Persian-only RTL, long/nested Markdown repair, and aggressive zero-lag performance optimizations without breaking any native AI Studio functionality.

---

## 2. File Map & Responsibilities

| File | Role |
| :--- | :--- |
| `manifest.json` | MV3 config (`storage`, `fontSettings`, `scripting`; host permissions for `aistudio.google.com` & `api.github.com`). Registers `page-bridge.js` in `world: "MAIN"` at `document_start`, and isolated content scripts at `document_idle`. |
| `background.js` | Enumerates OS fonts via `chrome.fontSettings.getFontList()`, injects custom uploaded `.woff2`/`.ttf`/`.otf` CSS via `chrome.scripting.insertCSS`, and runs the rate-limit-safe GitHub Releases update checker (12h TTL + `ETag` `If-None-Match` + 403/429 backoff). |
| `shared/defaults.js` | Single source of truth for default settings (`globalThis.__AIS_DEFAULTS`). |
| `shared/i18n.js` | Centralized EN/FA dictionary (`t()`, `applyDomTranslations()`) with English fallback and RTL/LTR direction helpers. |
| `content/page-bridge.js` | Runs in `world: "MAIN"` at `document_start`. Intercepts `fetch` & `XMLHttpRequest` for `countTokens` calls while typing, replaying the last cached `200 OK` response, and opens a temporary allow-window on `Ctrl+Enter`, Run/Send clicks, or `ais-allow-token-count` (after AI finishes streaming). |
| `content/utils.js` | `window.__AISPro` settings loader/saver, legacy setting migration (`migrateLegacySettings`), `debounce`, `rafThrottle`, HTML escaping, clipboard copy, and toast helper. |
| `content/bidi.js` | Ratio-based Persian RTL detection (`isPersianDominant`). Applies `dir="rtl"` / `data-ais-dir="rtl"` **strictly to Persian text** while leaving English/LTR untouched (`syncRtlOnly`). Handles `h1.mode-title`, History items, `.cdk-overlay-pane` menus, and native textarea autosize (skipping `.ais-inline-fast-ta`). |
| `content/markdown.js` | Re-renders long unrendered raw Markdown (`fixRawMarkdown`), balances nested Markdown fences (`balanceNestedFences`) and merges broken nested `README` code boxes (`mergeBrokenMarkdownBlock`), and injects capture-phase per-message (`↓ ⊟` top, `↑` bottom) and per-code-block (`↑ ↓` + `↑ Top of Block`) jump controls. |
| `content/performance.js` | Unified `createIsolatedFastTextarea` replacing both the main chat composer (`syncInlineFastInput`) and inline edit boxes (`syncEditFastInputs`), keystroke debounce shield (`ensureGlobalDebounceShield`), scroll-safe offscreen turn hibernation (`content-visibility: hidden` batched via `IntersectionObserver`), native `expand_less` code auto-collapse with retries, `"Show more"` truncation, and bulk `expandAllCode`/`collapseAllCode`/`expandAllTurns`/`collapseAllTurns`. |
| `content/settings-ui.js` | Mounts the compact `.ais-header-dock` (`Pro`, `↑`/`↓`, `⚡` Fast Input toggle, bulk code/message fold, repair) inside AI Studio's top bar, plus the 5-tab Glassmorphism Settings Modal (`Typography & Font`, `Smart BiDi / RTL`, `Markdown & Nav`, `Speed & Collapse`, `About`) with update banner and GitHub links. |
| `content/main.js` | Scoped `MutationObserver` orchestrator, CSS variable/class applier, message listener for popup commands, and SPA bootstrap retries. |
| `content/styles.css` | Native-adaptive styles (`--mat-sys-*` fallbacks), strict icon/code font exclusions, hover-only border-edge turn controls, and zero-lag layout containment rules. |
| `popup/` | Extension toolbar popup (`popup.html`, `popup.css`, `popup.js`) with quick font picker (active font pinned at top), quick feature toggles, bulk action buttons, version badge, update pill, and GitHub link. |
| `.github/workflows/release.yml` | Builds root-level `manifest.json` ZIP on `v*` tags and auto-generates Release notes from the Git tag annotation or matching `CHANGELOG.md` section. |

---

## 3. Hard Red Lines & Technical Rules (NEVER Break These)

### A. Typography & Icon Safety
1. **Strict Font Scope:** Custom fonts apply ONLY to:
   - Chat message prose (`ms-chat-turn ms-text-chunk`, `ms-cmark-node` prose tags, `.ais-repaired-md` prose)
   - Prompt composer & inline edit `textarea`s
   - Top chat title (`h1.mode-title`, `.mode-title`, header/toolbar inputs & titles)
   - History page, sidebar `/prompts/` links, and floating `RECENT` menu (`.cdk-overlay-pane`)
2. **NEVER Touch Code or Icons:**
   - NEVER apply the Persian font to `ms-code-block`, `pre`, `code`, `.ais-code-wrapper`, or inline `code`.
   - NEVER apply monospace or Persian fonts to `mat-icon`, `.material-icons`, `.material-symbols-*`, `[class*="google-symbols"]`, `[class*="icon"]`, `[class*="symbol"]`, `[aria-hidden="true"]`, or `.notranslate` (remember: `"Rerun this turn"` Gemini icons break if any broad selector hits them!).
   - NEVER use `[class*="recent"]` in CSS (collides with our own `.ais-turn-recent` class on the last 4 turns!).
   - Keep emoji fallback fonts (`Apple Color Emoji`, `Segoe UI Emoji`, `Noto Color Emoji`) at the end of `--ais-font-stack`.

### B. Scroll & Streaming Performance
1. **No Expensive CSS on Messages:**
   - NEVER use `*` wildcards, `:has()` inside `ms-chat-turn`, `mask-image`, or `backdrop-filter` on every `ms-chat-turn` or `.ais-turn-controls` (causes GPU/style lag on scroll).
   - Keep `font-family` inheritance on `<pre>` and `<code>` rather than `pre code *` (avoids matching 5,000+ syntax-highlight `<span>` tokens).
2. **Offscreen Hibernation (`perfHibernateOffscreen`):**
   - Use `content-visibility: hidden` (NOT `display: none`) with batched `requestAnimationFrame` chunks and `entry.boundingClientRect.height` (never read synchronous `offsetHeight` inside `IntersectionObserver` or trigger `ResizeObserver` scroll-back jumps).
   - Pause hibernation & observer work while `isUserScrolling` is `true`.
3. **Streaming Safety:**
   - Skip `ms-code-block` / `pre` / `code` mutations in `MutationObserver` while `isGlobalStreaming()` is `true` so AI code generation consumes minimal CPU.
   - ALWAYS inspect `m.addedNodes` for newly added `ms-chat-turn`s so new Persian user messages become RTL **immediately**, even while the AI is in `Thinking` mode.

### C. Zero-Lag Inline Composers (Chat & Edit)
1. **Total Event Isolation:** On `.ais-inline-fast-ta` (both main composer and `ms-chat-turn` edit boxes), `stopPropagation()` MUST block `beforeinput`, `keydown`, `keyup`, `keypress`, `textInput`, `composition*`, and `input` from bubbling to Angular/`Zone.js` (except `Ctrl+Enter` / `Cmd+Enter` submit).
2. **Zero Synchronous Reflow:** Never run `ta.style.height = "auto"; ta.scrollHeight` on every keystroke (`bidi.js` `syncEditTextareaHeight` MUST skip `.ais-inline-fast-ta`). Only grow when `scrollHeight > clientHeight + 2`, and debounce shrink checks (`180ms`) on delete.
3. **CSS Grid Edit Boxes:** AI Studio edit wrappers (`ms-autosize-textarea`) use CSS Grid with a `visibility: hidden` mirror sibling. Always copy `gridArea` onto `.ais-edit-fast-ta`, hide the invisible mirror sibling cleanly, and restore on teardown.
4. **Never Match `"Rerun this turn"`:** `findComposerSendButton()` MUST exclude `ms-chat-turn` and match only the bottom Run/Send button. Only clear the fast composer after verifying `nativeTa.value === ""` or `isGlobalStreaming()`.
5. **Clipboard & Native Integrations:** Forward file/image `paste` events to `nativeTa`, and keep `isInChatView()` active only inside chats (not on Home/Library).
6. **Live Token Counting (`page-bridge.js`):** ONLY intercept `countTokens` URLs (never `GenerateContent` or file/image uploads), and NEVER let plain `Enter` trigger `openAllowWindow()` (only `Ctrl+Enter` / Run click / stream completion).

### D. BiDi, Markdown & UI Rules
1. **Persian-Only BiDi:** `syncRtlOnly()` sets `dir="rtl"` ONLY when Persian ratio `>= threshold`; English/LTR elements must remain untouched.
2. **Shortening & Collapse Safety:**
   - Measure **non-code** lines and visual height (`getNonCodeTurnMetrics`) so short messages containing long/collapsed code blocks are never mistakenly shortened.
   - NEVER auto-collapse or auto-shorten the latest AI turn or the last turn.
   - `mergeBrokenMarkdownBlock()` MUST stop at the last `ms-code-block` or closing ` ``` ` fence and never swallow trailing explanation prose.
3. **Header Dock & Controls:**
   - Never mount a bottom-right floating `.ais-fab`; keep controls inside `.ais-header-dock` in the top toolbar and exclude `.ais-header-dock` inside `findTopToolbarInsertTarget()` to avoid `HierarchyRequestError`.
   - Per-message controls (`↓ ⊟` top, `↑` bottom) must remain `position: absolute` hover-only on border edges so they never squeeze flex width or overlap line 1 of text.

---

## 4. Release & Maintenance Checklist
1. Bump `"version"` in `manifest.json` and add a matching `## [X.Y.Z] - YYYY-MM-DD` section in `CHANGELOG.md` (must match `vX.Y.Z` tag so the in-app update checker stays accurate).
2. On Windows PowerShell 5, run commands on separate lines (do not use `&&`):
   ```powershell
   git add .
   git commit -m "feat: describe change"
   git push
   git tag -a vX.Y.Z -m "Release vX.Y.Z"
   git push origin vX.Y.Z
   ```
3. GitHub Actions automatically packages `manifest.json` at the root of `AiStudioPro-vX.Y.Z.zip` and publishes the Release.