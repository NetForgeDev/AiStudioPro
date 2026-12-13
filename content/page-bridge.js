(function () {
  "use strict";

  if (window.__AIS_PAGE_BRIDGE_LOADED__) return;
  window.__AIS_PAGE_BRIDGE_LOADED__ = true;

  let allowUntil = 0;
  let lastTypingAt = 0;
  let cachedFetchPayload = null;
  let cachedXhrPayload = null;

  function isBlockingEnabled() {
    return document.documentElement && document.documentElement.dataset.aisBlockLiveTokens === "1";
  }

  function isActivelyTyping() {
    return Date.now() - lastTypingAt < 3200;
  }

  function isCountTokensUrl(url) {
    return /\/(?:v1[^/]*\/)?(?:models\/[^/:]+:)?countTokens\b|\/MakerSuiteService\/CountTokens\b/i.test(
      String(url || "")
    );
  }

  window.addEventListener(
    "input",
    (e) => {
      const el = e.target;
      if (el && el.tagName === "TEXTAREA" && !el.closest(".ais-modal-backdrop")) {
        lastTypingAt = Date.now();
      }
    },
    true
  );

  function openAllowWindow(ms = 2600) {
    allowUntil = Math.max(allowUntil, Date.now() + ms);
  }

  window.addEventListener("ais-allow-token-count", () => openAllowWindow(2600));

  window.addEventListener(
    "keydown",
    (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        const el = e.target;
        if (el && el.tagName === "TEXTAREA" && !el.closest(".ais-modal-backdrop")) {
          openAllowWindow(2800);
        }
      }
    },
    true
  );

  window.addEventListener(
    "pointerdown",
    (e) => {
      const btn =
        e.target && e.target.closest
          ? e.target.closest('button[aria-label*="Run" i], button[aria-label*="Send" i], button.run-button, ms-run-button button')
          : null;
      if (btn) openAllowWindow(2800);
    },
    true
  );

  // 1. Fetch wrapper for CountTokens
  const origFetch = window.fetch;
  if (typeof origFetch === "function") {
    window.fetch = function (input, init) {
      let url = "";
      try {
        url = typeof input === "string" ? input : input && input.url ? input.url : "";
      } catch (_) {}

      if (isCountTokensUrl(url)) {
        const allowNow =
          !isBlockingEnabled() || !isActivelyTyping() || Date.now() < allowUntil || !cachedFetchPayload;
        if (!allowNow) {
          return Promise.resolve(
            new Response(cachedFetchPayload.body, {
              status: cachedFetchPayload.status,
              statusText: cachedFetchPayload.statusText,
              headers: { "content-type": cachedFetchPayload.contentType }
            })
          );
        }
        return origFetch.apply(this, arguments).then((res) => {
          try {
            if (res && res.ok) {
              const cloned = res.clone();
              const ct = res.headers.get("content-type") || "application/json";
              cloned.text().then((body) => {
                cachedFetchPayload = {
                  body,
                  status: res.status,
                  statusText: res.statusText || "OK",
                  contentType: ct
                };
              }).catch(() => {});
            }
          } catch (_) {}
          return res;
        });
      }
      return origFetch.apply(this, arguments);
    };
  }

  // 2. XHR wrapper for CountTokens (Closure / gapi clients)
  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url) {
    this.__aisUrl = String(url || "");
    return origOpen.apply(this, arguments);
  };

  XMLHttpRequest.prototype.send = function () {
    if (isCountTokensUrl(this.__aisUrl)) {
      const allowNow =
        !isBlockingEnabled() || !isActivelyTyping() || Date.now() < allowUntil || !cachedXhrPayload;
      if (!allowNow) {
        const xhr = this;
        const payload = cachedXhrPayload;
        const reqUrl = this.__aisUrl;
        queueMicrotask(() => {
          try {
            Object.defineProperty(xhr, "readyState", { configurable: true, get: () => 4 });
            Object.defineProperty(xhr, "status", { configurable: true, get: () => payload.status });
            Object.defineProperty(xhr, "statusText", { configurable: true, get: () => payload.statusText });
            Object.defineProperty(xhr, "responseText", { configurable: true, get: () => payload.body });
            Object.defineProperty(xhr, "response", { configurable: true, get: () => payload.body });
            Object.defineProperty(xhr, "responseURL", { configurable: true, get: () => reqUrl });
            xhr.getResponseHeader = (name) =>
              String(name || "").toLowerCase() === "content-type" ? payload.contentType : null;
            xhr.getAllResponseHeaders = () => `content-type: ${payload.contentType}\r\n`;
          } catch (_) {}
          xhr.dispatchEvent(new Event("readystatechange"));
          xhr.dispatchEvent(new ProgressEvent("load"));
          xhr.dispatchEvent(new ProgressEvent("loadend"));
        });
        return;
      }

      this.addEventListener(
        "load",
        function () {
          try {
            if (this.status >= 200 && this.status < 300 && typeof this.responseText === "string") {
              cachedXhrPayload = {
                body: this.responseText,
                status: this.status,
                statusText: this.statusText || "OK",
                contentType: this.getResponseHeader("content-type") || "application/json"
              };
            }
          } catch (_) {}
        },
        { once: true }
      );
    }
    return origSend.apply(this, arguments);
  };
})();