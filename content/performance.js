(function (root) {
  "use strict";

  const AISPro = (root.__AISPro = root.__AISPro || {});
  let handledCodes = new WeakSet();
  let codeAttempts = new WeakMap();
  let handledTurns = new WeakSet();
  let inlineFastTa = null;
  let inlineNativeTa = null;
  let globalShieldBound = false;
  let activeDebounceTa = null;
  let debounceTimer = null;
  let lastTurnCount = -1;
  let isUserScrolling = false;
  let scrollIdleTimer = null;
  let codeRetryTimer = null;
  let wasGlobalStreaming = false;
  let hibernateObserver = null;
  let observedHibernateTurns = new WeakSet();

  window.addEventListener(
    "scroll",
    () => {
      isUserScrolling = true;
      clearTimeout(scrollIdleTimer);
      scrollIdleTimer = setTimeout(() => {
        isUserScrolling = false;
      }, 260);
    },
    { passive: true, capture: true }
  );

  function isGlobalStreaming() {
    return Boolean(
      document.querySelector(
        'button[aria-label*="Stop" i], [data-test-id*="stop" i], ms-run-button .stop-icon'
      )
    );
  }

  function isTurnStreaming(turn, isLastTurn) {
    if (!turn) return false;
    return (
      Boolean(turn.querySelector('[aria-label*="Stop"], .streaming, mat-spinner')) ||
      (isLastTurn && isGlobalStreaming())
    );
  }

  function isInChatView() {
    return Boolean(
      document.querySelector("ms-chat-turn, ms-chat-session") || /\/prompts\//i.test(location.pathname)
    );
  }

  let shrinkResizeTimer = null;
  function _aisSmartResize(ta, allowShrink = false) {
    if (!ta || !ta.isConnected) return;
    const maxH = Math.round(window.innerHeight * 0.42);
    if (allowShrink) {
      ta.style.height = "auto";
      ta.style.height = Math.min(ta.scrollHeight, maxH) + "px";
      return;
    }
    if (ta.scrollHeight > ta.clientHeight + 2) {
      ta.style.height = Math.min(ta.scrollHeight, maxH) + "px";
    }
  }
  try { resizeInlineTa = _aisSmartResize; } catch (_) {}

  function findNativePromptTextarea() {
    const candidates = document.querySelectorAll(
      'ms-prompt-input-wrapper textarea:not(.ais-inline-fast-ta), footer textarea:not(.ais-inline-fast-ta), .prompt-input-wrapper textarea:not(.ais-inline-fast-ta), textarea[aria-label*="Type"]:not(.ais-inline-fast-ta)'
    );
    for (let i = 0; i < candidates.length; i++) {
      if (!candidates[i].closest(".ais-modal-backdrop, ms-chat-turn")) {
        return candidates[i];
      }
    }
    return null;
  }

  function findNativeSendButton() {
    return document.querySelector(
      'button[aria-label*="Run"], button[aria-label*="Send"], button.run-button, ms-run-button button'
    );
  }

  function setNativeTextareaValue(ta, value) {
    const proto = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value");
    if (proto && proto.set) {
      proto.set.call(ta, value);
    } else {
      ta.value = value;
    }
    const ev = new Event("input", { bubbles: true });
    ev.__aisBypass = true;
    ta.dispatchEvent(ev);
    ta.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function isNativeComposerTextarea(el) {
    if (!el || el.tagName !== "TEXTAREA") return false;
    if (el.closest(".ais-fast-input-wrap, .ais-modal-backdrop, ms-chat-turn")) return false;
    return Boolean(
      el.closest("ms-prompt-input-wrapper, footer, .prompt-input-wrapper") ||
        /type/i.test(el.getAttribute("aria-label") || "")
    );
  }

  function flushDebouncedComposer(allowTokenCount = false) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
    const ta = activeDebounceTa;
    activeDebounceTa = null;
    if (allowTokenCount) {
      window.dispatchEvent(new CustomEvent("ais-allow-token-count"));
    }
    if (!ta || !ta.isConnected) return;
    const ev = new Event("input", { bubbles: true });
    ev.__aisBypass = true;
    ta.dispatchEvent(ev);
  }

  // Global window-capture shield: runs BEFORE Angular's listeners so token counting pauses while typing
  function ensureGlobalDebounceShield() {
    if (globalShieldBound) return;
    globalShieldBound = true;

    window.addEventListener(
      "input",
      (e) => {
        const s = AISPro.settings;
        if (!s.enabled || !s.perfDebounceInput || s.perfFastInputBox) return;
        if (e.__aisBypass || !e.isTrusted || e.inputType === "insertFromPaste") return;
        const ta = e.target;
        if (!isNativeComposerTextarea(ta)) return;

        const hasText = Boolean(ta.value && ta.value.trim().length > 0);
        const prevHasText = ta.dataset.aisHasText === "1";

        // Allow empty <-> non-empty transition once so Send/Run button enables/disables cleanly
        if (hasText !== prevHasText) {
          ta.dataset.aisHasText = hasText ? "1" : "0";
          activeDebounceTa = null;
          clearTimeout(debounceTimer);
          debounceTimer = null;
          return;
        }

        e.stopImmediatePropagation();
        activeDebounceTa = ta;
        clearTimeout(debounceTimer);

        // When Live Token Counting is disabled, do NOT fire periodic input timers while typing
        if (s.perfBlockLiveTokenCount === false) {
          debounceTimer = setTimeout(() => flushDebouncedComposer(false), 600);
        }
      },
      true
    );

    window.addEventListener(
      "keydown",
      (e) => {
        if (!AISPro.settings.enabled || !AISPro.settings.perfDebounceInput) return;
        if (
          ((e.key === "Enter" && !e.shiftKey) || ((e.ctrlKey || e.metaKey) && e.key === "Enter")) &&
          isNativeComposerTextarea(e.target)
        ) {
          if (activeDebounceTa || debounceTimer) {
            flushDebouncedComposer(true);
          }
        }
      },
      true
    );

    window.addEventListener(
      "pointerdown",
      (e) => {
        const runBtn =
          e.target && e.target.closest
            ? e.target.closest('button[aria-label*="Run" i], button[aria-label*="Send" i], button.run-button, ms-run-button button')
            : null;
        if (runBtn && inlineFastTa && inlineFastTa.isConnected && inlineNativeTa && inlineNativeTa.isConnected) {
          setNativeTextareaValue(inlineNativeTa, inlineFastTa.value);
          window.dispatchEvent(new CustomEvent("ais-allow-token-count"));
          const submittedTa = inlineFastTa;
          const nativeRef = inlineNativeTa;
          setTimeout(() => {
            if (
              submittedTa.isConnected &&
              (nativeRef.value === "" || isGlobalStreaming())
            ) {
              submittedTa.value = "";
              submittedTa.dataset.aisHasText = "0";
              resizeInlineFastTa(submittedTa);
            }
          }, 180);
          return;
        }
        const btn = e.target && e.target.closest ? e.target.closest("button, ms-run-button") : null;
        if (btn && (activeDebounceTa || debounceTimer)) {
          flushDebouncedComposer(true);
        }
      },
      true
    );

    window.addEventListener(
      "blur",
      (e) => {
        if ((activeDebounceTa || debounceTimer) && isNativeComposerTextarea(e.target)) {
          flushDebouncedComposer(false);
        }
      },
      true
    );
  }

  function resizeInlineFastTa(ta) {
    if (!ta || !ta.isConnected) return;
    ta.style.height = "auto";
    const maxH = Math.round(window.innerHeight * 0.42);
    const targetH = Math.min(Math.max(ta.scrollHeight, 24), maxH);
    ta.style.height = targetH + "px";
  }

  function teardownInlineFastInput() {
    if (inlineFastTa) {
      const unsent = inlineFastTa.value || "";
      if (inlineNativeTa && inlineNativeTa.isConnected && unsent !== inlineNativeTa.value) {
        setNativeTextareaValue(inlineNativeTa, unsent);
      }
      inlineFastTa.remove();
      inlineFastTa = null;
    }
    if (inlineNativeTa) {
      inlineNativeTa.classList.remove("ais-native-ta-hidden");
      inlineNativeTa = null;
    }
    document.querySelectorAll(".ais-native-ta-hidden").forEach((el) => {
      el.classList.remove("ais-native-ta-hidden");
    });
  }

  const editFastMap = new WeakMap();
  const activeEditPairs = new Set();
  let editSyncHookBound = false;

  function ensureEditSyncHooks() {
    if (editSyncHookBound) return;
    editSyncHookBound = true;
    window.addEventListener(
      "pointerdown",
      (e) => {
        if (activeEditPairs.size === 0) return;
        const turn = e.target && e.target.closest ? e.target.closest("ms-chat-turn") : null;
        const btn = e.target && e.target.closest ? e.target.closest("button") : null;
        if (!turn || !btn) return;
        activeEditPairs.forEach((pair) => {
          if (pair.nativeTa.isConnected && pair.fastTa.isConnected && pair.nativeTa.closest("ms-chat-turn") === turn) {
            if (pair.nativeTa.value !== pair.fastTa.value) {
              setNativeTextareaValue(pair.nativeTa, pair.fastTa.value);
            }
          }
        });
      },
      true
    );
  }

  function teardownEditFastInputs() {
    activeEditPairs.forEach((pair) => {
      if (pair.nativeTa.isConnected && pair.fastTa.isConnected) {
        if (pair.nativeTa.value !== pair.fastTa.value) {
          setNativeTextareaValue(pair.nativeTa, pair.fastTa.value);
        }
        pair.nativeTa.classList.remove("ais-native-ta-hidden");
      }
      if (pair.hiddenMirrors) {
        pair.hiddenMirrors.forEach((m) => m.classList.remove("ais-native-ta-hidden"));
      }
      if (pair.fastTa.isConnected) pair.fastTa.remove();
      editFastMap.delete(pair.nativeTa);
    });
    activeEditPairs.clear();
  }

  function syncEditFastInputs(enabled) {
    if (!enabled) {
      teardownEditFastInputs();
      return;
    }

    activeEditPairs.forEach((pair) => {
      if (!pair.nativeTa.isConnected || !pair.fastTa.isConnected) {
        if (pair.fastTa.isConnected) pair.fastTa.remove();
        editFastMap.delete(pair.nativeTa);
        activeEditPairs.delete(pair);
      }
    });

    const editTas = document.querySelectorAll("ms-chat-turn textarea:not(.ais-inline-fast-ta)");
    for (let i = 0; i < editTas.length; i++) {
      const nativeTa = editTas[i];
      if (!nativeTa.parentElement) continue;
      if (editFastMap.has(nativeTa)) {
        if (!nativeTa.classList.contains("ais-native-ta-hidden")) {
          nativeTa.classList.add("ais-native-ta-hidden");
        }
        continue;
      }

      ensureEditSyncHooks();
      const wasFocused = document.activeElement === nativeTa;
      const fastTa = document.createElement("textarea");
      fastTa.className = "ais-inline-fast-ta ais-edit-fast-ta";
      fastTa.rows = 2;
      fastTa.setAttribute("dir", "auto");
      fastTa.placeholder = nativeTa.getAttribute("placeholder") || "";
      fastTa.setAttribute("aria-label", nativeTa.getAttribute("aria-label") || "Edit message");
      fastTa.value = nativeTa.value || "";

      const parentCs = getComputedStyle(nativeTa.parentElement);
      if (parentCs.display.includes("grid")) {
        const ga = getComputedStyle(nativeTa).gridArea;
        fastTa.style.gridArea = ga && !ga.startsWith("auto") ? ga : "1 / 1";
      }

      const hiddenMirrors = [];
      Array.from(nativeTa.parentElement.children).forEach((ch) => {
        if (ch !== nativeTa && ch !== fastTa && getComputedStyle(ch).visibility === "hidden") {
          ch.classList.add("ais-native-ta-hidden");
          hiddenMirrors.push(ch);
        }
      });

      nativeTa.classList.add("ais-native-ta-hidden");
      nativeTa.parentElement.insertBefore(fastTa, nativeTa);

      const pair = { nativeTa, fastTa, hiddenMirrors };
      editFastMap.set(nativeTa, pair);
      activeEditPairs.add(pair);

      [
        "beforeinput",
        "keydown",
        "keyup",
        "keypress",
        "textInput",
        "compositionstart",
        "compositionupdate",
        "compositionend"
      ].forEach((evtName) => {
        fastTa.addEventListener(evtName, (e) => {
          if (evtName === "keydown" && (e.ctrlKey || e.metaKey) && e.key === "Enter") {
            if (nativeTa.value !== fastTa.value) setNativeTextareaValue(nativeTa, fastTa.value);
            return;
          }
          e.stopPropagation();
        });
      });

      fastTa.addEventListener("input", (e) => {
        e.stopPropagation();
        if (e.inputType && e.inputType.startsWith("delete")) {
          clearTimeout(shrinkResizeTimer);
          shrinkResizeTimer = setTimeout(() => _aisSmartResize(fastTa, true), 180);
        } else {
          _aisSmartResize(fastTa, false);
        }
      });

      fastTa.addEventListener("blur", () => {
        if (nativeTa.isConnected && nativeTa.value !== fastTa.value) {
          setNativeTextareaValue(nativeTa, fastTa.value);
        }
      });

      if (AISPro.Bidi) AISPro.Bidi.processRoot(nativeTa.parentElement);
      _aisSmartResize(fastTa, true);
      if (wasFocused || document.activeElement === nativeTa) {
        requestAnimationFrame(() => {
          if (fastTa.isConnected) fastTa.focus();
        });
      }
    }
  }

  function syncInlineFastInput(enabled) {
    syncEditFastInputs(Boolean(enabled && isInChatView()));
    if (!enabled || !isInChatView()) {
      teardownInlineFastInput();
      return;
    }

    const nativeTa = findNativePromptTextarea();
    if (!nativeTa || !nativeTa.parentElement) return;

    if (inlineFastTa && inlineFastTa.isConnected && inlineNativeTa === nativeTa) {
      if (!nativeTa.classList.contains("ais-native-ta-hidden")) {
        nativeTa.classList.add("ais-native-ta-hidden");
      }
      return;
    }

    teardownInlineFastInput();

    const wasFocused = document.activeElement === nativeTa;
    const fastTa = document.createElement("textarea");
    fastTa.className = "ais-inline-fast-ta";
    fastTa.rows = 1;
    fastTa.setAttribute("dir", "auto");
    fastTa.placeholder = nativeTa.getAttribute("placeholder") || "Type here...";
    fastTa.setAttribute("aria-label", nativeTa.getAttribute("aria-label") || "Prompt input");
    fastTa.value = nativeTa.value || "";
    fastTa.dataset.aisHasText = fastTa.value.trim().length > 0 ? "1" : "0";

    nativeTa.classList.add("ais-native-ta-hidden");
    nativeTa.parentElement.insertBefore(fastTa, nativeTa);
    inlineFastTa = fastTa;
    inlineNativeTa = nativeTa;
    _aisSmartResize(fastTa, true);
    if (wasFocused) fastTa.focus();

    ["beforeinput", "keydown", "keyup", "keypress", "compositionstart", "compositionupdate", "compositionend"].forEach((evtName) => {
      fastTa.addEventListener(evtName, (e) => {
        if (evtName === "keydown" && (e.ctrlKey || e.metaKey) && e.key === "Enter") return;
        e.stopPropagation();
      });
    });

    fastTa.addEventListener("input", (e) => {
      e.stopPropagation();
      if (e.inputType && e.inputType.startsWith("delete")) {
        clearTimeout(shrinkResizeTimer);
        shrinkResizeTimer = setTimeout(() => _aisSmartResize(fastTa, true), 180);
      } else {
        _aisSmartResize(fastTa, false);
      }
      const hasText = Boolean(fastTa.value && fastTa.value.trim().length > 0);
      const prevHasText = fastTa.dataset.aisHasText === "1";
      if (hasText !== prevHasText) {
        fastTa.dataset.aisHasText = hasText ? "1" : "0";
        setNativeTextareaValue(nativeTa, hasText ? fastTa.value : "");
      }
    });

    fastTa.addEventListener("paste", () => {
      requestAnimationFrame(() => resizeInlineFastTa(fastTa));
    });

    fastTa.addEventListener("blur", () => {
      if (nativeTa.isConnected && fastTa.value !== nativeTa.value) {
        setNativeTextareaValue(nativeTa, fastTa.value);
      }
    });

    fastTa.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        if (!fastTa.value.trim()) return;
        setNativeTextareaValue(nativeTa, fastTa.value);
        window.dispatchEvent(new CustomEvent("ais-allow-token-count"));
        setTimeout(() => {
          const btn = findNativeSendButton();
          if (btn && !btn.disabled) {
            btn.click();
            fastTa.value = "";
            fastTa.dataset.aisHasText = "0";
            resizeInlineFastTa(fastTa);
          }
        }, 25);
      }
    });

    if (AISPro.Bidi) AISPro.Bidi.processRoot(fastTa.parentElement);
  }

  function findNativeCodeExpandBtn(cb) {
    return (
      cb.querySelector('button[data-test-id="expand-icon-button"]') ||
      Array.from(cb.querySelectorAll("button")).find((b) =>
        /expand_less|expand_more/i.test(b.textContent || "")
      )
    );
  }

  function applyCodeTruncate(container, pre, linesCount) {
    pre.classList.add("ais-code-truncated");
    let bar = container.querySelector(".ais-code-showmore-bar");
    if (!bar && pre.parentElement) {
      bar = document.createElement("div");
      bar.className = "ais-code-showmore-bar";
      bar.addEventListener("click", (e) => {
        e.stopPropagation();
        const isTruncated = pre.classList.toggle("ais-code-truncated");
        bar.textContent = isTruncated ? `Show more (${linesCount} lines)` : "Show less";
      });
      pre.parentElement.appendChild(bar);
    }
    if (bar) {
      bar.textContent = pre.classList.contains("ais-code-truncated")
        ? `Show more (${linesCount} lines)`
        : "Show less";
    }
  }

  function applyNativeCodeCollapse(cb, pre, linesCount) {
    const btn = findNativeCodeExpandBtn(cb);
    if (btn) {
      const txt = (btn.textContent || "").trim().toLowerCase();
      if (txt.includes("expand_more")) {
        return "done";
      }
      if (txt.includes("expand_less")) {
        btn.click();
        setTimeout(() => {
          if (cb.isConnected && /expand_less/i.test(btn.textContent || "")) {
            btn.click();
          }
        }, 180);
        return "done";
      }
    }

    const tries = (codeAttempts.get(cb) || 0) + 1;
    codeAttempts.set(cb, tries);
    if (tries < 4) return "retry";

    pre.classList.add("ais-code-truncated");
    if (!cb.querySelector(".ais-code-showmore-bar") && pre.parentElement) {
      const bar = document.createElement("div");
      bar.className = "ais-code-showmore-bar";
      bar.textContent = `Show full code (${linesCount} lines)`;
      bar.addEventListener("click", (e) => {
        e.stopPropagation();
        const isTrunc = pre.classList.toggle("ais-code-truncated");
        bar.textContent = isTrunc ? `Show full code (${linesCount} lines)` : "Collapse code";
      });
      pre.parentElement.appendChild(bar);
    }
    return "done";
  }

  function getTurnPreviewSnippet(turn, idx) {
    const target = turn.querySelector("ms-cmark-node p, ms-cmark-node li, ms-cmark-node h1, ms-cmark-node h2, ms-text-chunk");
    const raw = ((target ? target.textContent : turn.textContent) || "").trim().replace(/\s+/g, " ");
    const snippet = raw.slice(0, 75);
    return `Turn #${idx + 1}${snippet ? ": " + snippet + (raw.length > 75 ? "..." : "") : ""}`;
  }

  function collapseSingleTurn(turn, idx) {
    let bar = turn.querySelector(":scope > .ais-turn-collapse-bar");
    if (!bar) {
      bar = document.createElement("div");
      bar.className = "ais-turn-collapse-bar";
      bar.innerHTML = `<span>${AISPro.escapeHtml(getTurnPreviewSnippet(turn, idx))}</span><strong>Expand</strong>`;
      bar.addEventListener("click", (e) => {
        e.stopPropagation();
        const isCollapsed = turn.classList.contains("ais-turn-is-collapsed");
        if (isCollapsed) {
          expandSingleTurn(turn);
        } else {
          collapseSingleTurn(turn, idx);
        }
      });
      turn.insertBefore(bar, turn.firstChild);
    }
    turn.classList.add("ais-turn-is-collapsed");
    Array.from(turn.children).forEach((ch) => {
      if (!ch.classList.contains("ais-turn-collapse-bar")) {
        ch.classList.add("ais-turn-body-hidden");
      }
    });
    const strong = bar.querySelector("strong");
    if (strong) strong.textContent = "Expand";
  }

  function expandSingleTurn(turn) {
    turn.classList.remove("ais-turn-is-collapsed");
    Array.from(turn.children).forEach((ch) => {
      ch.classList.remove("ais-turn-body-hidden");
    });
    const bar = turn.querySelector(":scope > .ais-turn-collapse-bar");
    if (bar) bar.remove();
  }

  function truncateSingleTurn(turn) {
    turn.classList.add("ais-turn-truncated");
    let bar = turn.querySelector(":scope > .ais-turn-showmore-bar");
    if (!bar) {
      bar = document.createElement("div");
      bar.className = "ais-turn-showmore-bar";
      bar.innerHTML = `<button type="button" class="ais-turn-showmore-btn">Show more</button>`;
      bar.querySelector("button").addEventListener("click", (e) => {
        e.stopPropagation();
        const isTrunc = turn.classList.toggle("ais-turn-truncated");
        e.currentTarget.textContent = isTrunc ? "Show more" : "Show less";
      });
      turn.appendChild(bar);
    }
    const btn = bar.querySelector("button");
    if (btn) btn.textContent = "Show more";
  }

  function untruncateSingleTurn(turn) {
    turn.classList.remove("ais-turn-truncated");
    const bar = turn.querySelector(":scope > .ais-turn-showmore-bar");
    if (bar) bar.remove();
  }

  function getNonCodeTurnMetrics(turn) {
    let text = "";
    const walker = document.createTreeWalker(turn, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        let p = node.parentElement;
        while (p && p !== turn) {
          const tag = p.tagName;
          if (
            tag === "MS-CODE-BLOCK" ||
            tag === "PRE" ||
            p.classList.contains("ais-code-wrapper") ||
            p.classList.contains("ais-turn-controls") ||
            p.classList.contains("ais-turn-showmore-bar") ||
            p.classList.contains("ais-turn-collapse-bar")
          ) {
            return NodeFilter.FILTER_REJECT;
          }
          p = p.parentElement;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let n;
    while ((n = walker.nextNode())) {
      text += n.nodeValue;
    }

    const blocks = turn.querySelectorAll("ms-cmark-node p, ms-cmark-node li, ms-cmark-node h1, ms-cmark-node h2, ms-cmark-node h3, ms-cmark-node blockquote, .ais-repaired-md p, .ais-repaired-md li");
    const rawLineCount = text.trim() ? (text.match(/\n/g) || []).length + 1 : 0;
    const nonCodeLines = Math.max(rawLineCount, blocks.length);

    let codeHeight = 0;
    const codeBoxes = turn.querySelectorAll("ms-code-block, .ais-code-wrapper");
    for (let i = 0; i < codeBoxes.length; i++) {
      codeHeight += codeBoxes[i].offsetHeight || 0;
    }
    const nonCodeHeight = Math.max(0, (turn.offsetHeight || 0) - codeHeight);

    return { nonCodeLines, nonCodeHeight };
  }

  function findLastModelTurnIndex(turns) {
    for (let i = turns.length - 1; i >= 0; i--) {
      const t = turns[i];
      if (
        t.querySelector('[data-turn-role="Model"], .model-prompt-container, ms-thought-chunk') ||
        /^\s*Model\b/i.test((t.textContent || "").slice(0, 40))
      ) {
        return i;
      }
    }
    return turns.length - 1;
  }

  function wakeHibernatedTurn(turn) {
    if (!turn) return;
    turn.classList.remove("ais-turn-hibernated");
    turn.style.removeProperty("height");
    turn.style.removeProperty("min-height");
  }

  function syncHibernateObserver(enabled) {
    if (!enabled) {
      if (hibernateObserver) {
        hibernateObserver.disconnect();
        hibernateObserver = null;
      }
      observedHibernateTurns = new WeakSet();
      document.querySelectorAll("ms-chat-turn.ais-turn-hibernated").forEach(wakeHibernatedTurn);
      return;
    }
    if (hibernateObserver) return;

    hibernateObserver = new IntersectionObserver(
      (entries) => {
        if (!AISPro.settings.enabled || !AISPro.settings.perfHibernateOffscreen) return;
        for (let i = 0; i < entries.length; i++) {
          const entry = entries[i];
          const turn = entry.target;
          if (entry.isIntersecting) {
            wakeHibernatedTurn(turn);
          } else {
            if (
              turn.classList.contains("ais-turn-recent") ||
              turn.querySelector("textarea") ||
              turn.classList.contains("ais-turn-is-collapsed")
            ) {
              continue;
            }
            if (!turn.classList.contains("ais-turn-hibernated")) {
              const h = turn.offsetHeight;
              if (h > 90) {
                turn.style.height = h + "px";
                turn.style.minHeight = h + "px";
                turn.classList.add("ais-turn-hibernated");
              }
            }
          }
        }
      },
      { rootMargin: "1200px 0px" }
    );
  }

  AISPro.Performance = {
    applyBodyClasses() {
      const s = AISPro.settings;
      document.body.classList.toggle("ais-perf-scroll", Boolean(s.enabled && s.perfScrollIsolation !== false));
      document.body.classList.toggle("ais-perf-input-iso", Boolean(s.enabled && s.perfDebounceInput !== false));
      document.documentElement.dataset.aisBlockLiveTokens =
        s.enabled && s.perfBlockLiveTokenCount !== false ? "1" : "0";
      syncHibernateObserver(Boolean(s.enabled && s.perfHibernateOffscreen));
      syncInlineFastInput(Boolean(s.enabled && s.perfFastInputBox));
    },

    isGlobalStreaming,

    syncEditFastInputsNow() {
      const s = AISPro.settings;
      syncEditFastInputs(Boolean(s.enabled && s.perfFastInputBox && isInChatView()));
    },

    syncInputOptimization() {
      if (!AISPro.settings.enabled) {
        teardownEditFastInputs();
        teardownInlineFastInput();
        return;
      }
      ensureGlobalDebounceShield();
      syncInlineFastInput(Boolean(AISPro.settings.perfFastInputBox));
    },

    toggleTurnShorten(turn) {
      if (!turn) return;
      if (turn.classList.contains("ais-turn-is-collapsed")) {
        expandSingleTurn(turn);
        return;
      }
      if (turn.classList.contains("ais-turn-truncated")) {
        untruncateSingleTurn(turn);
        return;
      }
      const turns = Array.from(document.querySelectorAll("ms-chat-turn"));
      const idx = Math.max(0, turns.indexOf(turn));
      if (AISPro.settings.turnAutoMode === "collapse") {
        collapseSingleTurn(turn, idx);
      } else {
        truncateSingleTurn(turn);
      }
      handledTurns.add(turn);
    },

    processAll() {
      const s = AISPro.settings;
      if (!s.enabled || isUserScrolling) return;

      const streamingNow = isGlobalStreaming();
      document.body.classList.toggle("ais-is-streaming", streamingNow);
      if (wasGlobalStreaming && !streamingNow) {
        window.dispatchEvent(new CustomEvent("ais-allow-token-count"));
      }
      wasGlobalStreaming = streamingNow;

      const turns = Array.from(document.querySelectorAll("ms-chat-turn"));
      const keepRecent = Math.max(1, Number(s.perfKeepRecentTurns) || 4);
      const cutoff = Math.max(0, turns.length - keepRecent);
      const lastModelIdx = findLastModelTurnIndex(turns);
      const turnsChanged = turns.length !== lastTurnCount;
      lastTurnCount = turns.length;

      const codeMode = s.codeAutoMode || "truncate";
      const codeMaxLines = Math.max(5, Number(s.codeAutoLines) || 45);
      const turnMode = s.turnAutoMode || "off";
      const turnMaxLines = Math.max(6, Number(s.turnAutoLines) || 24);
      let needsCodeRetry = false;

      for (let i = 0; i < turns.length; i++) {
        const turn = turns[i];
        const isLastTurn = i === turns.length - 1;
        const isRecent = i >= cutoff;
        if (turn.classList.contains("ais-turn-recent") !== isRecent) {
          turn.classList.toggle("ais-turn-recent", isRecent);
        }

        if (isTurnStreaming(turn, isLastTurn)) continue;

        if (s.perfHibernateOffscreen && hibernateObserver && !isRecent && !observedHibernateTurns.has(turn)) {
          observedHibernateTurns.add(turn);
          hibernateObserver.observe(turn);
        }

        // 1. Code block auto-collapse or auto-truncate ("Show more")
        if (codeMode !== "off") {
          const nativeBlocks = turn.querySelectorAll("ms-code-block");
          for (let j = 0; j < nativeBlocks.length; j++) {
            const cb = nativeBlocks[j];
            if (handledCodes.has(cb)) continue;
            const pre = cb.querySelector("pre");
            if (!pre) continue;
            const linesCount = (pre.textContent || "").split(/\r?\n/).length;
            if (linesCount < codeMaxLines) continue;

            if (codeMode === "collapse") {
              const res = applyNativeCodeCollapse(cb, pre, linesCount);
              if (res === "retry") {
                needsCodeRetry = true;
              } else {
                handledCodes.add(cb);
              }
            } else if (codeMode === "truncate") {
              handledCodes.add(cb);
              applyCodeTruncate(cb, pre, linesCount);
            }
          }

          const customPres = turn.querySelectorAll(".ais-code-wrapper pre");
          for (let j = 0; j < customPres.length; j++) {
            const pre = customPres[j];
            if (handledCodes.has(pre)) continue;
            const linesCount = (pre.textContent || "").split(/\r?\n/).length;
            if (linesCount >= codeMaxLines) {
              handledCodes.add(pre);
              applyCodeTruncate(pre.parentElement, pre, linesCount);
            }
          }
        }

        // 2. Message auto-collapse or auto-truncate (non-code text only, never on last AI turn)
        const isProtectedTurn = isRecent || isLastTurn || i >= lastModelIdx;
        if (turnMode !== "off" && !isProtectedTurn && !handledTurns.has(turn)) {
          const { nonCodeLines, nonCodeHeight } = getNonCodeTurnMetrics(turn);
          const estNonCodeLines = Math.max(nonCodeLines, Math.round(nonCodeHeight / 24));
          if (turnMode === "collapse" && turnsChanged) {
            if (estNonCodeLines >= turnMaxLines && nonCodeHeight > 130) {
              handledTurns.add(turn);
              collapseSingleTurn(turn, i);
            }
          } else if (turnMode === "truncate") {
            if (estNonCodeLines >= turnMaxLines && nonCodeHeight > 260) {
              handledTurns.add(turn);
              truncateSingleTurn(turn);
            }
          }
        }
      }

      if (needsCodeRetry) {
        clearTimeout(codeRetryTimer);
        codeRetryTimer = setTimeout(() => {
          if (AISPro.Performance) AISPro.Performance.processAll();
        }, 450);
      }
    },

    resetCodeState() {
      handledCodes = new WeakSet();
      codeAttempts = new WeakMap();
    },

    resetTurnState() {
      handledTurns = new WeakSet();
    },

    expandAllCode() {
      document.querySelectorAll('ms-code-block button[data-test-id="expand-icon-button"]').forEach((btn) => {
        if (/expand_more/i.test(btn.textContent || "")) btn.click();
      });
      document.querySelectorAll(".ais-code-truncated").forEach((pre) => pre.classList.remove("ais-code-truncated"));
      document.querySelectorAll(".ais-code-showmore-bar").forEach((bar) => {
        bar.textContent = "Show less";
      });
    },

    collapseAllCode() {
      document.querySelectorAll("ms-code-block").forEach((cb) => {
        handledCodes.add(cb);
        const btn = findNativeCodeExpandBtn(cb);
        if (btn) {
          if (/expand_less/i.test(btn.textContent || "")) btn.click();
          return;
        }
        const pre = cb.querySelector("pre");
        if (pre) {
          const linesCount = (pre.textContent || "").split(/\r?\n/).length;
          applyCodeTruncate(cb, pre, linesCount);
        }
      });
      document.querySelectorAll(".ais-code-wrapper pre").forEach((pre) => {
        handledCodes.add(pre);
        const linesCount = (pre.textContent || "").split(/\r?\n/).length;
        applyCodeTruncate(pre.parentElement, pre, linesCount);
      });
    },

    expandAllTurns() {
      document.querySelectorAll("ms-chat-turn").forEach((turn) => {
        expandSingleTurn(turn);
        untruncateSingleTurn(turn);
      });
    },

    collapseAllTurns() {
      const turns = Array.from(document.querySelectorAll("ms-chat-turn"));
      turns.forEach((turn, idx) => {
        handledTurns.add(turn);
        if (AISPro.settings.turnAutoMode === "truncate") {
          truncateSingleTurn(turn);
        } else {
          collapseSingleTurn(turn, idx);
        }
      });
    }
  };
})(window);