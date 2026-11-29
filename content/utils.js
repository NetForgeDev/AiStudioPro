(function (root) {
  "use strict";

  const AISPro = (root.__AISPro = root.__AISPro || {});
  const DEFAULTS = root.__AIS_DEFAULTS || {};

  AISPro.settings = Object.assign({}, DEFAULTS);
  const listeners = new Set();

  function migrateLegacySettings(stored) {
    const merged = Object.assign({}, DEFAULTS, stored);
    if (stored.codeAutoMode === undefined && stored.perfAutoCollapseCode) {
      merged.codeAutoMode = "collapse";
    }
    if (stored.codeAutoLines === undefined && stored.perfCollapseCodeLines) {
      merged.codeAutoLines = stored.perfCollapseCodeLines;
    }
    if (stored.turnAutoMode === undefined && stored.perfAutoCollapseTurns) {
      merged.turnAutoMode = "collapse";
    }
    if (stored.showHeaderButtons === undefined && stored.showFloatingTrigger !== undefined) {
      merged.showHeaderButtons = Boolean(stored.showFloatingTrigger);
    }
    if (stored.showTurnControls === undefined && stored.showTurnJumpButtons !== undefined) {
      merged.showTurnControls = Boolean(stored.showTurnJumpButtons);
    }
    if (!stored.aisV2FastInlineMigrated) {
      merged.perfFastInputBox = true;
      merged.aisV2FastInlineMigrated = true;
      try {
        chrome.storage.local.set({ perfFastInputBox: true, aisV2FastInlineMigrated: true });
      } catch (_) {}
    }
    return merged;
  }

  AISPro.loadSettings = async function () {
    try {
      const stored = await chrome.storage.local.get(null);
      AISPro.settings = migrateLegacySettings(stored || {});
    } catch (_) {
      AISPro.settings = Object.assign({}, DEFAULTS);
    }
    return AISPro.settings;
  };

  AISPro.saveSettings = async function (partial) {
    Object.assign(AISPro.settings, partial);
    try {
      await chrome.storage.local.set(partial);
    } catch (err) {
      console.warn("[AI Studio Pro] Failed saving settings:", err);
    }
    return AISPro.settings;
  };

  AISPro.resetSettings = async function () {
    AISPro.settings = Object.assign({}, DEFAULTS);
    try {
      await chrome.storage.local.clear();
      await chrome.storage.local.set(DEFAULTS);
    } catch (err) {
      console.warn("[AI Studio Pro] Failed resetting settings:", err);
    }
    return AISPro.settings;
  };

  AISPro.onSettingsChange = function (fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  };

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    let changed = false;
    for (const [key, { newValue }] of Object.entries(changes)) {
      AISPro.settings[key] = newValue === undefined ? DEFAULTS[key] : newValue;
      changed = true;
    }
    if (changed) {
      for (const fn of listeners) {
        try {
          fn(AISPro.settings, changes);
        } catch (err) {
          console.error("[AI Studio Pro] Settings listener error:", err);
        }
      }
    }
  });

  AISPro.escapeHtml = function (str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  };

  AISPro.debounce = function (fn, wait) {
    let timer = null;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), wait);
    };
  };

  AISPro.rafThrottle = function (fn) {
    let scheduled = false;
    return function (...args) {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        fn.apply(this, args);
      });
    };
  };

  let toastTimer = null;
  AISPro.showToast = function (text, duration = 2400) {
    let el = document.getElementById("ais-pro-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "ais-pro-toast";
      el.className = "ais-pro-toast";
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.classList.add("ais-pro-toast--visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove("ais-pro-toast--visible");
    }, duration);
  };

  AISPro.copyText = async function (text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch (__) {}
      ta.remove();
      return ok;
    }
  };
})(window);