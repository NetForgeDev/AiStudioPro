importScripts("shared/defaults.js");

const PERSIAN_FONT_HINTS = [
  "vazirmatn", "vazir", "iransans", "iran", "yekan", "shabnam", "sahel",
  "samim", "estedad", "kalameh", "dana", "peyda", "anjoman", "nahid",
  "parastoo", "tanha", "gandom", "nazanin", "mitra", "zar", "tahoma",
  "noto naskh", "noto sans arabic", "cairo", "amiri", "rubik", "lalezar"
];

function isLikelyPersianFont(name) {
  const lower = (name || "").toLowerCase();
  return PERSIAN_FONT_HINTS.some((hint) => lower.includes(hint));
}

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(null);
  const defaults = globalThis.__AIS_DEFAULTS || {};
  const toSet = {};
  for (const [key, val] of Object.entries(defaults)) {
    if (existing[key] === undefined) {
      toSet[key] = val;
    }
  }
  if (Object.keys(toSet).length > 0) {
    await chrome.storage.local.set(toSet);
  }
});

let lastCustomFontCss = "";

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return false;

  if (message.type === "GET_SYSTEM_FONTS") {
    chrome.fontSettings.getFontList()
      .then((fonts) => {
        const unique = new Map();
        for (const f of fonts) {
          if (f.fontId && !unique.has(f.fontId)) {
            unique.set(f.fontId, {
              fontId: f.fontId,
              displayName: f.displayName || f.fontId,
              isPersianLikely: isLikelyPersianFont(f.displayName || f.fontId)
            });
          }
        }
        const sorted = Array.from(unique.values()).sort((a, b) => {
          if (a.isPersianLikely !== b.isPersianLikely) {
            return a.isPersianLikely ? -1 : 1;
          }
          return a.displayName.localeCompare(b.displayName);
        });
        sendResponse({ ok: true, fonts: sorted });
      })
      .catch((err) => {
        sendResponse({ ok: false, error: String(err) });
      });
    return true;
  }

  if (message.type === "INJECT_CUSTOM_FONT") {
    (async () => {
      try {
        const tabs = sender.tab
          ? [sender.tab]
          : await chrome.tabs.query({ url: "https://aistudio.google.com/*" });

        for (const tab of tabs) {
          if (!tab.id) continue;
          if (lastCustomFontCss) {
            await chrome.scripting.removeCSS({
              target: { tabId: tab.id },
              css: lastCustomFontCss
            }).catch(() => {});
          }
          if (message.fontName && message.dataUrl) {
            const safeName = message.fontName.replace(/["'\\]/g, "");
            const css = `@font-face { font-family: "${safeName}"; src: url("${message.dataUrl}"); font-display: swap; }`;
            await chrome.scripting.insertCSS({
              target: { tabId: tab.id },
              css
            });
            lastCustomFontCss = css;
          } else {
            lastCustomFontCss = "";
          }
        }
        sendResponse({ ok: true });
      } catch (err) {
        sendResponse({ ok: false, error: String(err) });
      }
    })();
    return true;
  }

  return false;
});