(function () {
  "use strict";

  const DEFAULTS = globalThis.__AIS_DEFAULTS || {};
  const I18N = globalThis.__AIS_I18N;
  const t = (k, v) => (I18N ? I18N.t(k, v, currentSettings.uiLanguage) : k);
  const getLang = () => (I18N ? I18N.getLang(currentSettings.uiLanguage) : "en");

  let allFonts = [];
  let currentSettings = Object.assign({}, DEFAULTS);
  let customStyleEl = null;

  const elEnabled = document.getElementById("opt-enabled");
  const elFontSearch = document.getElementById("font-search");
  const elFontSelect = document.getElementById("font-select");
  const elFontSize = document.getElementById("opt-fontsize");
  const elValFontSize = document.getElementById("val-fontsize");
  const elBidi = document.getElementById("opt-bidi");
  const elFixRaw = document.getElementById("opt-fix-raw");
  const elFixNested = document.getElementById("opt-fix-nested");
  const elPerfShield = document.getElementById("opt-perf-shield");
  const elStatus = document.getElementById("status-msg");
  const elVersion = document.getElementById("popup-version");
  const elUpdateLink = document.getElementById("popup-update-link");
  const elLangBtn = document.getElementById("btn-lang-toggle");

  function setStatus(text) {
    elStatus.textContent = text;
    if (text) {
      setTimeout(() => {
        if (elStatus.textContent === text) elStatus.textContent = "";
      }, 2400);
    }
  }

  function syncPopupPersianFont() {
    const chosen = currentSettings.customFontName || currentSettings.fontFamily || "Vazirmatn";
    const safe = String(chosen).replace(/["'\\]/g, "");
    document.documentElement.style.setProperty("--ais-popup-persian-font", `"${safe}"`);

    if (currentSettings.customFontName && currentSettings.customFontDataUrl) {
      if (!customStyleEl) {
        customStyleEl = document.createElement("style");
        document.head.appendChild(customStyleEl);
      }
      const cName = currentSettings.customFontName.replace(/["'\\]/g, "");
      customStyleEl.textContent = `@font-face { font-family: "${cName}"; src: url("${currentSettings.customFontDataUrl}"); font-display: swap; }`;
    } else if (customStyleEl) {
      customStyleEl.textContent = "";
    }
  }

  function applyPopupLanguage() {
    const lang = getLang();
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "fa" ? "rtl" : "ltr";
    if (elLangBtn) elLangBtn.textContent = lang === "fa" ? "EN" : "FA";
    if (I18N) I18N.applyDomTranslations(document, lang);
    syncPopupPersianFont();
    renderFontSelect(elFontSearch.value);
    renderUpdatePill(currentSettings.aisUpdateInfo, currentSettings.aisIgnoredUpdateVersion || "");
  }

  const normalizeFont = (name) => String(name || "").trim().toLowerCase();

  function renderFontSelect(filter = "") {
    const q = normalizeFont(filter);
    const list = q
      ? allFonts.filter((f) => normalizeFont(f.displayName).includes(q) || normalizeFont(f.fontId).includes(q))
      : allFonts;

    elFontSelect.innerHTML = "";

    const customName = currentSettings.customFontName || "";
    const currentFont = currentSettings.fontFamily || "Vazirmatn";
    const currentNorm = normalizeFont(currentFont);

    if (customName && !q) {
      const customOpt = document.createElement("option");
      customOpt.value = "__custom__";
      customOpt.textContent = `★ ${t("font_custom_prefix", { name: customName })}`;
      customOpt.selected = true;
      elFontSelect.appendChild(customOpt);
    }

    if (list.length === 0) {
      const opt = document.createElement("option");
      opt.value = currentFont;
      opt.textContent = t("font_none");
      elFontSelect.appendChild(opt);
      return;
    }

    const isSelectedFont = (f) =>
      !customName && (normalizeFont(f.fontId) === currentNorm || normalizeFont(f.displayName) === currentNorm);

    let ordered = list;
    let foundSelected = false;
    if (!q && !customName) {
      const match = allFonts.find(isSelectedFont);
      if (match) {
        ordered = [match, ...list.filter((f) => f !== match)];
      } else if (currentFont) {
        const fallbackOpt = document.createElement("option");
        fallbackOpt.value = currentFont;
        fallbackOpt.textContent = `✓ ${currentFont}`;
        fallbackOpt.selected = true;
        elFontSelect.appendChild(fallbackOpt);
        foundSelected = true;
      }
    }

    for (const f of ordered.slice(0, 150)) {
      const opt = document.createElement("option");
      opt.value = f.fontId;
      const selected = !foundSelected && isSelectedFont(f);
      opt.textContent = selected ? `✓ ${f.displayName}` : f.isPersianLikely ? `★ ${f.displayName}` : f.displayName;
      if (selected) {
        opt.selected = true;
        foundSelected = true;
      }
      elFontSelect.appendChild(opt);
    }
  }

  async function save(partial) {
    Object.assign(currentSettings, partial);
    await chrome.storage.local.set(partial);
  }

  async function sendToActiveTab(message) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id || !tab.url || !tab.url.startsWith("https://aistudio.google.com/")) {
      setStatus(t("popup_open_aistudio"));
      return false;
    }
    try {
      await chrome.tabs.sendMessage(tab.id, message);
      return true;
    } catch (_) {
      setStatus(t("popup_refresh_tab"));
      return false;
    }
  }

  function renderUpdatePill(info, ignoredVersion) {
    if (!elUpdateLink) return;
    if (info && info.hasUpdate && info.latestVersion && info.latestVersion !== ignoredVersion) {
      elUpdateLink.textContent = t("popup_update_avail", { ver: info.latestVersion });
      elUpdateLink.href = info.releaseUrl || "https://github.com/NetForgeDev/AiStudioPro/releases/latest";
      elUpdateLink.style.display = "inline-block";
    } else {
      elUpdateLink.style.display = "none";
    }
  }

  async function init() {
    if (elVersion && chrome.runtime && chrome.runtime.getManifest) {
      elVersion.textContent = "v" + chrome.runtime.getManifest().version;
    }
    const stored = await chrome.storage.local.get(null);
    currentSettings = Object.assign({}, DEFAULTS, stored);

    elEnabled.checked = Boolean(currentSettings.enabled);
    elFontSize.value = String(currentSettings.fontSize || 15);
    elValFontSize.textContent = elFontSize.value + "px";
    elBidi.checked = Boolean(currentSettings.smartBidi);
    elFixRaw.checked = Boolean(currentSettings.fixRawMarkdown);
    elFixNested.checked = Boolean(currentSettings.fixNestedMarkdown);
    elPerfShield.checked = Boolean(
      currentSettings.perfScrollIsolation !== false &&
        currentSettings.perfBlockLiveTokenCount !== false &&
        currentSettings.perfFastInputBox !== false &&
        currentSettings.perfGpuSaver !== false
    );

    try {
      const res = await chrome.runtime.sendMessage({ type: "GET_SYSTEM_FONTS" });
      if (res && res.ok && Array.isArray(res.fonts)) {
        allFonts = res.fonts;
      }
    } catch (_) {}

    if (allFonts.length === 0) {
      allFonts = [
        { fontId: "Vazirmatn", displayName: "Vazirmatn", isPersianLikely: true },
        { fontId: "IRANSans", displayName: "IRANSans", isPersianLikely: true },
        { fontId: "Tahoma", displayName: "Tahoma", isPersianLikely: true }
      ];
    }

    applyPopupLanguage();

    chrome.runtime.sendMessage({ type: "GET_UPDATE_STATUS" }).then((res) => {
      if (res && res.ok && res.info) {
        currentSettings.aisUpdateInfo = res.info;
        renderUpdatePill(res.info, currentSettings.aisIgnoredUpdateVersion || "");
      }
    }).catch(() => {});

    elLangBtn?.addEventListener("click", async () => {
      const nextLang = getLang() === "fa" ? "en" : "fa";
      await save({ uiLanguage: nextLang });
      applyPopupLanguage();
    });

    elEnabled.addEventListener("change", () => save({ enabled: elEnabled.checked }));
    elBidi.addEventListener("change", () => save({ smartBidi: elBidi.checked }));
    elFixRaw.addEventListener("change", () => save({ fixRawMarkdown: elFixRaw.checked }));
    elFixNested.addEventListener("change", () => save({ fixNestedMarkdown: elFixNested.checked }));
    elPerfShield.addEventListener("change", () =>
      save({
        perfScrollIsolation: elPerfShield.checked,
        perfDebounceInput: elPerfShield.checked,
        perfBlockLiveTokenCount: elPerfShield.checked,
        perfFastInputBox: elPerfShield.checked,
        perfGpuSaver: elPerfShield.checked
      })
    );

    elFontSearch.addEventListener("input", () => renderFontSelect(elFontSearch.value));
    elFontSelect.addEventListener("change", async () => {
      if (elFontSelect.value === "__custom__") return;
      await save({ fontFamily: elFontSelect.value, customFontName: "", customFontDataUrl: "" });
      syncPopupPersianFont();
      renderFontSelect(elFontSearch.value);
      setStatus(t("popup_font_saved", { font: elFontSelect.value }));
    });

    elFontSize.addEventListener("input", () => {
      elValFontSize.textContent = elFontSize.value + "px";
      save({ fontSize: Number(elFontSize.value) });
    });

    document.getElementById("btn-open-modal").addEventListener("click", async () => {
      if (await sendToActiveTab({ type: "OPEN_IN_PAGE_SETTINGS" })) {
        window.close();
      }
    });

    document.getElementById("btn-collapse-code").addEventListener("click", async () => {
      if (await sendToActiveTab({ type: "COLLAPSE_ALL_CODE" })) setStatus(t("toast_code_collapsed"));
    });

    document.getElementById("btn-expand-code").addEventListener("click", async () => {
      if (await sendToActiveTab({ type: "EXPAND_ALL_CODE" })) setStatus(t("toast_code_expanded"));
    });

    document.getElementById("btn-collapse-turns").addEventListener("click", async () => {
      if (await sendToActiveTab({ type: "COLLAPSE_ALL_TURNS" })) setStatus(t("toast_turns_shortened"));
    });

    document.getElementById("btn-expand-turns").addEventListener("click", async () => {
      if (await sendToActiveTab({ type: "EXPAND_ALL_TURNS" })) setStatus(t("toast_turns_expanded"));
    });

    document.getElementById("btn-repair-now").addEventListener("click", async () => {
      if (await sendToActiveTab({ type: "RUN_REPAIR_NOW" })) setStatus(t("toast_repaired"));
    });
  }

  init();
})();