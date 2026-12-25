<div align="center">
  <img src="icons/logo.svg" alt="AiStudioPro Logo" width="88" height="88" />
  <h1>AiStudioPro</h1>
  <p><strong>A Chrome Extension (Manifest V3) that upgrades Google AI Studio with custom Persian typography, smart RTL detection, Markdown repair, and long-chat performance optimizations.</strong></p>

  <p>
    <img src="https://img.shields.io/badge/Manifest-V3-4285F4?style=flat-square&logo=googlechrome&logoColor=white" alt="Manifest V3" />
    <img src="https://img.shields.io/badge/License-All%20Rights%20Reserved-E53935?style=flat-square" alt="All Rights Reserved" />
    <a href="https://github.com/NetForgeDev/AiStudioPro/releases/latest">
      <img src="https://img.shields.io/badge/Download-Latest%20Release-8AB4F8?style=flat-square" alt="Latest Release" />
    </a>
  </p>

  <p><strong>English</strong> · <a href="README.fa.md">فارسی (Persian)</a></p>
</div>

---

## ✨ Key Features

### 🌐 Bilingual UI & Targeted Persian Typography
* **Bilingual Interface (`EN` / `FA`):** English by default with instant one-click switching to Persian (`RTL`) in both the popup and advanced settings modal, using a crisp Persian UI font stack.
* **System Font Picker & Custom Upload:** Choose any installed OS font (e.g. `Vazirmatn`, `IRANSans`, `Dana`) or upload `.woff2` / `.ttf` / `.otf` font files directly.
* **Strictly Scoped:** Applies ONLY to chat messages, prompt composer / inline edit boxes, top chat title, History page, and the floating `RECENT` history menu.
* **Preserves Code & UI:** Never overrides Markdown code blocks, inline code, Material/Google Symbols icons, or emojis. Optionally keeps `Google Sans / Inter` for Latin text.

### ↔️ Smart BiDi / Persian RTL
* **Ratio-Based Detection:** Detects Persian/Arabic script ratio per paragraph so Persian sentences starting with English words (like `API` or `Google`) still align RTL properly.
* **Leaves English Untouched:** English and other LTR texts remain completely untouched.
* **Inline Code Isolation:** Keeps inline `` `code` `` snippets inside Persian sentences isolated and readable.

### 🧩 Markdown & Nested Code Repair
* **Auto-Render Long Raw Markdown:** Automatically re-renders long responses when AI Studio drops formatting and falls back to raw Markdown syntax.
* **Nested Markdown Fix (`README.md`):** Balances nested code fences (e.g. ` ```markdown ` containing ` ```bash `) so copyable code blocks stay unified instead of breaking into fragments, with a one-click **Unify Block** button when needed.

### ⚡ Long-Chat Performance, Navigation & Updates
* **Zero-Lag Inline Chat & Edit Composers:** Seamlessly replaces AI Studio's chat composer and in-chat message edit boxes (`ms-chat-turn textarea`) with event-isolated inputs so typing has zero delay while keeping the native UI intact.
* **Disable Live Token Counting While Typing:** Blocks live `CountTokens` network calls while typing and updates cleanly once after sending and once after the AI finishes replying.
* **Lightweight Code Streaming & Offscreen Hibernation:** Reduces CSS/paint CPU overhead while streaming long code and optionally hibernates far-offscreen turns via batched `content-visibility: hidden`.
* **GPU Saver Mode:** Stops infinite CSS glow/shimmer animations, disables expensive `backdrop-filter` blurs, and resets unnecessary GPU compositor layer promotions to cut idle & active GPU usage dramatically.
* **Auto-Collapse / Auto-Truncate (`Show more`):** Automatically collapses code blocks natively (`expand_less`) or shortens long code blocks & older messages (never shortening the latest AI reply).
* **Integrated Top Bar & Hover Controls:** Cleanly integrated `Pro`, `⚡` Fast Input toggle, chat `↑ / ↓`, bulk collapse/expand, and repair buttons in AI Studio's top bar, plus hover-only border-edge message controls.
* **Rate-Limit-Safe Update Checker:** Periodically checks GitHub Releases (12-hour cache + `ETag`) with an unobtrusive `Pro ↑` indicator and an `About` tab.

---

## 📦 Installation

### Option 1: Install from GitHub Releases (Recommended)
1. Download the latest `.zip` package from the [**Releases**](https://github.com/NetForgeDev/AiStudioPro/releases/latest) page and extract it.
2. Open Google Chrome and navigate to `chrome://extensions`.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the extracted folder (the folder containing `manifest.json`).

### Option 2: Clone from Source
```bash
git clone https://github.com/NetForgeDev/AiStudioPro.git
```
Then load the cloned folder via `chrome://extensions` → **Developer mode** → **Load unpacked**.

---

## 🛠️ Project Structure

```text
AiStudioPro/
├── manifest.json            # Chrome Extension Manifest V3 configuration
├── background.js            # System font enumeration & custom font CSS injector
├── shared/
│   ├── defaults.js          # Default settings & configuration schema
│   └── i18n.js              # Centralized EN/FA localization dictionary
├── content/
│   ├── page-bridge.js       # MAIN-world CountTokens shield (fetch/XHR)
│   ├── utils.js             # Storage sync, migration, helpers & toast
│   ├── bidi.js              # Smart Persian RTL detector & edit-box autosizer
│   ├── markdown.js          # Long & nested Markdown repair + jump controls
│   ├── performance.js       # Debounce shield, hibernation, collapse & truncate
│   ├── settings-ui.js       # Top header dock & in-page settings modal
│   ├── main.js              # Scoped MutationObserver & lifecycle orchestrator
│   └── styles.css           # Adaptive dark/light styles & typography rules
├── popup/                   # Extension toolbar popup UI
└── icons/                   # Custom original vector logo & extension icons
```

---

## 📄 License

**All Rights Reserved** — Copyright © 2026 [NetForgeDev](https://github.com/NetForgeDev). See the [LICENSE](LICENSE) file for full terms.

This extension is provided for **personal, non-commercial use only**. Redistribution, rebranding, or uploading modified or unmodified copies to the Chrome Web Store, Edge Add-ons, or any third-party marketplace without prior written permission from NetForgeDev is strictly prohibited. All icons and assets in `icons/` are original works created for this project.