(function (root) {
  "use strict";

  const AISPro = (root.__AISPro = root.__AISPro || {});
  const RTL_REGEX = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/g;
  const LTR_REGEX = /[A-Za-z]/g;
  const URL_REGEX = /https?:\/\/\S+/g;

  const checkedCache = new WeakMap();
  const isolatedNodes = new WeakMap();
  const boundInputs = new WeakSet();
  const TECH_TOKEN_RE =
    /(?<![A-Za-z0-9_.\-:/\u2066\u2069])(?:https?:\/\/[^\s\u2066\u2069<>()[\]"']+[A-Za-z0-9/_#?=~-]|https?:\/\/[^\s\u2066\u2069<>()[\]"']+|[._/\-]+[A-Za-z][A-Za-z0-9._/\-]*|[A-Za-z][A-Za-z0-9._/\-]*[_/]+)(?![A-Za-z0-9_.\-:/\u2066\u2069])/g;

  // Strip invisible Unicode BiDi isolate controls when user manually Ctrl+C copies from a turn
  document.addEventListener("copy", (e) => {
    if (!AISPro.settings.enabled || !e.clipboardData) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;
    const anchor = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
    if (!anchor || !anchor.closest("ms-chat-turn")) return;
    const text = sel.toString();
    if (!/[\u2066-\u2069]/.test(text)) return;
    e.clipboardData.setData("text/plain", text.replace(/[\u2066-\u2069]/g, ""));
    e.preventDefault();
  });

  function isTurnCurrentlyStreaming(el) {
    const turn = el && el.closest ? el.closest("ms-chat-turn") : null;
    if (!turn) return false;
    if (turn.querySelector('[aria-label*="Stop"], .streaming, mat-spinner')) return true;
    if (AISPro.Performance && AISPro.Performance.isGlobalStreaming && AISPro.Performance.isGlobalStreaming()) {
      const turns = document.querySelectorAll("ms-chat-turn");
      return turns.length > 0 && turns[turns.length - 1] === turn;
    }
    return false;
  }

  function isolateTechnicalTokens(el) {
    if (!el || !el.isConnected || isTurnCurrentlyStreaming(el)) return;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        let p = node.parentElement;
        while (p && p !== el) {
          const tag = p.tagName;
          if (
            tag === "CODE" ||
            tag === "PRE" ||
            tag === "MS-CODE-BLOCK" ||
            tag === "TEXTAREA" ||
            tag === "INPUT" ||
            tag === "BUTTON" ||
            tag === "SCRIPT" ||
            tag === "STYLE" ||
            tag === "MAT-ICON" ||
            p.classList.contains("ais-code-wrapper")
          ) {
            return NodeFilter.FILTER_REJECT;
          }
          p = p.parentElement;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });

    let node;
    while ((node = walker.nextNode())) {
      const val = node.nodeValue;
      if (!val || val.length < 2 || isolatedNodes.get(node) === val) continue;
      if (!/[A-Za-z]/.test(val) || !/[._/\-:]/.test(val)) {
        isolatedNodes.set(node, val);
        continue;
      }
      TECH_TOKEN_RE.lastIndex = 0;
      const updated = val.replace(TECH_TOKEN_RE, (tok) => {
        if (tok.includes("\u2066")) return tok;
        return `\u2066${tok}\u2069`;
      });
      if (updated !== val) {
        node.nodeValue = updated;
      }
      isolatedNodes.set(node, node.nodeValue);
    }
  }

  const BLOCK_SELECTOR = [
    "ms-chat-turn ms-cmark-node p",
    "ms-chat-turn ms-cmark-node li",
    "ms-chat-turn ms-cmark-node ul",
    "ms-chat-turn ms-cmark-node ol",
    "ms-chat-turn ms-cmark-node h1",
    "ms-chat-turn ms-cmark-node h2",
    "ms-chat-turn ms-cmark-node h3",
    "ms-chat-turn ms-cmark-node h4",
    "ms-chat-turn ms-cmark-node h5",
    "ms-chat-turn ms-cmark-node h6",
    "ms-chat-turn ms-cmark-node blockquote",
    "ms-chat-turn ms-cmark-node td",
    "ms-chat-turn ms-cmark-node th",
    "ms-chat-turn ms-text-chunk",
    ".ais-repaired-md p",
    ".ais-repaired-md li",
    ".ais-repaired-md ul",
    ".ais-repaired-md ol",
    ".ais-repaired-md h1",
    ".ais-repaired-md h2",
    ".ais-repaired-md h3",
    ".ais-repaired-md h4",
    ".ais-repaired-md blockquote",
    ".ais-repaired-md td",
    ".ais-repaired-md th",
    "h1.mode-title",
    ".mode-title",
    "ms-toolbar [class*='prompt-title']",
    "[class*='header'] :is(h1, [class*='title'])",
    "[data-test-id*='title']",
    ".cdk-overlay-pane :is(a, [role='menuitem'])",
    "a[href*='/prompts/']",
    "ms-navbar a",
    "ms-sidenav a",
    "mat-nav-list a",
    "ms-prompt-list a",
    "ms-library a",
    "table.mat-mdc-table td"
  ].join(", ");

  const INPUT_SELECTOR = [
    "ms-prompt-input-wrapper textarea",
    "footer textarea",
    ".prompt-input-wrapper textarea",
    "ms-chat-turn textarea",
    'textarea[aria-label*="Type"]',
    "textarea[placeholder]",
    ".ais-inline-fast-ta",
    "ms-toolbar input",
    "header input",
    'input[aria-label*="title" i]',
    'input[aria-label*="name" i]',
    'input[placeholder*="Untitled" i]'
  ].join(", ");

  function getTextExcludingCode(el) {
    if (!el.querySelector("code, pre, ms-code-block")) {
      return el.textContent || "";
    }
    let text = "";
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        let p = node.parentElement;
        while (p && p !== el) {
          const tag = p.tagName;
          if (tag === "CODE" || tag === "PRE" || tag === "MS-CODE-BLOCK") {
            return NodeFilter.FILTER_REJECT;
          }
          p = p.parentElement;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let n;
    while ((n = walker.nextNode())) {
      text += n.nodeValue + " ";
    }
    return text;
  }

  function isPersianDominant(text, threshold) {
    const cleaned = (text || "").replace(URL_REGEX, "");
    const rtlMatches = cleaned.match(RTL_REGEX);
    if (!rtlMatches || rtlMatches.length === 0) return false;
    const ltrMatches = cleaned.match(LTR_REGEX);
    const rtlCount = rtlMatches.length;
    const ltrCount = ltrMatches ? ltrMatches.length : 0;
    return rtlCount / (rtlCount + ltrCount) >= threshold;
  }

  /**
   * Applies RTL strictly when text is Persian; leaves English/LTR completely untouched.
   */
  function syncRtlOnly(el, shouldBeRtl) {
    if (!el || (el.closest && el.closest("button, ms-chat-turn-options"))) return;
    if (shouldBeRtl) {
      if (el.getAttribute("data-ais-dir") !== "rtl") {
        el.setAttribute("data-ais-dir", "rtl");
        el.setAttribute("dir", "rtl");
      }
    } else if (el.getAttribute("data-ais-dir") === "rtl") {
      el.removeAttribute("data-ais-dir");
      el.removeAttribute("dir");
    }
  }

  function processElement(el, threshold) {
    if (!el || !el.isConnected) return;
    if (el.tagName === "MS-TEXT-CHUNK" && el.querySelector("ms-cmark-node")) return;
    if (
      el.closest(
        "ms-code-block, pre, code, button, ms-chat-turn-options, .ais-turn-hibernated, .ais-code-wrapper, .ais-modal-backdrop, .ais-header-dock, .ais-turn-controls, .ais-turn-showmore-bar, .ais-turn-collapse-bar"
      )
    ) {
      return;
    }

    const raw = getTextExcludingCode(el);
    const sig = raw.length + ":" + raw.slice(0, 32) + ":" + raw.slice(-16);
    if (checkedCache.get(el) === sig) {
      if (el.getAttribute("data-ais-dir") === "rtl") {
        isolateTechnicalTokens(el);
      }
      return;
    }
    checkedCache.set(el, sig);

    const rtl = isPersianDominant(raw, threshold);
    syncRtlOnly(el, rtl);
    if (rtl) {
      isolateTechnicalTokens(el);
    }
  }

  function syncEditTextareaHeight(ta) {
    if (!ta || !ta.isConnected || ta.classList.contains("ais-inline-fast-ta") || !ta.closest("ms-chat-turn")) return;
    const adjust = () => {
      if (!ta.isConnected) return;
      ta.style.height = "auto";
      const maxH = Math.round(window.innerHeight * 0.55);
      const targetH = Math.min(ta.scrollHeight + 10, maxH);
      if (targetH > 0) {
        ta.style.height = targetH + "px";
      }
    };
    requestAnimationFrame(adjust);
    setTimeout(adjust, 70);
  }

  function bindInputElement(ta) {
    if (!ta || boundInputs.has(ta)) return;
    boundInputs.add(ta);

    const update = () => {
      const s = AISPro.settings;
      if (s.enabled && s.smartBidi && s.bidiInput) {
        const val = ta.value || "";
        syncRtlOnly(ta, Boolean(val.trim()) && isPersianDominant(val, s.bidiThreshold || 0.22));
      } else {
        syncRtlOnly(ta, false);
      }
      syncEditTextareaHeight(ta);
    };

    const debouncedUpdate = AISPro.debounce(update, 140);
    ta.addEventListener(
      "input",
      () => {
        if ((ta.value || "").length <= 32) {
          update();
        } else {
          debouncedUpdate();
        }
      },
      { passive: true }
    );
    ta.addEventListener("focus", () => syncEditTextareaHeight(ta), { passive: true });
    update();
  }

  AISPro.Bidi = {
    isPersianDominant,

    processRoot(rootEl) {
      const s = AISPro.settings;
      if (!s.enabled) return;

      const scope = rootEl && rootEl.querySelectorAll ? rootEl : document;

      // Only scan global inputs on full-document passes; on turn ticks, check turn textareas only
      const inputs =
        scope === document ? document.querySelectorAll(INPUT_SELECTOR) : scope.querySelectorAll("textarea");
      for (let i = 0; i < inputs.length; i++) {
        bindInputElement(inputs[i]);
        if (inputs[i].closest("ms-chat-turn")) {
          syncEditTextareaHeight(inputs[i]);
        }
      }

      if (!s.smartBidi) return;

      const threshold = typeof s.bidiThreshold === "number" ? s.bidiThreshold : 0.22;

      if (scope !== document && scope.matches && scope.matches(BLOCK_SELECTOR)) {
        processElement(scope, threshold);
      }

      const nodes = scope.querySelectorAll(BLOCK_SELECTOR);
      for (let i = 0; i < nodes.length; i++) {
        processElement(nodes[i], threshold);
      }
    },

    clearAll() {
      const els = document.querySelectorAll('[data-ais-dir="rtl"]');
      for (let i = 0; i < els.length; i++) {
        els[i].removeAttribute("data-ais-dir");
        els[i].removeAttribute("dir");
      }
    }
  };
})(window);