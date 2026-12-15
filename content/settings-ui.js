(function (root) {
  "use strict";

  const AISPro = (root.__AISPro = root.__AISPro || {});
  const t = (k, v) => (root.__AIS_I18N ? root.__AIS_I18N.t(k, v, AISPro.settings.uiLanguage) : k);
  const getLang = () => (root.__AIS_I18N ? root.__AIS_I18N.getLang(AISPro.settings.uiLanguage) : "en");

  const GITHUB_SVG =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.3 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61-.546-1.387-1.333-1.756-1.333-1.756-1.09-.745.083-.73.083-.73 1.205.085 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 21.795 24 17.295 24 12c0-6.63-5.37-12-12-12z"/></svg>';

  const CURRENT_VERSION =
    (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.getManifest
      ? chrome.runtime.getManifest().version
      : "") || "1.6.0";

  let headerDockEl = null;
  let modalBackdrop = null;
  let cachedSystemFonts = [];
  let activeTab = "typography";
  let cachedUpdateInfo = null;
  let ignoredUpdateVersion = "";
  let updateCheckStarted = false;

  const normalizeFont = (name) => String(name || "").trim().toLowerCase();
  const getActiveFontLabel = (s) =>
    s.customFontName ? t("font_custom_prefix", { name: s.customFontName }) : s.fontFamily || "Vazirmatn";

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
      if (res && res.ok && Array.isArray(res.fonts) && res.fonts.length > 0) {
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

  // Schema-driven field definitions (eliminates repetitive HTML & binding boilerplate)
  const TAB_SCHEMAS = {
    typography: [
      {
        titleKey: "card_general_typo",
        fields: [
          {
            type: "select",
            id: "ais-opt-ui-lang",
            setting: "uiLanguage",
            titleKey: "opt_ui_lang",
            descKey: "opt_ui_lang_desc",
            options: [
              { value: "en", labelKey: "lang_en" },
              { value: "fa", labelKey: "lang_fa" }
            ]
          },
          { type: "toggle", id: "ais-opt-enabled", setting: "enabled", titleKey: "opt_enabled", descKey: "opt_enabled_desc" },
          { type: "toggle", id: "ais-opt-font-input", setting: "applyFontToInput", titleKey: "opt_font_input", descKey: "opt_font_input_desc" },
          { type: "toggle", id: "ais-opt-font-ui-text", setting: "applyFontToTitlesAndHistory", defaultVal: true, titleKey: "opt_font_ui_text", descKey: "opt_font_ui_text_desc" },
          { type: "toggle", id: "ais-opt-keep-latin", setting: "keepLatinDefault", titleKey: "opt_keep_latin", descKey: "opt_keep_latin_desc" }
        ]
      }
    ],
    bidi: [
      {
        titleKey: "card_bidi",
        fields: [
          { type: "toggle", id: "ais-opt-bidi", setting: "smartBidi", titleKey: "opt_bidi", descKey: "opt_bidi_desc" },
          { type: "toggle", id: "ais-opt-bidi-input", setting: "bidiInput", titleKey: "opt_bidi_input", descKey: "opt_bidi_input_desc" },
          {
            type: "range",
            id: "ais-opt-bidithresh",
            valId: "ais-val-bidithresh",
            setting: "bidiThreshold",
            titleKey: "opt_bidi_thresh",
            descKey: "opt_bidi_thresh_desc",
            min: 0.1,
            max: 0.5,
            step: 0.02,
            defaultVal: 0.22,
            format: (v) => `${Math.round(Number(v) * 100)}%`
          }
        ]
      }
    ],
    markdown: [
      {
        titleKey: "card_md_repair",
        fields: [
          { type: "toggle", id: "ais-opt-fix-raw", setting: "fixRawMarkdown", titleKey: "opt_fix_raw", descKey: "opt_fix_raw_desc" },
          { type: "toggle", id: "ais-opt-fix-nested", setting: "fixNestedMarkdown", titleKey: "opt_fix_nested", descKey: "opt_fix_nested_desc" },
          { type: "toggle", id: "ais-opt-manual-merge", setting: "showManualMergeBtn", titleKey: "opt_manual_merge", descKey: "opt_manual_merge_desc" }
        ]
      },
      {
        titleKey: "card_quick_nav",
        fields: [
          { type: "toggle", id: "ais-opt-code-jump", setting: "showCodeJumpButtons", defaultVal: true, titleKey: "opt_code_jump", descKey: "opt_code_jump_desc" },
          { type: "toggle", id: "ais-opt-turn-controls", setting: "showTurnControls", defaultVal: true, titleKey: "opt_turn_controls", descKey: "opt_turn_controls_desc" },
          { type: "toggle", id: "ais-opt-scroll-btns", setting: "showScrollButtons", defaultVal: true, titleKey: "opt_scroll_btns", descKey: "opt_scroll_btns_desc" }
        ],
        footerHtml: () => `<div style="display:flex; justify-content:flex-end; margin-top:4px;"><button type="button" id="ais-btn-repair-now" class="ais-btn ais-btn-primary">${AISPro.escapeHtml(t("btn_repair_now"))}</button></div>`
      }
    ],
    performance: [
      {
        titleKey: "card_lag",
        fields: [
          { type: "toggle", id: "ais-opt-perf-scroll", setting: "perfScrollIsolation", defaultVal: true, titleKey: "opt_perf_scroll", descKey: "opt_perf_scroll_desc" },
          { type: "toggle", id: "ais-opt-perf-debounce", setting: "perfDebounceInput", defaultVal: true, titleKey: "opt_perf_debounce", descKey: "opt_perf_debounce_desc" },
          { type: "toggle", id: "ais-opt-perf-block-tokens", setting: "perfBlockLiveTokenCount", defaultVal: true, titleKey: "opt_perf_block_tokens", descKey: "opt_perf_block_tokens_desc" },
          { type: "toggle", id: "ais-opt-perf-hibernate", setting: "perfHibernateOffscreen", defaultVal: false, titleKey: "opt_perf_hibernate", descKey: "opt_perf_hibernate_desc" },
          { type: "toggle", id: "ais-opt-perf-lite-stream", setting: "perfLiteStream", defaultVal: true, titleKey: "opt_perf_lite_stream", descKey: "opt_perf_lite_stream_desc" },
          { type: "toggle", id: "ais-opt-perf-fastinput", setting: "perfFastInputBox", titleKey: "opt_perf_fastinput", descKey: "opt_perf_fastinput_desc" }
        ]
      },
      {
        titleKey: "card_auto_fold",
        fields: [
          {
            type: "select",
            id: "ais-opt-code-mode",
            setting: "codeAutoMode",
            defaultVal: "truncate",
            titleKey: "opt_code_mode",
            descKey: "opt_code_mode_desc",
            options: [
              { value: "off", labelKey: "mode_off" },
              { value: "collapse", labelKey: "mode_collapse_code" },
              { value: "truncate", labelKey: "mode_truncate" }
            ]
          },
          { type: "number", id: "ais-opt-code-lines", setting: "codeAutoLines", defaultVal: 45, min: 5, max: 500, titleKey: "opt_code_lines" },
          {
            type: "select",
            id: "ais-opt-turn-mode",
            setting: "turnAutoMode",
            defaultVal: "off",
            titleKey: "opt_turn_mode",
            descKey: "opt_turn_mode_desc",
            options: [
              { value: "off", labelKey: "mode_off" },
              { value: "collapse", labelKey: "mode_collapse_turn" },
              { value: "truncate", labelKey: "mode_truncate" }
            ]
          }
        ],
        footerHtml: (s) => `
          <div class="ais-row">
            <div class="ais-row-label"><strong>${AISPro.escapeHtml(t("opt_turn_lines_keep"))}</strong></div>
            <div style="display:flex; gap:6px; align-items:center;">
              <input type="number" id="ais-opt-turn-lines" class="ais-input" style="width:68px;" min="6" max="500" value="${s.turnAutoLines || 24}">
              <input type="number" id="ais-opt-keeprecent" class="ais-input" style="width:68px;" min="1" max="30" value="${s.perfKeepRecentTurns || 4}">
            </div>
          </div>
        `
      },
      {
        titleKey: "card_bulk",
        fields: [
          { type: "toggle", id: "ais-opt-header-btn", setting: "showHeaderButtons", defaultVal: true, titleKey: "opt_header_btn" },
          { type: "toggle", id: "ais-opt-header-quick-actions", setting: "showHeaderQuickActions", defaultVal: true, titleKey: "opt_header_quick_actions", descKey: "opt_header_quick_actions_desc" }
        ],
        footerHtml: () => `
          <div class="ais-bulk-grid">
            <button type="button" id="ais-btn-collapse-code" class="ais-btn">${AISPro.escapeHtml(t("btn_collapse_code"))}</button>
            <button type="button" id="ais-btn-expand-code" class="ais-btn">${AISPro.escapeHtml(t("btn_expand_code"))}</button>
            <button type="button" id="ais-btn-collapse-turns" class="ais-btn">${AISPro.escapeHtml(t("btn_collapse_turns"))}</button>
            <button type="button" id="ais-btn-expand-turns" class="ais-btn">${AISPro.escapeHtml(t("btn_expand_turns"))}</button>
          </div>
        `
      }
    ]
  };

  function renderSchemaField(f, s) {
    const val = s[f.setting] !== undefined ? s[f.setting] : f.defaultVal;
    const desc = f.descKey ? `<small>${AISPro.escapeHtml(t(f.descKey))}</small>` : "";

    if (f.type === "toggle") {
      return `
        <div class="ais-row">
          <div class="ais-row-label"><strong>${AISPro.escapeHtml(t(f.titleKey))}</strong>${desc}</div>
          <label class="ais-switch"><input type="checkbox" id="${f.id}" ${val ? "checked" : ""}><span class="ais-slider"></span></label>
        </div>
      `;
    }
    if (f.type === "select") {
      const opts = f.options
        .map((o) => `<option value="${o.value}" ${val === o.value ? "selected" : ""}>${AISPro.escapeHtml(t(o.labelKey))}</option>`)
        .join("");
      return `
        <div class="ais-row">
          <div class="ais-row-label"><strong>${AISPro.escapeHtml(t(f.titleKey))}</strong>${desc}</div>
          <select id="${f.id}" class="ais-select">${opts}</select>
        </div>
      `;
    }
    if (f.type === "number") {
      return `
        <div class="ais-row">
          <div class="ais-row-label"><strong>${AISPro.escapeHtml(t(f.titleKey))}</strong>${desc}</div>
          <input type="number" id="${f.id}" class="ais-input" style="width:74px;" min="${f.min}" max="${f.max}" value="${val}">
        </div>
      `;
    }
    if (f.type === "range") {
      return `
        <div class="ais-row">
          <div class="ais-row-label"><strong>${AISPro.escapeHtml(t(f.titleKey))} <span id="${f.valId}">${f.format(val)}</span></strong>${desc}</div>
          <input type="range" id="${f.id}" min="${f.min}" max="${f.max}" step="${f.step}" value="${val}">
        </div>
      `;
    }
    return "";
  }

  function renderSchemaCards(tab, s) {
    const cards = TAB_SCHEMAS[tab] || [];
    return cards
      .map(
        (card) => `
          <div class="ais-card">
            <div class="ais-card-title">${AISPro.escapeHtml(t(card.titleKey))}</div>
            ${card.fields.map((f) => renderSchemaField(f, s)).join("")}
            ${card.footerHtml ? card.footerHtml(s) : ""}
          </div>
        `
      )
      .join("");
  }

  function renderUpdateBannerHtml() {
    if (!isUpdateAvailable()) return "";
    const info = cachedUpdateInfo;
    const notes = AISPro.escapeHtml(info.releaseNotes || t("update_default_notes"));
    const url = AISPro.escapeHtml(info.releaseUrl || "https://github.com/NetForgeDev/AiStudioPro/releases/latest");
    return `
      <div class="ais-update-banner">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px;">
          <strong style="font-size:13px; color:#fbbc04;">${AISPro.escapeHtml(t("update_banner_title", { latest: info.latestVersion, current: CURRENT_VERSION }))}</strong>
          <button type="button" id="ais-btn-dismiss-update" class="ais-btn" style="padding:3px 9px; font-size:11px;">${AISPro.escapeHtml(t("btn_ignore"))}</button>
        </div>
        <pre class="ais-update-notes" dir="ltr">${notes}</pre>
        <div style="display:flex; justify-content:flex-end; gap:8px;">
          <a href="${url}" target="_blank" rel="noopener noreferrer" class="ais-btn ais-btn-primary" style="text-decoration:none;">${AISPro.escapeHtml(t("btn_download_github"))}</a>
        </div>
      </div>
    `;
  }

  function renderTabContent(tab, s) {
    if (tab === "typography") {
      return (
        renderSchemaCards("typography", s) +
        `
        <div class="ais-card">
          <div class="ais-card-title" id="ais-font-picker-title">${AISPro.escapeHtml(t("card_font_picker", { font: getActiveFontLabel(s) }))}</div>
          <input type="text" id="ais-font-search" class="ais-input" placeholder="${AISPro.escapeHtml(t("font_search_ph"))}">
          <div id="ais-font-list" class="ais-font-list">${AISPro.escapeHtml(t("font_loading"))}</div>
          <div class="ais-row" style="margin-top:4px;">
            <div class="ais-row-label">
              <strong>${AISPro.escapeHtml(t("opt_upload_font"))}</strong>
              <small>${s.customFontName ? AISPro.escapeHtml(t("opt_upload_font_active", { name: s.customFontName })) : AISPro.escapeHtml(t("opt_upload_font_desc"))}</small>
            </div>
            <div style="display:flex; gap:6px;">
              <label class="ais-btn" style="cursor:pointer;">
                ${AISPro.escapeHtml(t("btn_choose_file"))}
                <input type="file" id="ais-font-upload" accept=".woff2,.woff,.ttf,.otf" style="display:none;">
              </label>
              ${s.customFontName ? `<button type="button" id="ais-clear-custom-font" class="ais-btn">${AISPro.escapeHtml(t("btn_remove"))}</button>` : ""}
            </div>
          </div>
        </div>

        <div class="ais-card">
          <div class="ais-card-title">${AISPro.escapeHtml(t("card_size_preview"))}</div>
          <div class="ais-row">
            <div class="ais-row-label"><strong>${AISPro.escapeHtml(t("opt_font_size"))} <span id="ais-val-fontsize">${s.fontSize}px</span></strong></div>
            <input type="range" id="ais-opt-fontsize" min="12" max="22" step="1" value="${s.fontSize}">
          </div>
          <div class="ais-row">
            <div class="ais-row-label"><strong>${AISPro.escapeHtml(t("opt_line_height"))} <span id="ais-val-lineheight">${s.lineHeight}</span></strong></div>
            <input type="range" id="ais-opt-lineheight" min="1.3" max="2.3" step="0.05" value="${s.lineHeight}">
          </div>
          <div id="ais-live-preview" class="ais-preview-box" dir="rtl" style="font-family: var(--ais-font-stack); font-size: ${s.fontSize}px; line-height: ${s.lineHeight};">
            ${t("live_preview_fa")}
          </div>
        </div>
      `
      );
    }

    if (TAB_SCHEMAS[tab]) {
      return renderSchemaCards(tab, s);
    }

    const lastChecked =
      cachedUpdateInfo && cachedUpdateInfo.checkedAt
        ? new Date(cachedUpdateInfo.checkedAt).toLocaleString()
        : t("not_checked_yet");
    const updateStatusText = isUpdateAvailable()
      ? t("update_avail_short", { ver: cachedUpdateInfo.latestVersion })
      : t("up_to_date", { ver: CURRENT_VERSION });

    return `
      <div class="ais-card">
        <div class="ais-card-title">${AISPro.escapeHtml(t("card_about"))}</div>
        <div class="ais-row">
          <div class="ais-row-label">
            <strong>AiStudioPro v${AISPro.escapeHtml(CURRENT_VERSION)}</strong>
            <small>${AISPro.escapeHtml(updateStatusText)} • ${AISPro.escapeHtml(t("last_checked", { time: lastChecked }))}</small>
          </div>
          <button type="button" id="ais-btn-about-check-updates" class="ais-btn ais-btn-primary">${AISPro.escapeHtml(t("btn_check_updates"))}</button>
        </div>
        <div class="ais-row">
          <div class="ais-row-label">
            <strong>${AISPro.escapeHtml(t("author_license"))}</strong>
            <small>${AISPro.escapeHtml(t("author_license_desc"))}</small>
          </div>
          <a href="https://github.com/NetForgeDev" target="_blank" rel="noopener noreferrer" class="ais-btn" style="text-decoration:none; display:inline-flex; align-items:center; gap:6px;">
            ${GITHUB_SVG}
            <span>NetForgeDev</span>
          </a>
        </div>
      </div>

      <div class="ais-card">
        <div class="ais-card-title">${AISPro.escapeHtml(t("card_capabilities"))}</div>
        <ul class="ais-about-list">
          <li>${AISPro.escapeHtml(t("cap_1"))}</li>
          <li>${AISPro.escapeHtml(t("cap_2"))}</li>
          <li>${AISPro.escapeHtml(t("cap_3"))}</li>
          <li>${AISPro.escapeHtml(t("cap_4"))}</li>
          <li>${AISPro.escapeHtml(t("cap_5"))}</li>
        </ul>
      </div>

      <div class="ais-card">
        <div class="ais-card-title">${AISPro.escapeHtml(t("card_links"))}</div>
        <div class="ais-row" style="flex-wrap:wrap;">
          <div class="ais-about-links">
            <a href="https://github.com/NetForgeDev/AiStudioPro" target="_blank" rel="noopener noreferrer" class="ais-btn">${AISPro.escapeHtml(t("link_repo"))}</a>
            <a href="https://github.com/NetForgeDev/AiStudioPro/releases" target="_blank" rel="noopener noreferrer" class="ais-btn">${AISPro.escapeHtml(t("link_releases"))}</a>
            <a href="https://github.com/NetForgeDev/AiStudioPro/issues" target="_blank" rel="noopener noreferrer" class="ais-btn">${AISPro.escapeHtml(t("link_bug"))}</a>
          </div>
          <button type="button" id="ais-btn-reset" class="ais-btn">${AISPro.escapeHtml(t("btn_reset"))}</button>
        </div>
      </div>
    `;
  }

  async function populateFontList(filterText = "") {
    const listEl = document.getElementById("ais-font-list");
    if (!listEl) return;

    const fonts = await fetchSystemFonts();
    const q = normalizeFont(filterText);
    const currentNorm = normalizeFont(AISPro.settings.customFontName ? "" : AISPro.settings.fontFamily || "");
    const isMatch = (f) =>
      currentNorm && (normalizeFont(f.fontId) === currentNorm || normalizeFont(f.displayName) === currentNorm);

    const filtered = q
      ? fonts.filter((f) => normalizeFont(f.displayName).includes(q) || normalizeFont(f.fontId).includes(q))
      : fonts;

    if (filtered.length === 0) {
      listEl.innerHTML = `<div style="padding:12px; text-align:center; color:#9aa0a6; font-size:12px;">${AISPro.escapeHtml(t("font_none"))}</div>`;
      return;
    }

    let ordered = filtered;
    if (!q && currentNorm) {
      const selectedItem = fonts.find(isMatch);
      if (selectedItem) ordered = [selectedItem, ...filtered.filter((f) => f !== selectedItem)];
    }

    listEl.innerHTML = ordered
      .slice(0, 150)
      .map((f) => {
        const selected = isMatch(f);
        const badge = selected
          ? `<span style="font-size:10px; color:#34a853; font-weight:600;">${AISPro.escapeHtml(t("font_active_badge"))}</span>`
          : f.isPersianLikely
            ? `<span style="font-size:10px; color:#8ab4f8;">${AISPro.escapeHtml(t("font_persian_badge"))}</span>`
            : "";
        return `
          <div class="ais-font-item ${selected ? "selected" : ""}" data-font="${AISPro.escapeHtml(f.fontId)}">
            <span style="font-family: '${AISPro.escapeHtml(f.fontId)}', sans-serif;">${AISPro.escapeHtml(f.displayName)} — ${AISPro.escapeHtml(t("font_sample_suffix"))}</span>
            ${badge}
          </div>
        `;
      })
      .join("");
  }

  async function runManualUpdateCheck(btn) {
    if (btn) btn.textContent = t("btn_checking");
    try {
      const res = await chrome.runtime.sendMessage({ type: "CHECK_FOR_UPDATES" });
      if (res && res.info) {
        cachedUpdateInfo = res.info;
        ignoredUpdateVersion = "";
        await chrome.storage.local.set({ aisIgnoredUpdateVersion: "" });
        syncHeaderDock();
        renderModalBody();
        if (res.throttled) AISPro.showToast(t("toast_update_throttled"));
        else if (res.info.hasUpdate) AISPro.showToast(t("toast_update_avail", { ver: res.info.latestVersion }));
        else AISPro.showToast(t("toast_up_to_date", { ver: CURRENT_VERSION }));
      } else {
        AISPro.showToast(t("toast_update_unreachable"));
      }
    } catch (_) {
      AISPro.showToast(t("toast_update_failed"));
    }
  }

  function bindSchemaEvents(tab) {
    const cards = TAB_SCHEMAS[tab] || [];
    for (const card of cards) {
      for (const f of card.fields) {
        const el = document.getElementById(f.id);
        if (!el) continue;
        if (f.type === "toggle") {
          el.addEventListener("change", () => AISPro.saveSettings({ [f.setting]: el.checked }));
        } else if (f.type === "select") {
          el.addEventListener("change", () => AISPro.saveSettings({ [f.setting]: el.value }));
        } else if (f.type === "number") {
          el.addEventListener("change", () => {
            AISPro.saveSettings({ [f.setting]: Math.max(f.min, Number(el.value) || f.defaultVal) });
          });
        } else if (f.type === "range") {
          el.addEventListener("input", () => {
            const label = document.getElementById(f.valId);
            if (label) label.textContent = f.format(el.value);
            AISPro.saveSettings({ [f.setting]: Number(el.value) });
          });
        }
      }
    }
  }

  function bindTabEvents(tab) {
    bindSchemaEvents(tab);

    if (tab === "typography") {
      const searchEl = document.getElementById("ais-font-search");
      searchEl?.addEventListener("input", AISPro.debounce(() => populateFontList(searchEl.value), 120));

      document.getElementById("ais-font-list")?.addEventListener("click", async (e) => {
        const item = e.target.closest(".ais-font-item");
        if (!item) return;
        const fontId = item.getAttribute("data-font");
        await AISPro.saveSettings({ fontFamily: fontId, customFontName: "", customFontDataUrl: "" });
        chrome.runtime.sendMessage({ type: "INJECT_CUSTOM_FONT", fontName: "", dataUrl: "" }).catch(() => {});
        const titleEl = document.getElementById("ais-font-picker-title");
        if (titleEl) titleEl.textContent = t("card_font_picker", { font: fontId });
        populateFontList(searchEl ? searchEl.value : "");
        AISPro.showToast(t("toast_font_set", { font: fontId }));
      });

      const uploadEl = document.getElementById("ais-font-upload");
      uploadEl?.addEventListener("change", () => {
        const file = uploadEl.files && uploadEl.files[0];
        if (!file) return;
        if (file.size > 3 * 1024 * 1024) {
          AISPro.showToast(t("toast_font_size_err"));
          return;
        }
        const reader = new FileReader();
        reader.onload = async () => {
          const fontName = "AISCustom_" + file.name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]/g, "");
          const dataUrl = String(reader.result || "");
          await AISPro.saveSettings({ customFontName: fontName, customFontDataUrl: dataUrl });
          await chrome.runtime.sendMessage({ type: "INJECT_CUSTOM_FONT", fontName, dataUrl }).catch(() => {});
          renderModalBody();
          AISPro.showToast(t("toast_font_loaded"));
        };
        reader.readAsDataURL(file);
      });

      document.getElementById("ais-clear-custom-font")?.addEventListener("click", async () => {
        await AISPro.saveSettings({ customFontName: "", customFontDataUrl: "" });
        await chrome.runtime.sendMessage({ type: "INJECT_CUSTOM_FONT", fontName: "", dataUrl: "" }).catch(() => {});
        renderModalBody();
      });

      document.getElementById("ais-opt-fontsize")?.addEventListener("input", (e) => {
        const val = e.target.value;
        const label = document.getElementById("ais-val-fontsize");
        if (label) label.textContent = val + "px";
        const prev = document.getElementById("ais-live-preview");
        if (prev) prev.style.fontSize = val + "px";
        AISPro.saveSettings({ fontSize: Number(val) });
      });

      document.getElementById("ais-opt-lineheight")?.addEventListener("input", (e) => {
        const val = e.target.value;
        const label = document.getElementById("ais-val-lineheight");
        if (label) label.textContent = val;
        const prev = document.getElementById("ais-live-preview");
        if (prev) prev.style.lineHeight = val;
        AISPro.saveSettings({ lineHeight: Number(val) });
      });

      populateFontList("");
    } else if (tab === "markdown") {
      document.getElementById("ais-btn-repair-now")?.addEventListener("click", () => {
        AISPro.Markdown?.processRoot(document);
        AISPro.Bidi?.processRoot(document);
        AISPro.showToast(t("toast_repaired"));
      });
    } else if (tab === "performance") {
      document.getElementById("ais-opt-turn-lines")?.addEventListener("change", (e) => {
        AISPro.saveSettings({ turnAutoLines: Math.max(6, Number(e.target.value) || 24) });
      });
      document.getElementById("ais-opt-keeprecent")?.addEventListener("change", (e) => {
        AISPro.saveSettings({ perfKeepRecentTurns: Math.max(1, Number(e.target.value) || 4) });
      });
      document.getElementById("ais-btn-collapse-code")?.addEventListener("click", () => {
        AISPro.Performance?.collapseAllCode();
        AISPro.showToast(t("toast_code_collapsed"));
      });
      document.getElementById("ais-btn-expand-code")?.addEventListener("click", () => {
        AISPro.Performance?.expandAllCode();
        AISPro.showToast(t("toast_code_expanded"));
      });
      document.getElementById("ais-btn-collapse-turns")?.addEventListener("click", () => {
        AISPro.Performance?.collapseAllTurns();
        AISPro.showToast(t("toast_turns_shortened"));
      });
      document.getElementById("ais-btn-expand-turns")?.addEventListener("click", () => {
        AISPro.Performance?.expandAllTurns();
        AISPro.showToast(t("toast_turns_expanded"));
      });
    } else if (tab === "about") {
      document.getElementById("ais-btn-about-check-updates")?.addEventListener("click", (e) => {
        runManualUpdateCheck(e.currentTarget);
      });
      document.getElementById("ais-btn-reset")?.addEventListener("click", async () => {
        await AISPro.resetSettings();
        renderModalBody();
        AISPro.showToast(t("toast_reset"));
      });
    }
  }

  function renderModalChrome() {
    if (!modalBackdrop) return;
    const lang = getLang();
    modalBackdrop.setAttribute("dir", lang === "fa" ? "rtl" : "ltr");
    const verLabel = isUpdateAvailable()
      ? t("version_update_tag", { ver: CURRENT_VERSION })
      : `v${CURRENT_VERSION}`;

    modalBackdrop.innerHTML = `
      <div class="ais-modal" role="dialog" aria-label="${AISPro.escapeHtml(t("app_name"))}">
        <div class="ais-modal-header">
          <div class="ais-modal-title">
            <span>${AISPro.escapeHtml(t("app_name"))}</span>
            <span class="ais-version-pill ${isUpdateAvailable() ? "has-update" : ""}">${AISPro.escapeHtml(verLabel)}</span>
            <span class="ais-modal-badge">${AISPro.escapeHtml(t("app_tagline"))}</span>
          </div>
          <div class="ais-modal-header-actions">
            <button type="button" id="ais-modal-lang-toggle" class="ais-lang-pill" title="${AISPro.escapeHtml(t("lang_toggle_title"))}">${lang === "fa" ? "EN" : "FA"}</button>
            <a class="ais-modal-icon-link" href="https://github.com/NetForgeDev" target="_blank" rel="noopener noreferrer" title="${AISPro.escapeHtml(t("github_profile"))}" aria-label="${AISPro.escapeHtml(t("github_profile"))}">${GITHUB_SVG}</a>
            <button type="button" class="ais-modal-close" title="${AISPro.escapeHtml(t("close"))}">✕</button>
          </div>
        </div>
        <div class="ais-modal-body">
          <nav class="ais-modal-nav">
            <button type="button" class="ais-nav-item ${activeTab === "typography" ? "active" : ""}" data-tab="typography">${AISPro.escapeHtml(t("tab_typography"))}</button>
            <button type="button" class="ais-nav-item ${activeTab === "bidi" ? "active" : ""}" data-tab="bidi">${AISPro.escapeHtml(t("tab_bidi"))}</button>
            <button type="button" class="ais-nav-item ${activeTab === "markdown" ? "active" : ""}" data-tab="markdown">${AISPro.escapeHtml(t("tab_markdown"))}</button>
            <button type="button" class="ais-nav-item ${activeTab === "performance" ? "active" : ""}" data-tab="performance">${AISPro.escapeHtml(t("tab_performance"))}</button>
            <button type="button" class="ais-nav-item ${activeTab === "about" ? "active" : ""}" data-tab="about">${AISPro.escapeHtml(t("tab_about"))}</button>
          </nav>
          <div class="ais-modal-content"></div>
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
    if (turns.length > 0 && (!scroller || scroller === document.documentElement || scroller.scrollHeight <= scroller.clientHeight + 20)) {
      const targetTurn = edge === "top" ? turns[0] : turns[turns.length - 1];
      targetTurn.scrollIntoView({ behavior: "smooth", block: edge === "top" ? "start" : "end" });
    }
  }

  const DRAWER_OR_OVERLAY_SELECTOR =
    'ms-right-side-panel, ms-run-settings, ms-settings-panel, ms-navbar, ms-sidenav, mat-sidenav, mat-drawer, aside, [class*="run-settings" i], [class*="right-panel" i], .cdk-overlay-container, .ais-modal-backdrop, .ais-header-dock';
  let toolbarResizeBound = false;
  let toolbarResizeObserver = null;

  function findRowToolbarFromAnchor(anchorEl) {
    let p = anchorEl ? anchorEl.parentElement : null;
    for (let d = 0; d < 8 && p && p !== document.body; d++) {
      if (p.matches(DRAWER_OR_OVERLAY_SELECTOR)) return null;
      const r = p.getBoundingClientRect();
      if (r.height > 20 && r.height <= 120 && r.top >= -4 && r.top < 110 && r.width > 240) {
        const cs = getComputedStyle(p);
        const isColumn = cs.display.includes("flex") && cs.flexDirection.startsWith("column");
        const nativeBtns = p.querySelectorAll("button:not(.ais-header-pro-btn):not(.ais-header-scroll-btn)");
        if (!isColumn && nativeBtns.length >= 2) {
          return p;
        }
      }
      p = p.parentElement;
    }
    return null;
  }

  function findTopToolbarInsertTarget() {
    let barRoot = null;

    // 1. Prefer anchoring directly from chat title (works before tokens load and avoids Run Settings)
    const titleEl = document.querySelector("h1.mode-title, .mode-title");
    if (titleEl && !titleEl.closest(DRAWER_OR_OVERLAY_SELECTOR)) {
      barRoot = findRowToolbarFromAnchor(titleEl);
    }

    // 2. Anchor from the token counter outside side drawers
    if (!barRoot) {
      const spans = document.querySelectorAll(
        "ms-header-root span, ms-page-header span, ms-toolbar span, header span, [class*='toolbar'] span"
      );
      for (let i = 0; i < spans.length; i++) {
        const el = spans[i];
        if (el.closest(DRAWER_OR_OVERLAY_SELECTOR)) continue;
        if (!/^\s*[\d,]+\s*tokens?\s*$/i.test(el.textContent || "")) continue;
        barRoot = findRowToolbarFromAnchor(el);
        if (barRoot) break;
      }
    }

    // 3. Fallback: top-bar button row explicitly outside Run Settings / nav drawers
    if (!barRoot) {
      const btns = document.querySelectorAll(
        'ms-header-root button, ms-page-header button, ms-toolbar button, header button, [class*="toolbar"] button, [class*="header"] button'
      );
      for (let i = 0; i < btns.length; i++) {
        const b = btns[i];
        if (b.closest(DRAWER_OR_OVERLAY_SELECTOR)) continue;
        const r = b.getBoundingClientRect();
        if (r.width > 0 && r.top >= 0 && r.top < 90) {
          barRoot = findRowToolbarFromAnchor(b);
          if (barRoot) break;
        }
      }
    }

    if (!barRoot || barRoot.closest(DRAWER_OR_OVERLAY_SELECTOR)) return null;

    const barRect = barRoot.getBoundingClientRect();
    const rightBtn = Array.from(barRoot.querySelectorAll("button")).find((b) => {
      if (b.closest(DRAWER_OR_OVERLAY_SELECTOR)) return false;
      const r = b.getBoundingClientRect();
      return r.width > 0 && r.left > barRect.left + barRect.width * 0.45;
    });

    if (rightBtn) {
      // If the right-side action buttons share a horizontal flex container, mount directly inside it
      const rightParent = rightBtn.parentElement;
      if (rightParent && rightParent !== barRoot) {
        const rpCs = getComputedStyle(rightParent);
        const rpIsRow = rpCs.display.includes("flex") && !rpCs.flexDirection.startsWith("column");
        const rpBtns = rightParent.querySelectorAll("button:not(.ais-header-pro-btn):not(.ais-header-scroll-btn)");
        if (rpIsRow && rpBtns.length >= 2) {
          return { container: rightParent, beforeEl: rightBtn, barWidth: barRect.width };
        }
      }
      let child = rightBtn;
      while (child.parentElement && child.parentElement !== barRoot) {
        child = child.parentElement;
      }
      return { container: barRoot, beforeEl: child, barWidth: barRect.width };
    }
    return { container: barRoot, beforeEl: null, barWidth: barRect.width };
  }

  function closeHeaderMoreMenu() {
    document.querySelector(".ais-header-more-menu")?.remove();
  }

  function executeHeaderCommand(cmd) {
    closeHeaderMoreMenu();
    if (cmd === "scroll-top") scrollChatTo("top");
    else if (cmd === "scroll-bottom") scrollChatTo("bottom");
    else if (cmd === "toggle-fast-input") {
      const nextVal = !AISPro.settings.perfFastInputBox;
      AISPro.saveSettings({ perfFastInputBox: nextVal }).then(() => {
        AISPro.showToast(t(nextVal ? "toast_fast_on" : "toast_fast_off"));
      });
    } else if (cmd === "collapse-code") {
      AISPro.Performance?.collapseAllCode();
      AISPro.showToast(t("toast_code_collapsed"));
    } else if (cmd === "expand-code") {
      AISPro.Performance?.expandAllCode();
      AISPro.showToast(t("toast_code_expanded"));
    } else if (cmd === "collapse-turns") {
      AISPro.Performance?.collapseAllTurns();
      AISPro.showToast(t("toast_turns_shortened"));
    } else if (cmd === "expand-turns") {
      AISPro.Performance?.expandAllTurns();
      AISPro.showToast(t("toast_turns_expanded"));
    } else if (cmd === "repair") {
      AISPro.Markdown?.processRoot(document);
      AISPro.Bidi?.processRoot(document);
      AISPro.showToast(t("toast_repaired"));
    }
  }

  function toggleHeaderMoreMenu(dockEl) {
    const existing = dockEl.querySelector(".ais-header-more-menu");
    if (existing) {
      existing.remove();
      return;
    }
    const menu = document.createElement("div");
    menu.className = "ais-header-more-menu";
    menu.setAttribute("dir", getLang() === "fa" ? "rtl" : "ltr");
    const items = [
      { cmd: "collapse-code", key: "top_collapse_code" },
      { cmd: "expand-code", key: "top_expand_code" },
      { cmd: "collapse-turns", key: "top_collapse_turns" },
      { cmd: "expand-turns", key: "top_expand_turns" },
      { cmd: "repair", key: "top_repair" }
    ];
    menu.innerHTML = items
      .map(
        (it) =>
          `<button type="button" class="ais-header-more-item" data-cmd="${it.cmd}">${AISPro.escapeHtml(t(it.key))}</button>`
      )
      .join("");
    dockEl.appendChild(menu);
  }

  function handleHeaderDockClick(e) {
    if (e.target.closest(".ais-header-pro-btn")) {
      e.preventDefault();
      e.stopPropagation();
      closeHeaderMoreMenu();
      AISPro.SettingsUI.open();
      return;
    }
    const moreItem = e.target.closest(".ais-header-more-item");
    if (moreItem) {
      e.preventDefault();
      e.stopPropagation();
      executeHeaderCommand(moreItem.getAttribute("data-cmd"));
      return;
    }
    const btn = e.target.closest(".ais-header-scroll-btn");
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    const cmd = btn.getAttribute("data-cmd");
    if (cmd === "toggle-more-menu") {
      toggleHeaderMoreMenu(btn.closest(".ais-header-dock"));
    } else {
      executeHeaderCommand(cmd);
    }
  }

  function ensureToolbarResizeWatch(container) {
    if (!toolbarResizeBound) {
      toolbarResizeBound = true;
      window.addEventListener("resize", AISPro.debounce(() => syncHeaderDock(), 120), { passive: true });
      document.addEventListener("click", (e) => {
        if (!e.target.closest(".ais-header-dock")) closeHeaderMoreMenu();
      });
    }
    if (container && typeof ResizeObserver !== "undefined" && !toolbarResizeObserver) {
      toolbarResizeObserver = new ResizeObserver(AISPro.debounce(() => syncHeaderDock(), 120));
      toolbarResizeObserver.observe(container);
    }
  }

  function syncHeaderDock() {
    initUpdateState();
    if (
      headerDockEl &&
      (!headerDockEl.isConnected ||
        headerDockEl.closest('ms-right-side-panel, ms-run-settings, ms-settings-panel, mat-drawer, aside, [class*="run-settings" i], [class*="right-panel" i]'))
    ) {
      headerDockEl.remove();
      headerDockEl = null;
    }

    const s = AISPro.settings;
    const hasChat = document.querySelector("ms-chat-turn") !== null || /\/prompts\//i.test(location.pathname);
    const showPro = s.enabled && s.showHeaderButtons !== false;
    const showScroll = Boolean(s.enabled && s.showScrollButtons !== false && hasChat);
    const showQuickActions = Boolean(s.enabled && s.showHeaderQuickActions !== false && hasChat);

    if (!showPro && !showScroll && !showQuickActions) {
      if (headerDockEl) {
        headerDockEl.remove();
        headerDockEl = null;
      }
      return;
    }

    const activeBarWidth = headerDockEl?.parentElement ? (headerDockEl.closest("ms-header-root, ms-page-header, ms-toolbar, header") || headerDockEl.parentElement).getBoundingClientRect().width : 0;
    const target = !headerDockEl ? findTopToolbarInsertTarget() : null;
    const barWidth = activeBarWidth || (target ? target.barWidth : window.innerWidth);
    const isCompact = barWidth > 0 && (barWidth < 760 || window.innerWidth < 1120);

    const isFastOn = Boolean(s.perfFastInputBox);
    const hasUpd = isUpdateAvailable();
    const lang = getLang();
    const sig = `${showPro}:${showScroll}:${showQuickActions}:${isCompact}:${isFastOn}:${hasUpd}:${lang}`;

    const renderHtml = (el) => {
      if (el.getAttribute("data-sig") === sig) return;
      el.setAttribute("data-sig", sig);
      const proTitle = hasUpd
        ? t("pro_update_title", { ver: CURRENT_VERSION, latest: cachedUpdateInfo.latestVersion })
        : t("pro_settings_title", { ver: CURRENT_VERSION });
      const primaryTools = `
        ${showPro ? `<button type="button" class="ais-header-pro-btn ${hasUpd ? "has-update" : ""}" title="${AISPro.escapeHtml(proTitle)}" aria-label="${AISPro.escapeHtml(proTitle)}"><span class="ais-fab-dot ${hasUpd ? "is-update" : ""}"></span><span>${AISPro.escapeHtml(t("pro_label"))}${hasUpd ? " ↑" : ""}</span></button>` : ""}
        ${showPro && (showScroll || showQuickActions) ? `<span class="ais-header-divider"></span>` : ""}
        ${showScroll ? `
          <button type="button" class="ais-header-scroll-btn" data-cmd="scroll-top" title="${AISPro.escapeHtml(t("top_scroll_top"))}" aria-label="${AISPro.escapeHtml(t("top_scroll_top"))}">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"></polyline></svg>
          </button>
          <button type="button" class="ais-header-scroll-btn" data-cmd="scroll-bottom" title="${AISPro.escapeHtml(t("top_scroll_bottom"))}" aria-label="${AISPro.escapeHtml(t("top_scroll_bottom"))}">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
        ` : ""}
        ${showScroll && showQuickActions ? `<span class="ais-header-divider"></span>` : ""}
      `;

      let quickHtml = "";
      if (showQuickActions) {
        const fastBtn = `
          <button type="button" class="ais-header-scroll-btn ${isFastOn ? "active" : ""}" data-cmd="toggle-fast-input" title="${AISPro.escapeHtml(t("top_toggle_fast"))}" aria-label="${AISPro.escapeHtml(t("top_toggle_fast"))}">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
          </button>`;
        if (isCompact) {
          quickHtml = `${fastBtn}
            <button type="button" class="ais-header-scroll-btn" data-cmd="toggle-more-menu" title="${AISPro.escapeHtml(t("top_more_tools"))}" aria-label="${AISPro.escapeHtml(t("top_more_tools"))}">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="1"></circle><circle cx="19" cy="12" r="1"></circle><circle cx="5" cy="12" r="1"></circle></svg>
            </button>`;
        } else {
          quickHtml = `${fastBtn}
            <span class="ais-header-divider"></span>
            <button type="button" class="ais-header-scroll-btn" data-cmd="collapse-code" title="${AISPro.escapeHtml(t("top_collapse_code"))}" aria-label="${AISPro.escapeHtml(t("top_collapse_code"))}">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 14 10 14 10 20"></polyline><polyline points="20 10 14 10 14 4"></polyline><line x1="14" y1="10" x2="21" y2="3"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>
            </button>
            <button type="button" class="ais-header-scroll-btn" data-cmd="expand-code" title="${AISPro.escapeHtml(t("top_expand_code"))}" aria-label="${AISPro.escapeHtml(t("top_expand_code"))}">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>
            </button>
            <span class="ais-header-divider"></span>
            <button type="button" class="ais-header-scroll-btn" data-cmd="collapse-turns" title="${AISPro.escapeHtml(t("top_collapse_turns"))}" aria-label="${AISPro.escapeHtml(t("top_collapse_turns"))}">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="6" x2="20" y2="6"></line><line x1="4" y1="12" x2="14" y2="12"></line><line x1="4" y1="18" x2="10" y2="18"></line></svg>
            </button>
            <button type="button" class="ais-header-scroll-btn" data-cmd="expand-turns" title="${AISPro.escapeHtml(t("top_expand_turns"))}" aria-label="${AISPro.escapeHtml(t("top_expand_turns"))}">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="6" x2="20" y2="6"></line><line x1="4" y1="12" x2="20" y2="12"></line><line x1="4" y1="18" x2="20" y2="18"></line></svg>
            </button>
            <span class="ais-header-divider"></span>
            <button type="button" class="ais-header-scroll-btn" data-cmd="repair" title="${AISPro.escapeHtml(t("top_repair"))}" aria-label="${AISPro.escapeHtml(t("top_repair"))}">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"></path></svg>
            </button>`;
        }
      }
      el.innerHTML = `${primaryTools}${quickHtml}`;
    };

    if (headerDockEl && headerDockEl.isConnected) {
      renderHtml(headerDockEl);
      return;
    }

    if (!target || !target.container || target.container.closest(DRAWER_OR_OVERLAY_SELECTOR)) return;

    const freshEl = document.createElement("div");
    freshEl.className = "ais-header-dock";
    freshEl.addEventListener("click", handleHeaderDockClick);
    renderHtml(freshEl);

    try {
      if (target.beforeEl && target.beforeEl.parentElement === target.container) {
        target.container.insertBefore(freshEl, target.beforeEl);
      } else {
        target.container.appendChild(freshEl);
      }
      headerDockEl = freshEl;
      ensureToolbarResizeWatch(target.container);
    } catch (_) {}
  }

  AISPro.SettingsUI = {
    syncHeaderDock,
    syncScrollDock: syncHeaderDock,
    syncFloatingTrigger: syncHeaderDock,

    refreshIfOpen() {
      if (!modalBackdrop || !modalBackdrop.isConnected) return;
      renderModalChrome();
      renderModalBody();
    },

    open() {
      if (modalBackdrop && modalBackdrop.isConnected) return;
      modalBackdrop = document.createElement("div");
      modalBackdrop.className = "ais-modal-backdrop";
      renderModalChrome();

      modalBackdrop.addEventListener("click", (e) => {
        if (e.target === modalBackdrop || e.target.closest(".ais-modal-close")) {
          AISPro.SettingsUI.close();
          return;
        }
        if (e.target.closest("#ais-modal-lang-toggle")) {
          const nextLang = getLang() === "fa" ? "en" : "fa";
          AISPro.saveSettings({ uiLanguage: nextLang });
          return;
        }
        const navBtn = e.target.closest(".ais-nav-item");
        if (navBtn) {
          activeTab = navBtn.getAttribute("data-tab") || "typography";
          modalBackdrop.querySelectorAll(".ais-nav-item").forEach((b) => b.classList.toggle("active", b === navBtn));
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