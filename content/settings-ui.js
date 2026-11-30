(function (root) {
  "use strict";

  const AISPro = (root.__AISPro = root.__AISPro || {});
  let headerDockEl = null;
  let modalBackdrop = null;
  let cachedSystemFonts = [];
  let activeTab = "typography";
  let cachedUpdateInfo = null;
  let ignoredUpdateVersion = "";
  let updateCheckStarted = false;

  const CURRENT_VERSION =
    (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.getManifest
      ? chrome.runtime.getManifest().version
      : "") || "1.2.0";

  function isUpdateAvailable() {
    return Boolean(
      cachedUpdateInfo &&
        cachedUpdateInfo.hasUpdate &&
        cachedUpdateInfo.latestVersion &&
        cachedUpdateInfo.latestVersion !== ignoredUpdateVersion
    );
  }

  async function initUpdateState() {
    if (updateCheckStarted) return;
    updateCheckStarted = true;
    try {
      const local = await chrome.storage.local.get(["aisUpdateInfo", "aisIgnoredUpdateVersion"]);
      if (local.aisUpdateInfo) cachedUpdateInfo = local.aisUpdateInfo;
      if (local.aisIgnoredUpdateVersion) ignoredUpdateVersion = local.aisIgnoredUpdateVersion;
      syncHeaderDock();

      const res = await chrome.runtime.sendMessage({ type: "GET_UPDATE_STATUS" });
      if (res && res.ok && res.info) {
        cachedUpdateInfo = res.info;
        syncHeaderDock();
      }
    } catch (_) {}
  }

  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes.aisUpdateInfo) {
        cachedUpdateInfo = changes.aisUpdateInfo.newValue || null;
        syncHeaderDock();
      }
      if (changes.aisIgnoredUpdateVersion) {
        ignoredUpdateVersion = changes.aisIgnoredUpdateVersion.newValue || "";
        syncHeaderDock();
      }
    });
  }

  async function fetchSystemFonts() {
    if (cachedSystemFonts.length > 0) return cachedSystemFonts;
    try {
      const res = await chrome.runtime.sendMessage({ type: "GET_SYSTEM_FONTS" });
      if (res && res.ok && Array.isArray(res.fonts)) {
        cachedSystemFonts = res.fonts;
        return cachedSystemFonts;
      }
    } catch (_) {}
    return [
      { fontId: "Vazirmatn", displayName: "Vazirmatn", isPersianLikely: true },
      { fontId: "IRANSans", displayName: "IRANSans", isPersianLikely: true },
      { fontId: "Tahoma", displayName: "Tahoma", isPersianLikely: true },
      { fontId: "Segoe UI", displayName: "Segoe UI", isPersianLikely: false }
    ];
  }

  function makeToggle(id, checked) {
    return `
      <label class="ais-switch">
        <input type="checkbox" id="${id}" ${checked ? "checked" : ""}>
        <span class="ais-slider"></span>
      </label>
    `;
  }

  function renderTabContent(tab, s) {
    if (tab === "typography") {
      const currentFont = s.customFontName || s.fontFamily || "Vazirmatn";
      return `
        <div class="ais-card">
          <div class="ais-card-title">General &amp; Persian Typography</div>
          <div class="ais-row">
            <div class="ais-row-label">
              <strong>Enable AI Studio Pro</strong>
              <small>Master switch for fonts, smart RTL, Markdown repair &amp; speed optimization</small>
            </div>
            ${makeToggle("ais-opt-enabled", s.enabled)}
          </div>
          <div class="ais-row">
            <div class="ais-row-label">
              <strong>Apply Font to Prompt Input</strong>
              <small>Applies selected font to prompt composer and edit boxes (never code or icons)</small>
            </div>
            ${makeToggle("ais-opt-font-input", s.applyFontToInput)}
          </div>
          <div class="ais-row">
            <div class="ais-row-label">
              <strong>Apply Font to Chat Title &amp; History</strong>
              <small>Applies font &amp; smart RTL to top title, History page, and RECENT popover</small>
            </div>
            ${makeToggle("ais-opt-font-ui-text", s.applyFontToTitlesAndHistory !== false)}
          </div>
          <div class="ais-row">
            <div class="ais-row-label">
              <strong>Keep Default Font for Latin Text</strong>
              <small>English stays Google Sans/Inter while Persian uses your chosen font</small>
            </div>
            ${makeToggle("ais-opt-keep-latin", s.keepLatinDefault)}
          </div>
        </div>

        <div class="ais-card">
          <div class="ais-card-title">System Font Picker (${AISPro.escapeHtml(currentFont)})</div>
          <input type="text" id="ais-font-search" class="ais-input" placeholder="Search system fonts (e.g. Vazirmatn, IRANSans, Dana...)">
          <div id="ais-font-list" class="ais-font-list">Loading system fonts...</div>
          <div class="ais-row" style="margin-top:4px;">
            <div class="ais-row-label">
              <strong>Upload Custom Font File (.woff2 / .ttf)</strong>
              <small>${s.customFontName ? "Active custom font: " + AISPro.escapeHtml(s.customFontName) : "Optional — for fonts not installed on your system"}</small>
            </div>
            <div style="display:flex; gap:6px;">
              <label class="ais-btn" style="cursor:pointer;">
                Choose File
                <input type="file" id="ais-font-upload" accept=".woff2,.woff,.ttf,.otf" style="display:none;">
              </label>
              ${s.customFontName ? `<button type="button" id="ais-clear-custom-font" class="ais-btn">Remove</button>` : ""}
            </div>
          </div>
        </div>

        <div class="ais-card">
          <div class="ais-card-title">Size, Line Height &amp; Live Preview</div>
          <div class="ais-row">
            <div class="ais-row-label">
              <strong>Chat Font Size: <span id="ais-val-fontsize">${s.fontSize}px</span></strong>
            </div>
            <input type="range" id="ais-opt-fontsize" min="12" max="22" step="1" value="${s.fontSize}">
          </div>
          <div class="ais-row">
            <div class="ais-row-label">
              <strong>Line Height: <span id="ais-val-lineheight">${s.lineHeight}</span></strong>
            </div>
            <input type="range" id="ais-opt-lineheight" min="1.3" max="2.3" step="0.05" value="${s.lineHeight}">
          </div>
          <div id="ais-live-preview" class="ais-preview-box" dir="rtl" style="font-family: var(--ais-font-stack); font-size: ${s.fontSize}px; line-height: ${s.lineHeight};">
            این یک متن نمونه فارسی است با کلمات انگلیسی مثل <span dir="ltr">Google AI Studio</span> و کد <code>const x = 42;</code> برای بررسی خوانایی فونت شما.
          </div>
        </div>
      `;
    }

    if (tab === "bidi") {
      return `
        <div class="ais-card">
          <div class="ais-card-title">Smart BiDi (Persian RTL Detection)</div>
          <div class="ais-row">
            <div class="ais-row-label">
              <strong>Auto-Detect Persian &amp; Apply RTL</strong>
              <small>Applies RTL only to Persian text; English and other LTR texts remain untouched</small>
            </div>
            ${makeToggle("ais-opt-bidi", s.smartBidi)}
          </div>
          <div class="ais-row">
            <div class="ais-row-label">
              <strong>Auto-Direction While Typing Prompt</strong>
              <small>Switches prompt &amp; edit boxes to RTL when typing Persian, untouched for English</small>
            </div>
            ${makeToggle("ais-opt-bidi-input", s.bidiInput)}
          </div>
          <div class="ais-row">
            <div class="ais-row-label">
              <strong>Persian Detection Threshold: <span id="ais-val-bidithresh">${Math.round((s.bidiThreshold || 0.22) * 100)}%</span></strong>
              <small>Minimum percentage of Persian characters needed to treat a block as RTL</small>
            </div>
            <input type="range" id="ais-opt-bidithresh" min="0.1" max="0.5" step="0.02" value="${s.bidiThreshold || 0.22}">
          </div>
        </div>
      `;
    }

    if (tab === "markdown") {
      return `
        <div class="ais-card">
          <div class="ais-card-title">Markdown Repair &amp; Navigation</div>
          <div class="ais-row">
            <div class="ais-row-label">
              <strong>Auto-Render Long Raw Markdown</strong>
              <small>Re-renders long AI replies when AI Studio stops parsing and shows raw syntax</small>
            </div>
            ${makeToggle("ais-opt-fix-raw", s.fixRawMarkdown)}
          </div>
          <div class="ais-row">
            <div class="ais-row-label">
              <strong>Auto-Fix Nested Markdown Blocks (README)</strong>
              <small>Prevents copyable markdown blocks from splitting when containing inner \`\`\` fences</small>
            </div>
            ${makeToggle("ais-opt-fix-nested", s.fixNestedMarkdown)}
          </div>
          <div class="ais-row">
            <div class="ais-row-label">
              <strong>Show Manual "Unify Block" Button</strong>
              <small>Lets you merge split nested markdown fragments in one click</small>
            </div>
            ${makeToggle("ais-opt-manual-merge", s.showManualMergeBtn)}
          </div>
        </div>

        <div class="ais-card">
          <div class="ais-card-title">Quick Jump Controls</div>
          <div class="ais-row">
            <div class="ais-row-label">
              <strong>Show Code Block Top / Bottom Buttons</strong>
              <small>Adds ↑ / ↓ jump buttons inside every Markdown code block</small>
            </div>
            ${makeToggle("ais-opt-code-jump", s.showCodeJumpButtons !== false)}
          </div>
          <div class="ais-row">
            <div class="ais-row-label">
              <strong>Show Per-Message Controls (User &amp; AI)</strong>
              <small>Adds ↑ / ↓ jump and shorten (⊟) buttons to every User and AI message</small>
            </div>
            ${makeToggle("ais-opt-turn-controls", s.showTurnControls !== false)}
          </div>
          <div class="ais-row">
            <div class="ais-row-label">
              <strong>Show Chat Top / Bottom Buttons in Top Bar</strong>
              <small>Integrates ↑ / ↓ chat scroll buttons next to the Pro button in the top bar</small>
            </div>
            ${makeToggle("ais-opt-scroll-btns", s.showScrollButtons !== false)}
          </div>
          <div style="display:flex; justify-content:flex-end; margin-top:4px;">
            <button type="button" id="ais-btn-repair-now" class="ais-btn ais-btn-primary">Scan &amp; Repair Page Now</button>
          </div>
        </div>
      `;
    }

    if (tab === "performance") {
      return `
      <div class="ais-card">
        <div class="ais-card-title">Lag Reduction (Scroll, Streaming &amp; Typing)</div>
        <div class="ais-row">
          <div class="ais-row-label">
            <strong>Scroll &amp; Streaming Layout Isolation</strong>
            <small>Isolates turn/code layout calculations to eliminate scroll &amp; streaming stutter</small>
          </div>
          ${makeToggle("ais-opt-perf-scroll", s.perfScrollIsolation !== false)}
        </div>
        <div class="ais-row">
          <div class="ais-row-label">
            <strong>Prompt Keystroke Debounce Shield</strong>
            <small>Prevents Angular UI thrashing on every keystroke while typing</small>
          </div>
          ${makeToggle("ais-opt-perf-debounce", s.perfDebounceInput !== false)}
        </div>
        <div class="ais-row">
          <div class="ais-row-label">
            <strong>Disable Live Token Counting While Typing</strong>
            <small>Blocks live CountTokens network calls while typing; updates once after send &amp; reply</small>
          </div>
          ${makeToggle("ais-opt-perf-block-tokens", s.perfBlockLiveTokenCount !== false)}
        </div>
        <div class="ais-row">
          <div class="ais-row-label">
            <strong>Hibernate Offscreen Messages (Save GPU/RAM)</strong>
            <small>Unloads layout/paint of messages far offscreen and pre-wakes them as you scroll</small>
          </div>
          ${makeToggle("ais-opt-perf-hibernate", Boolean(s.perfHibernateOffscreen))}
        </div>
        <div class="ais-row">
          <div class="ais-row-label">
            <strong>Lightweight Code Streaming (Lower CPU)</strong>
            <small>Defers syntax token coloring on the active streaming code block until reply ends</small>
          </div>
          ${makeToggle("ais-opt-perf-lite-stream", s.perfLiteStream !== false)}
        </div>
        <div class="ais-row">
          <div class="ais-row-label">
            <strong>Inline Lag-Free Fast Input (Chat Only)</strong>
            <small>Replaces native prompt typing box inside chats with a zero-lag auto-growing input</small>
          </div>
          ${makeToggle("ais-opt-perf-fastinput", s.perfFastInputBox)}
        </div>
      </div>

      <div class="ais-card">
        <div class="ais-card-title">Auto-Collapse / Auto-Truncate ("Show more")</div>
        <div class="ais-row">
          <div class="ais-row-label">
            <strong>Long Markdown Code Blocks Mode</strong>
            <small>Collapse natively (expand_less) or truncate with a "Show more" button</small>
          </div>
          <select id="ais-opt-code-mode" class="ais-select">
            <option value="off" ${s.codeAutoMode === "off" ? "selected" : ""}>Off</option>
            <option value="collapse" ${s.codeAutoMode === "collapse" ? "selected" : ""}>Collapse (expand_less)</option>
            <option value="truncate" ${s.codeAutoMode === "truncate" ? "selected" : ""}>Shorten (Show more)</option>
          </select>
        </div>
        <div class="ais-row">
          <div class="ais-row-label">
            <strong>Code Block Line Threshold</strong>
          </div>
          <input type="number" id="ais-opt-code-lines" class="ais-input" style="width:74px;" min="5" max="500" value="${s.codeAutoLines || 45}">
        </div>
        <div class="ais-row">
          <div class="ais-row-label">
            <strong>Long Messages Mode (Older Turns)</strong>
            <small>Collapse older turns completely or shorten them with a "Show more" button</small>
          </div>
          <select id="ais-opt-turn-mode" class="ais-select">
            <option value="off" ${s.turnAutoMode === "off" ? "selected" : ""}>Off</option>
            <option value="collapse" ${s.turnAutoMode === "collapse" ? "selected" : ""}>Collapse Turn</option>
            <option value="truncate" ${s.turnAutoMode === "truncate" ? "selected" : ""}>Shorten (Show more)</option>
          </select>
        </div>
        <div class="ais-row">
          <div class="ais-row-label">
            <strong>Message Line Threshold / Keep Recent Turns</strong>
          </div>
          <div style="display:flex; gap:6px; align-items:center;">
            <input type="number" id="ais-opt-turn-lines" class="ais-input" style="width:68px;" min="6" max="500" value="${s.turnAutoLines || 24}" title="Min lines">
            <input type="number" id="ais-opt-keeprecent" class="ais-input" style="width:68px;" min="1" max="30" value="${s.perfKeepRecentTurns || 4}" title="Recent turns to keep expanded">
          </div>
        </div>
      </div>

      <div class="ais-card">
        <div class="ais-card-title">Bulk Actions &amp; Top Bar</div>
        <div class="ais-row">
          <div class="ais-row-label">
            <strong>Show "Pro" Button in Top Bar</strong>
          </div>
          ${makeToggle("ais-opt-header-btn", s.showHeaderButtons !== false)}
        </div>
        <div class="ais-bulk-grid">
          <button type="button" id="ais-btn-collapse-code" class="ais-btn">Collapse All Code</button>
          <button type="button" id="ais-btn-expand-code" class="ais-btn">Expand All Code</button>
          <button type="button" id="ais-btn-collapse-turns" class="ais-btn">Shorten All Messages</button>
          <button type="button" id="ais-btn-expand-turns" class="ais-btn">Expand All Messages</button>
        </div>
        <div class="ais-bulk-footer">
          <div style="display:flex; align-items:center; gap:8px;">
            <span class="ais-version-pill">v${AISPro.escapeHtml(CURRENT_VERSION)}</span>
            <button type="button" id="ais-btn-check-updates" class="ais-btn">Check for Updates</button>
          </div>
          <button type="button" id="ais-btn-reset" class="ais-btn">Reset Defaults</button>
        </div>
      </div>
    `;
    }

    const lastChecked =
      cachedUpdateInfo && cachedUpdateInfo.checkedAt
        ? new Date(cachedUpdateInfo.checkedAt).toLocaleString()
        : "Not checked yet";
    const updateStatusText = isUpdateAvailable()
      ? `Update available: v${cachedUpdateInfo.latestVersion}`
      : `Up to date (v${CURRENT_VERSION})`;

    return `
      <div class="ais-card">
        <div class="ais-card-title">About AiStudioPro</div>
        <div class="ais-row">
          <div class="ais-row-label">
            <strong>AiStudioPro v${AISPro.escapeHtml(CURRENT_VERSION)}</strong>
            <small>${AISPro.escapeHtml(updateStatusText)} • Last checked: ${AISPro.escapeHtml(lastChecked)}</small>
          </div>
          <button type="button" id="ais-btn-about-check-updates" class="ais-btn ais-btn-primary">Check for Updates</button>
        </div>
        <div class="ais-row">
          <div class="ais-row-label">
            <strong>Author &amp; License</strong>
            <small>Developed by NetForgeDev • Released under the MIT License</small>
          </div>
          <a href="https://github.com/NetForgeDev" target="_blank" rel="noopener noreferrer" class="ais-btn" style="text-decoration:none; display:inline-flex; align-items:center; gap:6px;">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.3 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61-.546-1.387-1.333-1.756-1.333-1.756-1.09-.745.083-.73.083-.73 1.205.085 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 21.795 24 17.295 24 12c0-6.63-5.37-12-12-12z"/></svg>
            <span>NetForgeDev</span>
          </a>
        </div>
      </div>

      <div class="ais-card">
        <div class="ais-card-title">Key Capabilities</div>
        <ul class="ais-about-list">
          <li>Custom Persian system fonts &amp; file uploads scoped cleanly away from code, emojis, and UI icons.</li>
          <li>Smart ratio-based Persian RTL detection leaving English and LTR text untouched.</li>
          <li>Long raw Markdown recovery &amp; nested Markdown code-block fence unification.</li>
          <li>Zero-lag inline chat &amp; edit composers, live CountTokens shield, and offscreen turn hibernation.</li>
          <li>Top-bar quick actions, per-message controls, and native-style code collapse / truncation.</li>
        </ul>
      </div>

      <div class="ais-card">
        <div class="ais-card-title">Project Links</div>
        <div class="ais-about-links">
          <a href="https://github.com/NetForgeDev/AiStudioPro" target="_blank" rel="noopener noreferrer" class="ais-btn">GitHub Repository</a>
          <a href="https://github.com/NetForgeDev/AiStudioPro/releases" target="_blank" rel="noopener noreferrer" class="ais-btn">Releases &amp; Downloads</a>
          <a href="https://github.com/NetForgeDev/AiStudioPro/issues" target="_blank" rel="noopener noreferrer" class="ais-btn">Report a Bug</a>
        </div>
      </div>
    `;
  }

  async function populateFontList(filterText = "") {
    const listEl = document.getElementById("ais-font-list");
    if (!listEl) return;

    const fonts = await fetchSystemFonts();
    const q = filterText.trim().toLowerCase();
    const current = AISPro.settings.fontFamily || "";

    const filtered = q
      ? fonts.filter((f) => f.displayName.toLowerCase().includes(q) || f.fontId.toLowerCase().includes(q))
      : fonts;

    if (filtered.length === 0) {
      listEl.innerHTML = `<div style="padding:12px; text-align:center; color:#9aa0a6; font-size:12px;">No matching fonts found.</div>`;
      return;
    }

    listEl.innerHTML = filtered
      .slice(0, 120)
      .map((f) => {
        const selected = f.fontId === current || f.displayName === current;
        const badge = f.isPersianLikely ? `<span style="font-size:10px; color:#8ab4f8;">Persian</span>` : "";
        return `
          <div class="ais-font-item ${selected ? "selected" : ""}" data-font="${AISPro.escapeHtml(f.fontId)}">
            <span style="font-family: '${AISPro.escapeHtml(f.fontId)}', sans-serif;">${AISPro.escapeHtml(f.displayName)} — نمونه فارسی</span>
            ${badge}
          </div>
        `;
      })
      .join("");
  }

  function bindTabEvents(tab) {
    const bindCheck = (id, key) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("change", () => AISPro.saveSettings({ [key]: el.checked }));
    };

    if (tab === "typography") {
      bindCheck("ais-opt-enabled", "enabled");
      bindCheck("ais-opt-font-input", "applyFontToInput");
      bindCheck("ais-opt-font-ui-text", "applyFontToTitlesAndHistory");
      bindCheck("ais-opt-keep-latin", "keepLatinDefault");

      const searchEl = document.getElementById("ais-font-search");
      if (searchEl) {
        searchEl.addEventListener("input", AISPro.debounce(() => populateFontList(searchEl.value), 120));
      }

      const listEl = document.getElementById("ais-font-list");
      if (listEl) {
        listEl.addEventListener("click", async (e) => {
          const item = e.target.closest(".ais-font-item");
          if (!item) return;
          const fontId = item.getAttribute("data-font");
          await AISPro.saveSettings({ fontFamily: fontId, customFontName: "", customFontDataUrl: "" });
          chrome.runtime.sendMessage({ type: "INJECT_CUSTOM_FONT", fontName: "", dataUrl: "" }).catch(() => {});
          populateFontList(searchEl ? searchEl.value : "");
          AISPro.showToast(`Font set to ${fontId}.`);
        });
      }

      const uploadEl = document.getElementById("ais-font-upload");
      if (uploadEl) {
        uploadEl.addEventListener("change", () => {
          const file = uploadEl.files && uploadEl.files[0];
          if (!file) return;
          if (file.size > 3 * 1024 * 1024) {
            AISPro.showToast("Font file size must be under 3 MB.");
            return;
          }
          const reader = new FileReader();
          reader.onload = async () => {
            const fontName = "AISCustom_" + file.name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]/g, "");
            const dataUrl = String(reader.result || "");
            await AISPro.saveSettings({ customFontName: fontName, customFontDataUrl: dataUrl });
            await chrome.runtime.sendMessage({ type: "INJECT_CUSTOM_FONT", fontName, dataUrl }).catch(() => {});
            renderModalBody();
            AISPro.showToast("Custom font loaded successfully.");
          };
          reader.readAsDataURL(file);
        });
      }

      const clearBtn = document.getElementById("ais-clear-custom-font");
      if (clearBtn) {
        clearBtn.addEventListener("click", async () => {
          await AISPro.saveSettings({ customFontName: "", customFontDataUrl: "" });
          await chrome.runtime.sendMessage({ type: "INJECT_CUSTOM_FONT", fontName: "", dataUrl: "" }).catch(() => {});
          renderModalBody();
        });
      }

      const fsEl = document.getElementById("ais-opt-fontsize");
      const fsVal = document.getElementById("ais-val-fontsize");
      if (fsEl) {
        fsEl.addEventListener("input", () => {
          if (fsVal) fsVal.textContent = fsEl.value + "px";
          const prev = document.getElementById("ais-live-preview");
          if (prev) prev.style.fontSize = fsEl.value + "px";
          AISPro.saveSettings({ fontSize: Number(fsEl.value) });
        });
      }

      const lhEl = document.getElementById("ais-opt-lineheight");
      const lhVal = document.getElementById("ais-val-lineheight");
      if (lhEl) {
        lhEl.addEventListener("input", () => {
          if (lhVal) lhVal.textContent = lhEl.value;
          const prev = document.getElementById("ais-live-preview");
          if (prev) prev.style.lineHeight = lhEl.value;
          AISPro.saveSettings({ lineHeight: Number(lhEl.value) });
        });
      }

      populateFontList("");
    } else if (tab === "bidi") {
      bindCheck("ais-opt-bidi", "smartBidi");
      bindCheck("ais-opt-bidi-input", "bidiInput");
      const thEl = document.getElementById("ais-opt-bidithresh");
      const thVal = document.getElementById("ais-val-bidithresh");
      if (thEl) {
        thEl.addEventListener("input", () => {
          if (thVal) thVal.textContent = Math.round(Number(thEl.value) * 100) + "%";
          AISPro.saveSettings({ bidiThreshold: Number(thEl.value) });
        });
      }
    } else if (tab === "markdown") {
      bindCheck("ais-opt-fix-raw", "fixRawMarkdown");
      bindCheck("ais-opt-fix-nested", "fixNestedMarkdown");
      bindCheck("ais-opt-manual-merge", "showManualMergeBtn");
      bindCheck("ais-opt-code-jump", "showCodeJumpButtons");
      bindCheck("ais-opt-turn-controls", "showTurnControls");
      bindCheck("ais-opt-scroll-btns", "showScrollButtons");
      const repairBtn = document.getElementById("ais-btn-repair-now");
      if (repairBtn) {
        repairBtn.addEventListener("click", () => {
          if (AISPro.Markdown) AISPro.Markdown.processRoot(document);
          if (AISPro.Bidi) AISPro.Bidi.processRoot(document);
          AISPro.showToast("Page scanned and repaired.");
        });
      }
    } else if (tab === "performance") {
      bindCheck("ais-opt-perf-scroll", "perfScrollIsolation");
      bindCheck("ais-opt-perf-debounce", "perfDebounceInput");
      bindCheck("ais-opt-perf-block-tokens", "perfBlockLiveTokenCount");
      bindCheck("ais-opt-perf-hibernate", "perfHibernateOffscreen");
      bindCheck("ais-opt-perf-lite-stream", "perfLiteStream");
      bindCheck("ais-opt-perf-fastinput", "perfFastInputBox");
      bindCheck("ais-opt-header-btn", "showHeaderButtons");

      const codeModeEl = document.getElementById("ais-opt-code-mode");
      if (codeModeEl) {
        codeModeEl.addEventListener("change", () => AISPro.saveSettings({ codeAutoMode: codeModeEl.value }));
      }
      const codeLinesEl = document.getElementById("ais-opt-code-lines");
      if (codeLinesEl) {
        codeLinesEl.addEventListener("change", () => {
          AISPro.saveSettings({ codeAutoLines: Math.max(5, Number(codeLinesEl.value) || 45) });
        });
      }
      const turnModeEl = document.getElementById("ais-opt-turn-mode");
      if (turnModeEl) {
        turnModeEl.addEventListener("change", () => AISPro.saveSettings({ turnAutoMode: turnModeEl.value }));
      }
      const turnLinesEl = document.getElementById("ais-opt-turn-lines");
      if (turnLinesEl) {
        turnLinesEl.addEventListener("change", () => {
          AISPro.saveSettings({ turnAutoLines: Math.max(6, Number(turnLinesEl.value) || 24) });
        });
      }
      const keepEl = document.getElementById("ais-opt-keeprecent");
      if (keepEl) {
        keepEl.addEventListener("change", () => {
          AISPro.saveSettings({ perfKeepRecentTurns: Math.max(1, Number(keepEl.value) || 4) });
        });
      }

      document.getElementById("ais-btn-collapse-code")?.addEventListener("click", () => {
        AISPro.Performance?.collapseAllCode();
        AISPro.showToast("All code blocks collapsed.");
      });
      document.getElementById("ais-btn-expand-code")?.addEventListener("click", () => {
        AISPro.Performance?.expandAllCode();
        AISPro.showToast("All code blocks expanded.");
      });
      document.getElementById("ais-btn-collapse-turns")?.addEventListener("click", () => {
        AISPro.Performance?.collapseAllTurns();
        AISPro.showToast("All messages shortened.");
      });
      document.getElementById("ais-btn-expand-turns")?.addEventListener("click", () => {
        AISPro.Performance?.expandAllTurns();
        AISPro.showToast("All messages expanded.");
      });
      document.getElementById("ais-btn-check-updates")?.addEventListener("click", async () => {
        const btn = document.getElementById("ais-btn-check-updates");
        if (btn) btn.textContent = "Checking...";
        try {
          const res = await chrome.runtime.sendMessage({ type: "CHECK_FOR_UPDATES" });
          if (res && res.info) {
            cachedUpdateInfo = res.info;
            ignoredUpdateVersion = "";
            await chrome.storage.local.set({ aisIgnoredUpdateVersion: "" });
            syncHeaderDock();
            renderModalBody();
            if (res.throttled) {
              AISPro.showToast("Checked recently — showing cached status.");
            } else if (res.info.hasUpdate) {
              AISPro.showToast(`Update available: v${res.info.latestVersion}`);
            } else {
              AISPro.showToast(`You are up to date (v${CURRENT_VERSION}).`);
            }
          } else {
            AISPro.showToast("Could not reach GitHub right now.");
          }
        } catch (_) {
          AISPro.showToast("Update check failed.");
        }
      });

      document.getElementById("ais-btn-reset")?.addEventListener("click", async () => {
        await AISPro.resetSettings();
        renderModalBody();
        AISPro.showToast("Settings reset to defaults.");
      });
    } else if (tab === "about") {
      document.getElementById("ais-btn-about-check-updates")?.addEventListener("click", async () => {
        const btn = document.getElementById("ais-btn-about-check-updates");
        if (btn) btn.textContent = "Checking...";
        try {
          const res = await chrome.runtime.sendMessage({ type: "CHECK_FOR_UPDATES" });
          if (res && res.info) {
            cachedUpdateInfo = res.info;
            ignoredUpdateVersion = "";
            await chrome.storage.local.set({ aisIgnoredUpdateVersion: "" });
            syncHeaderDock();
            renderModalBody();
            if (res.throttled) {
              AISPro.showToast("Checked recently — showing cached status.");
            } else if (res.info.hasUpdate) {
              AISPro.showToast(`Update available: v${res.info.latestVersion}`);
            } else {
              AISPro.showToast(`You are up to date (v${CURRENT_VERSION}).`);
            }
          } else {
            AISPro.showToast("Could not reach GitHub right now.");
          }
        } catch (_) {
          AISPro.showToast("Update check failed.");
        }
      });
    }
  }

  function renderUpdateBannerHtml() {
    if (!isUpdateAvailable()) return "";
    const info = cachedUpdateInfo;
    const notes = AISPro.escapeHtml(info.releaseNotes || "New improvements and bug fixes available on GitHub.");
    const url = AISPro.escapeHtml(info.releaseUrl || "https://github.com/NetForgeDev/AiStudioPro/releases/latest");
    return `
      <div class="ais-update-banner" dir="ltr">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px;">
          <strong style="font-size:13px; color:#fbbc04;">New Update Available: v${AISPro.escapeHtml(info.latestVersion)} (Current: v${AISPro.escapeHtml(CURRENT_VERSION)})</strong>
          <button type="button" id="ais-btn-dismiss-update" class="ais-btn" style="padding:3px 9px; font-size:11px;">Ignore</button>
        </div>
        <pre class="ais-update-notes">${notes}</pre>
        <div style="display:flex; justify-content:flex-end; gap:8px;">
          <a href="${url}" target="_blank" rel="noopener noreferrer" class="ais-btn ais-btn-primary" style="text-decoration:none;">Download on GitHub</a>
        </div>
      </div>
    `;
  }

  function renderModalBody() {
    if (!modalBackdrop) return;
    const contentEl = modalBackdrop.querySelector(".ais-modal-content");
    if (!contentEl) return;
    contentEl.innerHTML = renderUpdateBannerHtml() + renderTabContent(activeTab, AISPro.settings);
    document.getElementById("ais-btn-dismiss-update")?.addEventListener("click", async () => {
      if (cachedUpdateInfo && cachedUpdateInfo.latestVersion) {
        ignoredUpdateVersion = cachedUpdateInfo.latestVersion;
        await chrome.storage.local.set({ aisIgnoredUpdateVersion: ignoredUpdateVersion });
        syncHeaderDock();
        renderModalBody();
      }
    });
    bindTabEvents(activeTab);
  }

  function findChatScrollContainer() {
    const sampleTurn = document.querySelector("ms-chat-turn") || document.querySelector("ms-chat-session");
    let el = sampleTurn ? sampleTurn.parentElement : null;
    while (el && el !== document.body && el !== document.documentElement) {
      const cs = getComputedStyle(el);
      if (
        (cs.overflowY === "auto" || cs.overflowY === "scroll" || cs.overflowY === "overlay") &&
        el.scrollHeight > el.clientHeight + 20
      ) {
        return el;
      }
      el = el.parentElement;
    }
    return document.scrollingElement || document.documentElement;
  }

  function scrollChatTo(edge) {
    const scroller = findChatScrollContainer();
    const turns = document.querySelectorAll("ms-chat-turn");
    if (scroller) {
      scroller.scrollTo({ top: edge === "top" ? 0 : scroller.scrollHeight, behavior: "smooth" });
    }
    if (turns.length > 0) {
      const targetTurn = edge === "top" ? turns[0] : turns[turns.length - 1];
      if (!scroller || scroller === document.documentElement || scroller.scrollHeight <= scroller.clientHeight + 20) {
        targetTurn.scrollIntoView({ behavior: "smooth", block: edge === "top" ? "start" : "end" });
      }
    }
  }

  function findTopToolbarInsertTarget() {
    const candidates = document.querySelectorAll(
      "ms-header-root span, ms-page-header span, ms-toolbar span, header span, [class*='header'] span, [class*='toolbar'] span"
    );
    let barRoot = null;
    for (let i = 0; i < candidates.length; i++) {
      const el = candidates[i];
      if (el.closest(".ais-header-dock")) continue;
      if (!/^\s*[\d,]+\s*tokens?\s*$/i.test(el.textContent || "")) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.top >= 0 && r.top < 100) {
        let p = el.parentElement;
        for (let d = 0; d < 5 && p && p !== document.body; d++) {
          if (
            p.getBoundingClientRect().width > 320 &&
            p.querySelectorAll("button:not(.ais-header-pro-btn):not(.ais-header-scroll-btn)").length >= 2
          ) {
            barRoot = p;
            break;
          }
          p = p.parentElement;
        }
        if (barRoot) break;
      }
    }

    if (!barRoot) {
      const btns = document.querySelectorAll(
        'ms-header-root button, ms-page-header button, ms-toolbar button, header button, [class*="toolbar"] button'
      );
      for (let i = 0; i < btns.length; i++) {
        const b = btns[i];
        if (b.closest(".ais-header-dock")) continue;
        const r = b.getBoundingClientRect();
        if (r.width > 0 && r.top >= 0 && r.top < 85 && r.left > window.innerWidth * 0.45) {
          barRoot = b.parentElement;
          break;
        }
      }
    }

    if (!barRoot || barRoot.closest(".ais-header-dock")) return null;

    const rightBtn = Array.from(barRoot.querySelectorAll("button")).find((b) => {
      if (b.closest(".ais-header-dock")) return false;
      const r = b.getBoundingClientRect();
      return r.width > 0 && r.left > window.innerWidth * 0.45;
    });
    if (rightBtn) {
      let child = rightBtn;
      while (child.parentElement && child.parentElement !== barRoot) {
        child = child.parentElement;
      }
      return { container: barRoot, beforeEl: child };
    }
    return { container: barRoot, beforeEl: null };
  }

  function updateHeaderProBadge() {
    if (!headerDockEl || !headerDockEl.isConnected) return;
    const proBtn = headerDockEl.querySelector(".ais-header-pro-btn");
    if (!proBtn) return;
    const hasUpd = isUpdateAvailable();
    proBtn.classList.toggle("has-update", hasUpd);
    const dot = proBtn.querySelector(".ais-fab-dot");
    if (dot) dot.classList.toggle("is-update", hasUpd);
    const label = proBtn.querySelector("span:last-child");
    if (label) label.textContent = hasUpd ? "Pro ↑" : "Pro";
    proBtn.title = hasUpd
      ? `AiStudioPro v${CURRENT_VERSION} — Update v${cachedUpdateInfo.latestVersion} available!`
      : `AiStudioPro v${CURRENT_VERSION} Settings`;
    proBtn.setAttribute("aria-label", proBtn.title);
  }

  function syncHeaderDock() {
    initUpdateState();
    queueMicrotask(updateHeaderProBadge);
    if (headerDockEl && !headerDockEl.isConnected) {
      headerDockEl = null;
    }

    const s = AISPro.settings;
    const hasChat = document.querySelector("ms-chat-turn") !== null;
    const showPro = s.showHeaderButtons !== false;
    const showScroll = Boolean(s.enabled && s.showScrollButtons !== false && hasChat);

    if (!showPro && !showScroll) {
      if (headerDockEl) {
        headerDockEl.remove();
        headerDockEl = null;
      }
      return;
    }

    const showQuickActions = Boolean(s.enabled && hasChat);
    const fastInputOn = Boolean(s.enabled && s.perfFastInputBox);
    const sig = `${showPro}:${showScroll}:${showQuickActions}:${fastInputOn}`;
    const renderHtml = (el) => {
      if (el.getAttribute("data-sig") === sig) return;
      el.setAttribute("data-sig", sig);
      el.innerHTML = `
        ${showPro ? `<button type="button" class="ais-header-pro-btn" title="AI Studio Pro Settings" aria-label="AI Studio Pro Settings"><span class="ais-fab-dot"></span><span>Pro</span></button>` : ""}
        ${showPro && (showScroll || showQuickActions) ? `<span class="ais-header-divider"></span>` : ""}
        ${s.enabled && hasChat ? `
          <button type="button" class="ais-header-scroll-btn ${fastInputOn ? "active" : ""}" data-cmd="toggle-fast-input" title="Toggle Lag-Free Fast Input" aria-label="Toggle Lag-Free Fast Input">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
          </button>
        ` : ""}
        ${showScroll ? `
          <button type="button" class="ais-header-scroll-btn" data-cmd="scroll-top" title="Scroll to Top of Chat" aria-label="Scroll to Top of Chat">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"></polyline></svg>
          </button>
          <button type="button" class="ais-header-scroll-btn" data-cmd="scroll-bottom" title="Scroll to Bottom of Chat" aria-label="Scroll to Bottom of Chat">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
        ` : ""}
        ${showScroll && showQuickActions ? `<span class="ais-header-divider"></span>` : ""}
        ${showQuickActions ? `
          <button type="button" class="ais-header-scroll-btn" data-cmd="collapse-code" title="Collapse All Code Blocks" aria-label="Collapse All Code Blocks">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 14 10 14 10 20"></polyline><polyline points="20 10 14 10 14 4"></polyline><line x1="14" y1="10" x2="21" y2="3"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>
          </button>
          <button type="button" class="ais-header-scroll-btn" data-cmd="expand-code" title="Expand All Code Blocks" aria-label="Expand All Code Blocks">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>
          </button>
          <span class="ais-header-divider"></span>
          <button type="button" class="ais-header-scroll-btn" data-cmd="collapse-turns" title="Shorten All Messages" aria-label="Shorten All Messages">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="6" x2="20" y2="6"></line><line x1="4" y1="12" x2="14" y2="12"></line><line x1="4" y1="18" x2="10" y2="18"></line></svg>
          </button>
          <button type="button" class="ais-header-scroll-btn" data-cmd="expand-turns" title="Expand All Messages" aria-label="Expand All Messages">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="6" x2="20" y2="6"></line><line x1="4" y1="12" x2="20" y2="12"></line><line x1="4" y1="18" x2="20" y2="18"></line></svg>
          </button>
          <span class="ais-header-divider"></span>
          <button type="button" class="ais-header-scroll-btn" data-cmd="repair" title="Scan & Repair Markdown" aria-label="Scan & Repair Markdown">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"></path></svg>
          </button>
        ` : ""}
      `;
    };

    if (headerDockEl && headerDockEl.isConnected) {
      renderHtml(headerDockEl);
      return;
    }

    const target = findTopToolbarInsertTarget();
    if (!target || !target.container || target.container.closest(".ais-header-dock")) {
      return;
    }

    const freshEl = document.createElement("div");
    freshEl.className = "ais-header-dock";
    freshEl.addEventListener("click", (e) => {
      if (e.target.closest(".ais-header-pro-btn")) {
        e.preventDefault();
        e.stopPropagation();
        AISPro.SettingsUI.open();
        return;
      }
      const btn = e.target.closest(".ais-header-scroll-btn");
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      const cmd = btn.getAttribute("data-cmd");
      if (cmd === "scroll-top") scrollChatTo("top");
      else if (cmd === "scroll-bottom") scrollChatTo("bottom");
      else if (cmd === "collapse-code") {
        AISPro.Performance?.collapseAllCode();
        AISPro.showToast("All code blocks collapsed.");
      } else if (cmd === "expand-code") {
        AISPro.Performance?.expandAllCode();
        AISPro.showToast("All code blocks expanded.");
      } else if (cmd === "collapse-turns") {
        AISPro.Performance?.collapseAllTurns();
        AISPro.showToast("All messages shortened.");
      } else if (cmd === "expand-turns") {
        AISPro.Performance?.expandAllTurns();
        AISPro.showToast("All messages expanded.");
      } else if (cmd === "toggle-fast-input") {
        const nextVal = !AISPro.settings.perfFastInputBox;
        AISPro.saveSettings({ perfFastInputBox: nextVal });
        AISPro.showToast(nextVal ? "Fast Input enabled." : "Fast Input disabled.");
      } else if (cmd === "repair") {
        AISPro.Markdown?.processRoot(document);
        AISPro.Bidi?.processRoot(document);
        AISPro.showToast("Page scanned and repaired.");
      }
    });
    renderHtml(freshEl);

    try {
      if (target.beforeEl && target.beforeEl.parentElement === target.container) {
        target.container.insertBefore(freshEl, target.beforeEl);
      } else {
        target.container.appendChild(freshEl);
      }
      headerDockEl = freshEl;
    } catch (_) {}
  }

  AISPro.SettingsUI = {
    syncHeaderDock,
    syncScrollDock: syncHeaderDock,
    syncFloatingTrigger: syncHeaderDock,

    open() {
      if (modalBackdrop && modalBackdrop.isConnected) return;
      modalBackdrop = document.createElement("div");
      modalBackdrop.className = "ais-modal-backdrop";
      modalBackdrop.innerHTML = `
        <div class="ais-modal" role="dialog" aria-label="AI Studio Pro Settings">
          <div class="ais-modal-header">
            <div class="ais-modal-title">
              <span>AiStudioPro</span>
              <span class="ais-version-pill ${isUpdateAvailable() ? "has-update" : ""}" title="Extension Version">v${AISPro.escapeHtml(CURRENT_VERSION)}${isUpdateAvailable() ? " • Update" : ""}</span>
              <span class="ais-modal-badge">Persian Fonts, Markdown &amp; Speed</span>
            </div>
            <div class="ais-modal-header-actions">
              <a class="ais-modal-icon-link" href="https://github.com/NetForgeDev" target="_blank" rel="noopener noreferrer" title="GitHub — NetForgeDev" aria-label="GitHub Profile">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.3 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61-.546-1.387-1.333-1.756-1.333-1.756-1.09-.745.083-.73.083-.73 1.205.085 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 21.795 24 17.295 24 12c0-6.63-5.37-12-12-12z"/></svg>
              </a>
              <button type="button" class="ais-modal-close" title="Close">✕</button>
            </div>
          </div>
          <div class="ais-modal-body">
            <nav class="ais-modal-nav">
              <button type="button" class="ais-nav-item ${activeTab === "typography" ? "active" : ""}" data-tab="typography">Typography &amp; Font</button>
              <button type="button" class="ais-nav-item ${activeTab === "bidi" ? "active" : ""}" data-tab="bidi">Smart BiDi / RTL</button>
              <button type="button" class="ais-nav-item ${activeTab === "markdown" ? "active" : ""}" data-tab="markdown">Markdown &amp; Nav</button>
              <button type="button" class="ais-nav-item ${activeTab === "performance" ? "active" : ""}" data-tab="performance">Speed &amp; Collapse</button>
              <button type="button" class="ais-nav-item ${activeTab === "about" ? "active" : ""}" data-tab="about">About</button>
            </nav>
            <div class="ais-modal-content"></div>
          </div>
        </div>
      `;

      modalBackdrop.addEventListener("click", (e) => {
        if (e.target === modalBackdrop || e.target.closest(".ais-modal-close")) {
          AISPro.SettingsUI.close();
          return;
        }
        const navBtn = e.target.closest(".ais-nav-item");
        if (navBtn) {
          activeTab = navBtn.getAttribute("data-tab") || "typography";
          modalBackdrop.querySelectorAll(".ais-nav-item").forEach((b) => {
            b.classList.toggle("active", b === navBtn);
          });
          renderModalBody();
        }
      });

      document.body.appendChild(modalBackdrop);
      renderModalBody();
    },

    close() {
      if (modalBackdrop) {
        modalBackdrop.remove();
        modalBackdrop = null;
      }
    }
  };
})(window);