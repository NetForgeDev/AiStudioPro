(function () {
  "use strict";

  const DEFAULTS = globalThis.__AIS_DEFAULTS || {};
  let allFonts = [];
  let currentSettings = Object.assign({}, DEFAULTS);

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

  function setStatus(text) {
    elStatus.textContent = text;
    if (text) {
      setTimeout(() => {
        if (elStatus.textContent === text) elStatus.textContent = "";
      }, 2400);
    }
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
      customOpt.textContent = `★ Custom: ${customName}`;
      customOpt.selected = true;
      elFontSelect.appendChild(customOpt);
    }

    if (list.length === 0) {
      const opt = document.createElement("option");
      opt.value = currentFont;
      opt.textContent = "No matching fonts found";
      elFontSelect.appendChild(opt);
      return;
    }

    const isSelectedFont = (f) =>
      !customName && (normalizeFont(f.fontId) === currentNorm || normalizeFont(f.displayName) === currentNorm);

    // Pin active font at top so it is never truncated out when OS has >150 fonts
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
      opt.textContent = selected
        ? `✓ ${f.displayName}`
        : f.isPersianLikely
          ? `★ ${f.displayName}`
          : f.displayName;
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
      setStatus("Open an aistudio.google.com tab first.");
      return false;
    }
    try {
      await chrome.tabs.sendMessage(tab.id, message);
      return true;
    } catch (_) {
      setStatus("Please refresh the AI Studio tab once.");
      return false;
    }
  }

  function renderUpdatePill(info, ignoredVersion) {
    if (!elUpdateLink) return;
    if (info && info.hasUpdate && info.latestVersion && info.latestVersion !== ignoredVersion) {
      elUpdateLink.textContent = `Update available: v${info.latestVersion} ↗`;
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
    renderUpdatePill(stored.aisUpdateInfo, stored.aisIgnoredUpdateVersion || "");
    chrome.runtime.sendMessage({ type: "GET_UPDATE_STATUS" }).then((res) => {
      if (res && res.ok && res.info) {
        renderUpdatePill(res.info, stored.aisIgnoredUpdateVersion || "");
      }
    }).catch(() => {});

    elEnabled.checked = Boolean(currentSettings.enabled);
    elFontSize.value = String(currentSettings.fontSize || 15);
    elValFontSize.textContent = elFontSize.value + "px";
    elBidi.checked = Boolean(currentSettings.smartBidi);
    elFixRaw.checked = Boolean(currentSettings.fixRawMarkdown);
    elFixNested.checked = Boolean(currentSettings.fixNestedMarkdown);
    elPerfShield.checked = Boolean(
      currentSettings.perfScrollIsolation !== false && currentSettings.perfDebounceInput !== false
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
    renderFontSelect("");

    elEnabled.addEventListener("change", () => save({ enabled: elEnabled.checked }));
    elBidi.addEventListener("change", () => save({ smartBidi: elBidi.checked }));
    elFixRaw.addEventListener("change", () => save({ fixRawMarkdown: elFixRaw.checked }));
    elFixNested.addEventListener("change", () => save({ fixNestedMarkdown: elFixNested.checked }));
    elPerfShield.addEventListener("change", () =>
      save({
        perfScrollIsolation: elPerfShield.checked,
        perfDebounceInput: elPerfShield.checked
      })
    );

    elFontSearch.addEventListener("input", () => renderFontSelect(elFontSearch.value));
    elFontSelect.addEventListener("change", () => {
      if (elFontSelect.value === "__custom__") return;
      save({ fontFamily: elFontSelect.value, customFontName: "", customFontDataUrl: "" });
      renderFontSelect(elFontSearch.value);
      setStatus(`Font set to ${elFontSelect.value}.`);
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
      if (await sendToActiveTab({ type: "COLLAPSE_ALL_CODE" })) {
        setStatus("All code blocks collapsed.");
      }
    });

    document.getElementById("btn-expand-code").addEventListener("click", async () => {
      if (await sendToActiveTab({ type: "EXPAND_ALL_CODE" })) {
        setStatus("All code blocks expanded.");
      }
    });

    document.getElementById("btn-collapse-turns").addEventListener("click", async () => {
      if (await sendToActiveTab({ type: "COLLAPSE_ALL_TURNS" })) {
        setStatus("All messages shortened.");
      }
    });

    document.getElementById("btn-expand-turns").addEventListener("click", async () => {
      if (await sendToActiveTab({ type: "EXPAND_ALL_TURNS" })) {
        setStatus("All messages expanded.");
      }
    });

    document.getElementById("btn-repair-now").addEventListener("click", async () => {
      if (await sendToActiveTab({ type: "RUN_REPAIR_NOW" })) {
        setStatus("Page scanned and repaired.");
      }
    });
  }

  init();
})();