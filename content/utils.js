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
      ta.style.top = "0";
      ta.style.left = "0";
      ta.style.opacity = "0";
      ta.style.pointerEvents = "none";
      document.body.appendChild(ta);
      ta.focus({ preventScroll: true });
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch (__) {}
      ta.remove();
      return ok;
    }
  };

  AISPro.findChatScroller = function (anchorEl) {
    const sample =
      anchorEl || document.querySelector("ms-chat-turn") || document.querySelector("ms-chat-session");
    let best = null;
    let bestRange = 0;
    let el = sample ? sample.parentElement : null;

    while (el && el !== document.body && el !== document.documentElement) {
      const range = el.scrollHeight - el.clientHeight;
      if (range > 40 && el.clientHeight > 180) {
        const cs = getComputedStyle(el);
        if (cs.overflowY === "auto" || cs.overflowY === "scroll" || cs.overflowY === "overlay") {
          if (range > bestRange) {
            best = el;
            bestRange = range;
          }
        }
      }
      el = el.parentElement;
    }
    return best || document.scrollingElement || document.documentElement;
  };

  AISPro.isGlobalStreaming = function () {
    if (
      document.querySelector(
        'button[aria-label*="Stop" i], button[aria-label*="Cancel" i], [data-test-id*="stop" i], ms-run-button .stop-icon, ms-chat-turn:last-child .thinking'
      )
    ) {
      return true;
    }
    const runBtns = document.querySelectorAll("ms-run-button button, button.run-button");
    for (let i = 0; i < runBtns.length; i++) {
      const txt = (runBtns[i].textContent || "").trim().toLowerCase();
      if (txt === "stop" || txt.includes("stop_circle")) return true;
    }
    return false;
  };

  AISPro.isTurnStreaming = function (turn, isLastHint) {
    if (!turn || !turn.isConnected) return false;
    if (turn.querySelector('[aria-label*="Stop"], .streaming, mat-spinner')) return true;
    if (!AISPro.isGlobalStreaming()) return false;
    if (isLastHint === true) return true;
    if (isLastHint === false) return false;
    const turns = document.querySelectorAll("ms-chat-turn");
    return turns.length > 0 && turns[turns.length - 1] === turn;
  };
})(window);