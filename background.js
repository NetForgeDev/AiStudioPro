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

  if (message.type === "GET_UPDATE_STATUS" || message.type === "CHECK_FOR_UPDATES") {
    checkForUpdates(message.type === "CHECK_FOR_UPDATES")
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  return false;
});

const GITHUB_LATEST_RELEASE_URL = "https://api.github.com/repos/NetForgeDev/AiStudioPro/releases/latest";
const UPDATE_CHECK_TTL_MS = 12 * 60 * 60 * 1000;
const MANUAL_CHECK_COOLDOWN_MS = 60 * 1000;

function compareSemver(a, b) {
  const pa = String(a || "0").replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = String(b || "0").replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

async function checkForUpdates(force = false) {
  const currentVersion = chrome.runtime.getManifest().version || "1.0.0";
  const stored = await chrome.storage.local.get("aisUpdateInfo");
  const cached = stored && stored.aisUpdateInfo ? stored.aisUpdateInfo : null;
  const now = Date.now();

  if (cached && cached.currentVersion === currentVersion) {
    if (!force && now - (cached.checkedAt || 0) < UPDATE_CHECK_TTL_MS) {
      return { ok: true, info: cached, fromCache: true };
    }
    if (force && now - (cached.checkedAt || 0) < MANUAL_CHECK_COOLDOWN_MS) {
      return { ok: true, info: cached, fromCache: true, throttled: true };
    }
    if (cached.backoffUntil && now < cached.backoffUntil) {
      return { ok: true, info: cached, fromCache: true };
    }
  }

  const headers = { Accept: "application/vnd.github+json" };
  if (cached && cached.etag) {
    headers["If-None-Match"] = cached.etag;
  }

  try {
    const res = await fetch(GITHUB_LATEST_RELEASE_URL, { headers });

    if (res.status === 304 && cached) {
      const refreshed = Object.assign({}, cached, {
        currentVersion,
        checkedAt: now,
        hasUpdate: compareSemver(cached.latestVersion, currentVersion) > 0
      });
      await chrome.storage.local.set({ aisUpdateInfo: refreshed });
      return { ok: true, info: refreshed, fromCache: true };
    }

    if (res.status === 403 || res.status === 429) {
      const backedOff = Object.assign(
        {
          currentVersion,
          latestVersion: currentVersion,
          hasUpdate: false,
          releaseUrl: "https://github.com/NetForgeDev/AiStudioPro/releases/latest",
          releaseNotes: ""
        },
        cached || {},
        { checkedAt: now, backoffUntil: now + UPDATE_CHECK_TTL_MS }
      );
      await chrome.storage.local.set({ aisUpdateInfo: backedOff });
      return { ok: true, info: backedOff, rateLimited: true };
    }

    if (!res.ok) {
      return { ok: Boolean(cached), info: cached, error: `HTTP ${res.status}` };
    }

    const data = await res.json();
    const latestVersion = String(data.tag_name || "").replace(/^v/i, "") || currentVersion;
    const info = {
      currentVersion,
      latestVersion,
      hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
      releaseName: data.name || `v${latestVersion}`,
      releaseUrl: data.html_url || "https://github.com/NetForgeDev/AiStudioPro/releases/latest",
      releaseNotes: String(data.body || "").slice(0, 2500),
      publishedAt: data.published_at || "",
      etag: res.headers.get("etag") || "",
      checkedAt: now,
      backoffUntil: 0
    };
    await chrome.storage.local.set({ aisUpdateInfo: info });
    return { ok: true, info };
  } catch (err) {
    return { ok: Boolean(cached), info: cached, error: String(err) };
  }
}