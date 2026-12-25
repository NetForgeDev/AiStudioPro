(function (root) {
  "use strict";

  root.__AIS_DEFAULTS = {
    enabled: true,
    uiLanguage: "en",
    // Typography
    fontFamily: "Vazirmatn",
    keepLatinDefault: true,
    customFontName: "",
    customFontDataUrl: "",
    fontSize: 15,
    lineHeight: 1.85,
    applyFontToInput: true,
    applyFontToTitlesAndHistory: true,
    // Smart BiDi (Persian RTL only; leaves English/LTR untouched)
    smartBidi: true,
    bidiThreshold: 0.22,
    bidiInput: true,
    // Markdown repair
    fixRawMarkdown: true,
    fixNestedMarkdown: true,
    showManualMergeBtn: true,
    showCodeJumpButtons: true,
    // Navigation & Auto-Collapse / Auto-Truncate
    showHeaderButtons: true,
    showHeaderQuickActions: true,
    showScrollButtons: true,
    showTurnControls: true,
    codeAutoMode: "truncate", // "off" | "collapse" | "truncate"
    codeAutoLines: 45,
    turnAutoMode: "off", // "off" | "collapse" | "truncate"
    turnAutoLines: 24,
    perfKeepRecentTurns: 4,
    // Performance
    perfScrollIsolation: true,
    perfDebounceInput: true,
    perfBlockLiveTokenCount: true,
    perfHibernateOffscreen: false,
    perfLiteStream: true,
    perfGpuSaver: true,
    perfFastInputBox: true
  };
})(typeof globalThis !== "undefined" ? globalThis : window);