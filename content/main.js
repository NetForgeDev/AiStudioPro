(function (root) {
  "use strict";

  const AISPro = (root.__AISPro = root.__AISPro || {});

  function quoteFont(name) {
    const clean = String(name || "").replace(/["'\\]/g, "").trim();
    return clean ? `"${clean}"` : "";
  }

  function applyThemeAndVariables() {
    const s = AISPro.settings;
    const docEl = document.documentElement;

    document.body.classList.toggle("ais-pro-enabled", Boolean(s.enabled));
    document.body.classList.toggle("ais-pro-font-input", Boolean(s.enabled && s.applyFontToInput));
    document.body.classList.toggle(
      "ais-pro-font-ui-text",
      Boolean(s.enabled && s.applyFontToTitlesAndHistory !== false)
    );
    document.body.classList.toggle("ais-hide-turn-controls", Boolean(!s.enabled || s.showTurnControls === false));
    document.body.classList.toggle("ais-hide-code-jumps", Boolean(!s.enabled || s.showCodeJumpButtons === false));
    document.body.classList.toggle("ais-lite-stream", Boolean(s.enabled && s.perfLiteStream !== false));
    document.body.classList.toggle("ais-ui-rtl", Boolean(s.enabled && s.uiLanguage === "fa"));

    const chosenPersian = quoteFont(s.customFontName || s.fontFamily || "Vazirmatn");
    const fontStack = s.keepLatinDefault
      ? `"Google Sans", "Inter", ${chosenPersian}, Tahoma, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`
      : `${chosenPersian}, "Google Sans", "Inter", system-ui, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;

    docEl.style.setProperty("--ais-font-stack", fontStack);
    docEl.style.setProperty("--ais-persian-font", chosenPersian || '"Vazirmatn"');
    docEl.style.setProperty("--ais-font-size", (Number(s.fontSize) || 15) + "px");
    docEl.style.setProperty("--ais-line-height", String(Number(s.lineHeight) || 1.85));

    if (AISPro.Performance) {
      AISPro.Performance.applyBodyClasses();
      AISPro.Performance.syncInputOptimization();
    }
    if (AISPro.SettingsUI) {
      AISPro.SettingsUI.syncHeaderDock();
    }
  }

  const pendingRoots = new Set();

  const flushBidi = AISPro.debounce(() => {
    if (!AISPro.settings.enabled) {
      pendingRoots.clear();
      return;
    }
    const roots = Array.from(pendingRoots);
    pendingRoots.clear();
    const applyBidi = () => {
      for (const r of roots) {
        if (!r || !r.isConnected) continue;
        if (AISPro.Bidi) AISPro.Bidi.processRoot(r);
      }
    };
    if (AISPro.Performance && AISPro.Performance.withScrollPreserved) {
      AISPro.Performance.withScrollPreserved(applyBidi);
    } else {
      applyBidi();
    }
  }, 50);

  const flushHeavyTasks = AISPro.debounce(() => {
    if (!AISPro.settings.enabled) return;
    if (
      AISPro.Performance &&
      ((AISPro.Performance.isGlobalStreaming && AISPro.Performance.isGlobalStreaming()) ||
        (AISPro.Performance.isScrolling && AISPro.Performance.isScrolling()))
    ) {
      flushHeavyTasks();
      return;
    }
    if (AISPro.SettingsUI) AISPro.SettingsUI.syncHeaderDock();
    const runAll = () => {
      if (AISPro.Markdown) AISPro.Markdown.processRoot(document);
      if (AISPro.Performance) {
        AISPro.Performance.applyBodyClasses();
        AISPro.Performance.processAll();
        AISPro.Performance.syncInputOptimization();
      }
      if (AISPro.Bidi) AISPro.Bidi.processRoot(document);
    };
    if (AISPro.Performance && AISPro.Performance.withScrollPreserved) {
      AISPro.Performance.withScrollPreserved(runAll);
    } else {
      runAll();
    }
  }, 220);

  const OWN_UI_SELECTOR = [
    ".ais-modal-backdrop",
    ".ais-header-dock",
    ".ais-turn-controls",
    ".ais-turn-collapse-bar",
    ".ais-turn-showmore-bar",
    ".ais-code-expand-bar",
    ".ais-code-bottom-nav",
    ".ais-code-jump-group",
    ".ais-merge-btn",
    ".ais-native-copy-btn",
    ".ais-turn-control-btn",
    ".ais-repaired-md",
    ".ais-fast-input-wrap",
    ".ais-inline-fast-ta",
    ".ais-pro-toast"
  ].join(", ");

  function startObserver() {
    const observer = new MutationObserver((mutations) => {
      if (!AISPro.settings.enabled) return;
      let relevant = false;

      let needsBidi = false;
      if (AISPro.Performance && AISPro.Performance.isScrolling && AISPro.Performance.isScrolling()) {
        flushHeavyTasks();
        return;
      }

      const streaming = Boolean(AISPro.Performance && AISPro.Performance.isGlobalStreaming && AISPro.Performance.isGlobalStreaming());
      document.body.classList.toggle("ais-is-streaming", streaming);

      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        const target = m.target.nodeType === 1 ? m.target : m.target.parentElement;
        if (!target || target.closest(OWN_UI_SELECTOR)) continue;
        const inCode = Boolean(target.closest("ms-code-block, pre, code"));
        if (streaming && inCode) continue;
        relevant = true;

        if (m.type === "childList" && m.addedNodes && m.addedNodes.length > 0) {
          for (let j = 0; j < m.addedNodes.length; j++) {
            const added = m.addedNodes[j];
            if (added.nodeType !== 1 || added.closest(OWN_UI_SELECTOR)) continue;
            if (
              (added.matches && added.matches("textarea:not(.ais-inline-fast-ta)")) ||
              (added.querySelector && added.querySelector("textarea:not(.ais-inline-fast-ta)"))
            ) {
              requestAnimationFrame(() => AISPro.Performance?.syncInputOptimization?.());
            }
            if (
              added.matches &&
              added.matches("ms-chat-turn, ms-cmark-node, ms-text-chunk, ms-code-block")
            ) {
              AISPro.Performance?.processAddedNodesSync?.(added);
              pendingRoots.add(added);
              needsBidi = true;
            } else if (added.querySelector && added.querySelector("ms-chat-turn, ms-cmark-node, ms-code-block")) {
              AISPro.Performance?.processAddedNodesSync?.(added);
              pendingRoots.add(added);
              needsBidi = true;
            }
          }
        }

        if (inCode) continue;
        const turn = target.closest("ms-chat-turn");
        if (turn) {
          pendingRoots.add(turn);
          needsBidi = true;
        } else if (target.closest(".cdk-overlay-pane, ms-header-root, ms-toolbar, header, ms-prompt-list, ms-library")) {
          pendingRoots.add(target);
          needsBidi = true;
        }
      }

      if (needsBidi) {
        flushBidi();
      }
      if (relevant || streaming) {
        flushHeavyTasks();
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }

  function fullRefresh() {
    applyThemeAndVariables();
    if (!AISPro.settings.enabled) {
      if (AISPro.Bidi) AISPro.Bidi.clearAll();
      return;
    }
    if (AISPro.Bidi) AISPro.Bidi.processRoot(document);
    if (AISPro.Markdown) AISPro.Markdown.processRoot(document);
    if (AISPro.Performance) AISPro.Performance.processAll();
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !msg.type) return false;
    switch (msg.type) {
      case "OPEN_IN_PAGE_SETTINGS":
        if (AISPro.SettingsUI) AISPro.SettingsUI.open();
        sendResponse({ ok: true });
        return true;
      case "RUN_REPAIR_NOW":
        fullRefresh();
        AISPro.showToast("Page scanned and repaired.");
        sendResponse({ ok: true });
        return true;
      case "EXPAND_ALL_CODE":
      case "EXPAND_ALL":
        if (AISPro.Performance) AISPro.Performance.expandAllCode();
        sendResponse({ ok: true });
        return true;
      case "COLLAPSE_ALL_CODE":
      case "COLLAPSE_ALL":
        if (AISPro.Performance) AISPro.Performance.collapseAllCode();
        sendResponse({ ok: true });
        return true;
      case "EXPAND_ALL_TURNS":
        if (AISPro.Performance) AISPro.Performance.expandAllTurns();
        sendResponse({ ok: true });
        return true;
      case "COLLAPSE_ALL_TURNS":
        if (AISPro.Performance) AISPro.Performance.collapseAllTurns();
        sendResponse({ ok: true });
        return true;
      default:
        return false;
    }
  });

  async function init() {
    await AISPro.loadSettings();

    if (AISPro.settings.customFontName && AISPro.settings.customFontDataUrl) {
      chrome.runtime.sendMessage({
        type: "INJECT_CUSTOM_FONT",
        fontName: AISPro.settings.customFontName,
        dataUrl: AISPro.settings.customFontDataUrl
      }).catch(() => {});
    }

    AISPro.onSettingsChange((_settings, changes) => {
      applyThemeAndVariables();
      if (changes.smartBidi && !AISPro.settings.smartBidi && AISPro.Bidi) {
        AISPro.Bidi.clearAll();
      }
      if ((changes.codeAutoMode || changes.codeAutoLines) && AISPro.Performance) {
        AISPro.Performance.resetCodeState();
        if (changes.codeAutoMode && AISPro.settings.codeAutoMode === "off") {
          AISPro.Performance.expandAllCode();
        }
      }
      if ((changes.turnAutoMode || changes.turnAutoLines) && AISPro.Performance) {
        AISPro.Performance.resetTurnState();
        if (changes.turnAutoMode && AISPro.settings.turnAutoMode === "off") {
          AISPro.Performance.expandAllTurns();
        }
      }
      if (changes.uiLanguage) {
        AISPro.SettingsUI?.refreshIfOpen?.();
        AISPro.Markdown?.refreshUiLabels?.();
        AISPro.Performance?.refreshUiLabels?.();
      }
      fullRefresh();
    });

    fullRefresh();
    startObserver();

    // Retry mounting top header dock as Angular finishes bootstrapping
    setTimeout(() => { if (AISPro.SettingsUI) AISPro.SettingsUI.syncHeaderDock(); }, 600);
    setTimeout(() => { if (AISPro.SettingsUI) AISPro.SettingsUI.syncHeaderDock(); }, 1500);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})(window);