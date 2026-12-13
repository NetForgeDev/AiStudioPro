(function (root) {
  "use strict";

  const AISPro = (root.__AISPro = root.__AISPro || {});
  const t = (k, v) => (root.__AIS_I18N ? root.__AIS_I18N.t(k, v, AISPro.settings.uiLanguage) : k);
  const ISOLATED_TYPING_EVENTS = [
    "beforeinput",
    "keydown",
    "keyup",
    "keypress",
    "textInput",
    "compositionstart",
    "compositionupdate",
    "compositionend"
  ];
  function findComposerSendButton() {
    const direct = document.querySelectorAll(
      "ms-run-button button, button.run-button, ms-prompt-input-wrapper button[type='submit'], footer button[type='submit']"
    );
    for (let i = 0; i < direct.length; i++) {
      const btn = direct[i];
      if (!btn.closest("ms-chat-turn") && btn.offsetParent !== null) return btn;
    }
    const allBtns = document.querySelectorAll("button[aria-label]");
    for (let i = 0; i < allBtns.length; i++) {
      const btn = allBtns[i];
      if (btn.closest("ms-chat-turn, .ais-modal-backdrop, .ais-header-dock")) continue;
      const label = (btn.getAttribute("aria-label") || "").trim();
      if (/^(?:run|send)\b/i.test(label) && btn.offsetParent !== null) {
        return btn;
      }
    }
    return null;
  }

  function isButtonDisabled(btn) {
    return !btn || Boolean(btn.disabled) || btn.getAttribute("aria-disabled") === "true";
  }

  let handledCodes = new WeakSet();
  let codeAttempts = new WeakMap();
  let handledTurns = new WeakSet();
  let observedHibernateTurns = new WeakSet();
  const editFastMap = new WeakMap();
  const activeEditPairs = new Set();

  let inlineFastPair = null;
  let hibernateObserver = null;
  let activeDebounceTa = null;
  let lastTurnCount = -1;
  let isUserScrolling = false;
  let wasGlobalStreaming = false;
  let globalHooksBound = false;

  let scrollIdleTimer = null;
  let debounceTimer = null;
  let codeRetryTimer = null;
  let shrinkResizeTimer = null;

  window.addEventListener(
    "scroll",
    () => {
      isUserScrolling = true;
      clearTimeout(scrollIdleTimer);
      scrollIdleTimer = setTimeout(() => {
        isUserScrolling = false;
      }, 120);
    },
    { passive: true, capture: true }
  );

  function findChatScroller() {
    const sample = document.querySelector("ms-chat-turn") || document.querySelector("ms-chat-session");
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
  }

  function withScrollPreserved(fn) {
    const scroller = findChatScroller();
    if (!scroller) {
      fn();
      return;
    }
    const isDoc = scroller === document.documentElement || scroller === document.body;
    const scrollerRect = isDoc ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();

    // Anchor to a visible block whose top is inside the viewport (not a tall turn starting far above)
    const candidates = document.querySelectorAll(
      "ms-chat-turn ms-cmark-node p, ms-chat-turn ms-code-block, ms-chat-turn ms-cmark-node h1, ms-chat-turn ms-cmark-node h2, ms-chat-turn"
    );
    let anchor = null;
    let beforeTop = 0;
    for (let i = 0; i < candidates.length; i++) {
      const el = candidates[i];
      if (el.closest(".ais-turn-hibernated, .ais-turn-body-hidden, .ais-raw-hidden")) continue;
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.top >= scrollerRect.top - 8 && r.top < scrollerRect.bottom - 24) {
        anchor = el;
        beforeTop = r.top;
        break;
      }
    }

    const prevAnchorCss = scroller.style.overflowAnchor;
    scroller.style.overflowAnchor = "none";

    try {
      fn();
      if (anchor && anchor.isConnected) {
        const afterTop = anchor.getBoundingClientRect().top;
        const delta = afterTop - beforeTop;
        if (Math.abs(delta) > 1) {
          scroller.scrollTop += delta;
        }
      }
    } finally {
      requestAnimationFrame(() => {
        if (scroller.isConnected) {
          scroller.style.overflowAnchor = prevAnchorCss;
        }
      });
    }
  }

  function scrollToTurnTopSmooth(targetEl) {
    if (!targetEl || !targetEl.isConnected) return;
    const scroller = findChatScroller();
    if (!scroller) return;
    const isDoc = scroller === document.documentElement || scroller === document.body;
    const viewTop = isDoc ? 0 : scroller.getBoundingClientRect().top;
    const targetTop = scroller.scrollTop + (targetEl.getBoundingClientRect().top - viewTop) - 14;
    scroller.scrollTo({ top: Math.max(0, targetTop), behavior: "smooth" });
  }

  function isGlobalStreaming() {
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

  function isNativeComposerTextarea(el) {
    if (!el || el.tagName !== "TEXTAREA") return false;
    if (el.classList.contains("ais-inline-fast-ta") || el.closest(".ais-modal-backdrop, ms-chat-turn")) {
      return false;
    }
    return Boolean(
      el.closest("ms-autosize-textarea, ms-prompt-input-wrapper, footer, .prompt-input-wrapper") ||
        /type|prompt/i.test(el.getAttribute("aria-label") || "")
    );
  }

  function findNativeComposerTextarea() {
    const candidates = document.querySelectorAll(
      "ms-autosize-textarea textarea, ms-prompt-input-wrapper textarea, .prompt-input-wrapper textarea, footer textarea, textarea[placeholder], textarea[aria-label]"
    );
    for (let i = 0; i < candidates.length; i++) {
      const el = candidates[i];
      if (el.classList.contains("ais-inline-fast-ta") || el.closest("ms-chat-turn, .ais-modal-backdrop")) {
        continue;
      }
      if (el.classList.contains("ais-native-ta-hidden")) {
        return el;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width > 120 && rect.top > window.innerHeight * 0.35) {
        return el;
      }
    }
    return null;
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

  function smartResizeTextarea(ta, maxRatio, allowShrink = false) {
    if (!ta || !ta.isConnected) return;
    const maxH = Math.round(window.innerHeight * maxRatio);
    if (allowShrink) {
      ta.style.height = "auto";
      ta.style.height = Math.min(ta.scrollHeight, maxH) + "px";
      return;
    }
    if (ta.scrollHeight > ta.clientHeight + 2) {
      ta.style.height = Math.min(ta.scrollHeight, maxH) + "px";
    }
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

  function syncPairToNative(pair, allowTokenCount = false) {
    if (!pair || !pair.fastTa.isConnected || !pair.nativeTa.isConnected) return false;
    if (allowTokenCount) {
      window.dispatchEvent(new CustomEvent("ais-allow-token-count"));
    }
    if (pair.nativeTa.value !== pair.fastTa.value) {
      setNativeTextareaValue(pair.nativeTa, pair.fastTa.value);
    }
    return true;
  }

  function teardownPair(pair) {
    if (!pair) return;
    if (pair.nativeTa.isConnected && pair.fastTa.isConnected) {
      if (pair.nativeTa.value !== pair.fastTa.value) {
        setNativeTextareaValue(pair.nativeTa, pair.fastTa.value);
      }
      pair.nativeTa.classList.remove("ais-native-ta-hidden");
    }
    if (pair.hiddenMirrors) {
      pair.hiddenMirrors.forEach((m) => m.classList.remove("ais-native-ta-hidden"));
    }
    if (pair.editParent) pair.editParent.classList.remove("ais-edit-wrapper");
    if (pair.editTurn) pair.editTurn.classList.remove("ais-turn-editing");
    if (pair.fastTa.isConnected) pair.fastTa.remove();
  }

  function createIsolatedFastTextarea(nativeTa, opts) {
    const parent = nativeTa.parentElement;
    const wasFocused = document.activeElement === nativeTa;
    const fastTa = document.createElement("textarea");
    fastTa.className = opts.className;
    fastTa.rows = opts.rows || 1;
    fastTa.setAttribute("dir", "auto");
    fastTa.placeholder = nativeTa.getAttribute("placeholder") || opts.fallbackPlaceholder || "";
    fastTa.setAttribute("aria-label", nativeTa.getAttribute("aria-label") || opts.fallbackLabel || "Input");
    fastTa.value = nativeTa.value || "";
    fastTa.dataset.aisHasText = fastTa.value.trim().length > 0 ? "1" : "0";

    const parentCs = getComputedStyle(parent);
    if (parentCs.display.includes("grid")) {
      const ga = getComputedStyle(nativeTa).gridArea;
      fastTa.style.gridArea = ga && !ga.startsWith("auto") ? ga : "1 / 1";
    }

    const hiddenMirrors = [];
    Array.from(parent.children).forEach((ch) => {
      if (ch !== nativeTa && ch !== fastTa && getComputedStyle(ch).visibility === "hidden") {
        ch.classList.add("ais-native-ta-hidden");
        hiddenMirrors.push(ch);
      }
    });

    const editTurn = opts.isEdit ? parent.closest("ms-chat-turn") : null;
    if (opts.isEdit) {
      parent.classList.add("ais-edit-wrapper");
      if (editTurn) editTurn.classList.add("ais-turn-editing");
    }

    nativeTa.classList.add("ais-native-ta-hidden");
    parent.insertBefore(fastTa, nativeTa);

    ISOLATED_TYPING_EVENTS.forEach((evtName) => {
      fastTa.addEventListener(evtName, (e) => {
        if (evtName === "keydown" && (e.ctrlKey || e.metaKey) && e.key === "Enter") {
          if (opts.onSubmitShortcut) opts.onSubmitShortcut(e, fastTa);
          return;
        }
        e.stopPropagation();
      });
    });

    fastTa.addEventListener("input", (e) => {
      e.stopPropagation();
      if (e.inputType && e.inputType.startsWith("delete")) {
        clearTimeout(shrinkResizeTimer);
        shrinkResizeTimer = setTimeout(() => smartResizeTextarea(fastTa, opts.maxRatio, true), 180);
      } else {
        smartResizeTextarea(fastTa, opts.maxRatio, false);
      }
      if (opts.onInput) opts.onInput(fastTa);
    });

    fastTa.addEventListener("paste", (e) => {
      const cd = e.clipboardData;
      const hasFiles =
        cd &&
        ((cd.files && cd.files.length > 0) ||
          (cd.items && Array.from(cd.items).some((it) => it.kind === "file")));
      if (hasFiles && nativeTa.isConnected) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        try {
          const dt = new DataTransfer();
          if (cd.files && cd.files.length > 0) {
            for (let f = 0; f < cd.files.length; f++) dt.items.add(cd.files[f]);
          } else {
            Array.from(cd.items).forEach((it) => {
              if (it.kind === "file") {
                const file = it.getAsFile();
                if (file) dt.items.add(file);
              }
            });
          }
          nativeTa.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
        } catch (_) {}
        return;
      }
      requestAnimationFrame(() => smartResizeTextarea(fastTa, opts.maxRatio, true));
    });

    if (opts.onBlur) {
      fastTa.addEventListener("blur", () => opts.onBlur(fastTa));
    }

    if (AISPro.Bidi) AISPro.Bidi.processRoot(parent);
    smartResizeTextarea(fastTa, opts.maxRatio, true);
    if (wasFocused || document.activeElement === nativeTa) {
      requestAnimationFrame(() => {
        if (fastTa.isConnected) fastTa.focus({ preventScroll: true });
      });
    }

    return { nativeTa, fastTa, hiddenMirrors, editParent: opts.isEdit ? parent : null, editTurn };
  }

  function ensureGlobalInputHooks() {
    if (globalHooksBound) return;
    globalHooksBound = true;

    // 1. Native composer debounce shield (active when inline fast input is OFF)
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
          isNativeComposerTextarea(e.target) &&
          (activeDebounceTa || debounceTimer)
        ) {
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

    // 2. Capture-phase button sync for Run/Send & Edit-box action buttons
    window.addEventListener(
      "pointerdown",
      (e) => {
        const target = e.target;
        if (!target || !target.closest) return;

        // Flush native debounced composer on button press
        if ((activeDebounceTa || debounceTimer) && target.closest("button, ms-run-button")) {
          flushDebouncedComposer(true);
        }

        // Sync inline main composer before Run/Send click (never match "Rerun" inside ms-chat-turn)
        if (inlineFastPair && inlineFastPair.fastTa.isConnected && !target.closest("ms-chat-turn")) {
          const clickedBtn = target.closest("button, ms-run-button");
          const label = clickedBtn ? (clickedBtn.getAttribute("aria-label") || "").trim() : "";
          const isSendClick =
            clickedBtn &&
            (clickedBtn.matches("ms-run-button, button.run-button") ||
              Boolean(clickedBtn.closest("ms-run-button")) ||
              /^(?:run|send)\b/i.test(label));
          if (isSendClick && inlineFastPair.fastTa.value.trim()) {
            syncPairToNative(inlineFastPair, true);
            const pairRef = inlineFastPair;
            const clearIfSent = () => {
              if (pairRef.fastTa.isConnected && pairRef.nativeTa.value === "") {
                pairRef.fastTa.value = "";
                pairRef.fastTa.dataset.aisHasText = "0";
                smartResizeTextarea(pairRef.fastTa, 0.42, true);
              }
            };
            setTimeout(clearIfSent, 150);
            setTimeout(clearIfSent, 450);
          }
        }

        // Sync any open inline edit box inside the clicked turn
        if (activeEditPairs.size > 0) {
          const turn = target.closest("ms-chat-turn");
          if (turn && target.closest("button")) {
            activeEditPairs.forEach((pair) => {
              if (pair.nativeTa.isConnected && pair.nativeTa.closest("ms-chat-turn") === turn) {
                syncPairToNative(pair, false);
              }
            });
          }
        }
      },
      true
    );
  }

  function teardownEditFastInputs() {
    activeEditPairs.forEach((pair) => {
      teardownPair(pair);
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
        nativeTa.classList.add("ais-native-ta-hidden");
        continue;
      }

      ensureGlobalInputHooks();
      const pair = createIsolatedFastTextarea(nativeTa, {
        isEdit: true,
        className: "ais-inline-fast-ta ais-edit-fast-ta",
        rows: 2,
        maxRatio: 0.55,
        fallbackLabel: "Edit message",
        onSubmitShortcut: (_e, fastTa) => {
          if (nativeTa.value !== fastTa.value) setNativeTextareaValue(nativeTa, fastTa.value);
        },
        onBlur: (fastTa) => {
          if (nativeTa.isConnected && nativeTa.value !== fastTa.value) {
            setNativeTextareaValue(nativeTa, fastTa.value);
          }
        }
      });
      editFastMap.set(nativeTa, pair);
      activeEditPairs.add(pair);
    }
  }

  function teardownInlineFastInput() {
    teardownPair(inlineFastPair);
    inlineFastPair = null;
    document.querySelectorAll(".ais-native-ta-hidden").forEach((el) => {
      if (!el.closest("ms-chat-turn")) el.classList.remove("ais-native-ta-hidden");
    });
  }

  function syncInlineFastInput(enabled) {
    const activeInChat = Boolean(enabled && isInChatView());
    syncEditFastInputs(activeInChat);

    if (!activeInChat) {
      teardownInlineFastInput();
      return;
    }

    if (inlineFastPair && inlineFastPair.fastTa.isConnected && inlineFastPair.nativeTa.isConnected) {
      inlineFastPair.nativeTa.classList.add("ais-native-ta-hidden");
      return;
    }

    const nativeTa = findNativeComposerTextarea();
    if (!nativeTa || !nativeTa.parentElement) {
      teardownInlineFastInput();
      return;
    }

    teardownInlineFastInput();
    ensureGlobalInputHooks();

    inlineFastPair = createIsolatedFastTextarea(nativeTa, {
      className: "ais-inline-fast-ta",
      rows: 1,
      maxRatio: 0.42,
      fallbackPlaceholder: "Start typing a prompt...",
      fallbackLabel: "Prompt input",
      onInput: (fastTa) => {
        const hasText = Boolean(fastTa.value && fastTa.value.trim().length > 0);
        const prevHad = fastTa.dataset.aisHasText === "1";
        if (hasText !== prevHad && nativeTa.isConnected) {
          fastTa.dataset.aisHasText = hasText ? "1" : "0";
          setNativeTextareaValue(nativeTa, hasText ? fastTa.value : "");
        }
      },
      onSubmitShortcut: (e, fastTa) => {
        e.preventDefault();
        e.stopPropagation();
        if (!fastTa.value.trim()) return;
        const pairRef = inlineFastPair;
        syncPairToNative(pairRef, true);

        const verifyCleared = () => {
          if (!pairRef || !pairRef.fastTa.isConnected) return;
          if (pairRef.nativeTa.value === "" || isGlobalStreaming()) {
            pairRef.fastTa.value = "";
            pairRef.fastTa.dataset.aisHasText = "0";
            smartResizeTextarea(pairRef.fastTa, 0.42, true);
          }
        };

        let tries = 0;
        const attemptClick = () => {
          tries++;
          const btn = findComposerSendButton();
          if (btn && !isButtonDisabled(btn)) {
            btn.click();
            setTimeout(verifyCleared, 120);
            setTimeout(verifyCleared, 350);
            setTimeout(verifyCleared, 700);
            return;
          }
          if (tries < 10) {
            setTimeout(attemptClick, 35);
          }
        };
        setTimeout(attemptClick, 30);
      }
    });
  }

  // --- Code & Turn Collapse / Truncation Helpers ---
  function findNativeCodeExpandBtn(cb) {
    return (
      cb.querySelector('button[data-test-id="expand-icon-button"]') ||
      Array.from(cb.querySelectorAll("button")).find((b) => /expand_less|expand_more/i.test(b.textContent || ""))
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
        const scroller = findChatScroller();
        const box = container;
        const turn = box ? box.closest("ms-chat-turn") : null;
        const beforeTop = box ? box.getBoundingClientRect().top : 0;
        const isTrunc = pre.classList.toggle("ais-code-truncated");
        bar.textContent = isTrunc ? t("show_more_lines", { lines: linesCount }) : t("show_less");
        if (isTrunc) {
          requestAnimationFrame(() => scrollToTurnTopSmooth(turn || box));
        } else if (scroller && box) {
          const delta = box.getBoundingClientRect().top - beforeTop;
          if (Math.abs(delta) > 2) scroller.scrollTop += delta;
        }
      });
      pre.parentElement.appendChild(bar);
    }
    if (bar) {
      bar.textContent = pre.classList.contains("ais-code-truncated")
        ? t("show_more_lines", { lines: linesCount })
        : t("show_less");
    }
  }

  function applyNativeCodeCollapse(cb, pre, linesCount) {
    const btn = findNativeCodeExpandBtn(cb);
    if (btn) {
      const txt = (btn.textContent || "").trim().toLowerCase();
      if (txt.includes("expand_more")) return "done";
      if (txt.includes("expand_less")) {
        cb.classList.add("ais-no-anim");
        btn.click();
        setTimeout(() => {
          if (cb.isConnected && /expand_less/i.test(btn.textContent || "")) {
            withScrollPreserved(() => btn.click());
          }
          setTimeout(() => {
            if (cb.isConnected) cb.classList.remove("ais-no-anim");
          }, 80);
        }, 180);
        return "done";
      }
    }
    const tries = (codeAttempts.get(cb) || 0) + 1;
    codeAttempts.set(cb, tries);
    if (tries < 4) return "retry";
    applyCodeTruncate(cb, pre, linesCount);
    return "done";
  }

  function getTurnPreviewSnippet(turn, idx) {
    const target = turn.querySelector("ms-cmark-node p, ms-cmark-node li, ms-cmark-node h1, ms-cmark-node h2, ms-text-chunk");
    const raw = ((target ? target.textContent : turn.textContent) || "").trim().replace(/\s+/g, " ");
    const snippet = raw.slice(0, 75);
    return `${t("turn_label", { num: idx + 1 })}${snippet ? ": " + snippet + (raw.length > 75 ? "..." : "") : ""}`;
  }

  function collapseSingleTurn(turn, idx) {
    let bar = turn.querySelector(":scope > .ais-turn-collapse-bar");
    if (!bar) {
      bar = document.createElement("div");
      bar.className = "ais-turn-collapse-bar";
      bar.innerHTML = `<span>${AISPro.escapeHtml(getTurnPreviewSnippet(turn, idx))}</span><strong>${AISPro.escapeHtml(t("expand"))}</strong>`;
      bar.addEventListener("click", (e) => {
        e.stopPropagation();
        if (turn.classList.contains("ais-turn-is-collapsed")) {
          withScrollPreserved(() => expandSingleTurn(turn));
        } else {
          collapseSingleTurn(turn, idx);
          requestAnimationFrame(() => scrollToTurnTopSmooth(turn));
        }
      });
      turn.insertBefore(bar, turn.firstChild);
    }
    turn.classList.add("ais-turn-is-collapsed");
    Array.from(turn.children).forEach((ch) => {
      if (!ch.classList.contains("ais-turn-collapse-bar")) ch.classList.add("ais-turn-body-hidden");
    });
    const strong = bar.querySelector("strong");
    if (strong) strong.textContent = t("expand");
  }

  function expandSingleTurn(turn) {
    turn.classList.remove("ais-turn-is-collapsed");
    Array.from(turn.children).forEach((ch) => ch.classList.remove("ais-turn-body-hidden"));
    turn.querySelector(":scope > .ais-turn-collapse-bar")?.remove();
  }

  function truncateSingleTurn(turn) {
    turn.classList.add("ais-turn-truncated");
    let bar = turn.querySelector(":scope > .ais-turn-showmore-bar");
    if (!bar) {
      bar = document.createElement("div");
      bar.className = "ais-turn-showmore-bar";
      bar.innerHTML = `<button type="button" class="ais-turn-showmore-btn">${AISPro.escapeHtml(t("show_more"))}</button>`;
      bar.querySelector("button").addEventListener("click", (e) => {
        e.stopPropagation();
        const scroller = findChatScroller();
        const beforeTop = turn.getBoundingClientRect().top;
        const isTrunc = turn.classList.toggle("ais-turn-truncated");
        e.currentTarget.textContent = t(isTrunc ? "show_more" : "show_less");
        if (isTrunc) {
          requestAnimationFrame(() => scrollToTurnTopSmooth(turn));
        } else if (scroller) {
          const delta = turn.getBoundingClientRect().top - beforeTop;
          if (Math.abs(delta) > 2) scroller.scrollTop += delta;
        }
      });
      turn.appendChild(bar);
    }
    const btn = bar.querySelector("button");
    if (btn) btn.textContent = t("show_more");
  }

  function untruncateSingleTurn(turn) {
    turn.classList.remove("ais-turn-truncated");
    turn.querySelector(":scope > .ais-turn-showmore-bar")?.remove();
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
    while ((n = walker.nextNode())) text += n.nodeValue;

    const blocks = turn.querySelectorAll(
      "ms-cmark-node :is(p, li, h1, h2, h3, blockquote), .ais-repaired-md :is(p, li)"
    );
    const rawLineCount = text.trim() ? (text.match(/\n/g) || []).length + 1 : 0;
    let codeHeight = 0;
    turn.querySelectorAll("ms-code-block, .ais-code-wrapper").forEach((el) => {
      codeHeight += el.offsetHeight || 0;
    });
    return {
      nonCodeLines: Math.max(rawLineCount, blocks.length),
      nonCodeHeight: Math.max(0, (turn.offsetHeight || 0) - codeHeight)
    };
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

  // --- Offscreen Turn Hibernation ---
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

    let pendingHibernateQueue = [];
    let hibernateChunkScheduled = false;

    const processHibernateChunk = () => {
      hibernateChunkScheduled = false;
      if (!AISPro.settings.enabled || !AISPro.settings.perfHibernateOffscreen) {
        pendingHibernateQueue = [];
        return;
      }
      if (isUserScrolling) {
        hibernateChunkScheduled = true;
        setTimeout(() => requestAnimationFrame(processHibernateChunk), 300);
        return;
      }
      withScrollPreserved(() => {
        const batch = pendingHibernateQueue.splice(0, 12);
        for (let i = 0; i < batch.length; i++) {
          const { turn, height } = batch[i];
          if (
            !turn.isConnected ||
            turn.classList.contains("ais-turn-recent") ||
            turn.classList.contains("ais-turn-is-collapsed") ||
            turn.classList.contains("ais-turn-hibernated") ||
            turn.classList.contains("ais-turn-editing") ||
            turn.querySelector("textarea")
          ) {
            continue;
          }
          turn.style.height = height + "px";
          turn.style.minHeight = height + "px";
          turn.classList.add("ais-turn-hibernated");
        }
      });
      if (pendingHibernateQueue.length > 0) {
        hibernateChunkScheduled = true;
        requestAnimationFrame(processHibernateChunk);
      }
    };

    hibernateObserver = new IntersectionObserver(
      (entries) => {
        if (!AISPro.settings.enabled || !AISPro.settings.perfHibernateOffscreen) return;
        const toWake = [];
        for (let i = 0; i < entries.length; i++) {
          const entry = entries[i];
          const turn = entry.target;
          if (entry.isIntersecting) {
            toWake.push(turn);
          } else {
            // Use IntersectionObserver's precomputed rect height (zero forced layout reflow!)
            const h = Math.round(entry.boundingClientRect.height || 0);
            if (h > 90 && !turn.classList.contains("ais-turn-hibernated")) {
              pendingHibernateQueue.push({ turn, height: h });
            }
          }
        }

        if (toWake.length > 0) {
          const wakeSet = new Set(toWake);
          if (pendingHibernateQueue.length > 0) {
            pendingHibernateQueue = pendingHibernateQueue.filter((item) => !wakeSet.has(item.turn));
          }
          const wakeChunk = () => {
            withScrollPreserved(() => {
              const slice = toWake.splice(0, 4);
              for (let i = 0; i < slice.length; i++) wakeHibernatedTurn(slice[i]);
            });
            if (toWake.length > 0) requestAnimationFrame(wakeChunk);
          };
          requestAnimationFrame(wakeChunk);
        }

        if (pendingHibernateQueue.length > 0 && !hibernateChunkScheduled) {
          hibernateChunkScheduled = true;
          requestAnimationFrame(processHibernateChunk);
        }
      },
      { rootMargin: "700px 0px" }
    );
  }

  AISPro.Performance = {
    isGlobalStreaming,
    isScrolling: () => isUserScrolling,
    withScrollPreserved,

    applyBodyClasses() {
      const s = AISPro.settings;
      document.body.classList.toggle("ais-perf-scroll", Boolean(s.enabled && s.perfScrollIsolation !== false));
      document.body.classList.toggle("ais-perf-input-iso", Boolean(s.enabled && (s.perfFastInputBox || s.perfDebounceInput !== false)));
      document.documentElement.dataset.aisBlockLiveTokens =
        s.enabled && s.perfBlockLiveTokenCount !== false ? "1" : "0";
      syncHibernateObserver(Boolean(s.enabled && s.perfHibernateOffscreen));
      syncInlineFastInput(Boolean(s.enabled && s.perfFastInputBox));
    },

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
      ensureGlobalInputHooks();
      syncInlineFastInput(Boolean(AISPro.settings.perfFastInputBox));
    },

    toggleTurnShorten(turn) {
      if (!turn) return;
      const scroller = findChatScroller();
      const beforeTop = turn.getBoundingClientRect().top;
      if (turn.classList.contains("ais-turn-is-collapsed")) {
        expandSingleTurn(turn);
      } else if (turn.classList.contains("ais-turn-truncated")) {
        untruncateSingleTurn(turn);
      } else {
        const turns = Array.from(document.querySelectorAll("ms-chat-turn"));
        const idx = Math.max(0, turns.indexOf(turn));
        if (AISPro.settings.turnAutoMode === "collapse") {
          collapseSingleTurn(turn, idx);
        } else {
          truncateSingleTurn(turn);
        }
        handledTurns.add(turn);
      }
      const isShrunk = turn.classList.contains("ais-turn-is-collapsed") || turn.classList.contains("ais-turn-truncated");
      if (isShrunk) {
        requestAnimationFrame(() => scrollToTurnTopSmooth(turn));
      } else if (scroller) {
        const delta = turn.getBoundingClientRect().top - beforeTop;
        if (Math.abs(delta) > 2) scroller.scrollTop += delta;
      }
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

      const scroller = findChatScroller();
      const isDocScroller = !scroller || scroller === document.documentElement || scroller === document.body;
      const scrollerRect = isDocScroller ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
      const viewTop = scrollerRect.top;
      const viewBottom = scrollerRect.bottom;
      const distFromBottom = scroller
        ? scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight
        : 0;
      const allowAutoShrink = distFromBottom < 450;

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
      let autoShrunkVisibleTurn = null;

      const isTurnVisible = (turn) => {
        const r = turn.getBoundingClientRect();
        return r.height > 0 && r.bottom > viewTop + 10 && r.top < viewBottom - 10;
      };

      withScrollPreserved(() => {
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

          if (codeMode !== "off") {
            const visibleNow = distFromBottom >= 120 && isTurnVisible(turn);
            let turnCodeShrunk = false;

            turn.querySelectorAll("ms-code-block").forEach((cb) => {
              if (handledCodes.has(cb)) return;
              const pre = cb.querySelector("pre");
              if (!pre) return;
              const linesCount = (pre.textContent || "").split(/\r?\n/).length;
              if (linesCount < codeMaxLines) return;

              if (codeMode === "collapse") {
                if (applyNativeCodeCollapse(cb, pre, linesCount) === "retry") {
                  needsCodeRetry = true;
                } else {
                  handledCodes.add(cb);
                  turnCodeShrunk = true;
                }
              } else {
                handledCodes.add(cb);
                applyCodeTruncate(cb, pre, linesCount);
                turnCodeShrunk = true;
              }
            });

            turn.querySelectorAll(".ais-code-wrapper pre").forEach((pre) => {
              if (handledCodes.has(pre)) return;
              const linesCount = (pre.textContent || "").split(/\r?\n/).length;
              if (linesCount >= codeMaxLines) {
                handledCodes.add(pre);
                applyCodeTruncate(pre.parentElement, pre, linesCount);
                turnCodeShrunk = true;
              }
            });

            if (visibleNow && turnCodeShrunk && !autoShrunkVisibleTurn) {
              autoShrunkVisibleTurn = turn;
            }
          }

          const isProtectedTurn = isRecent || isLastTurn || i >= lastModelIdx;
          if (turnMode !== "off" && allowAutoShrink && !isProtectedTurn && !handledTurns.has(turn)) {
            const { nonCodeLines, nonCodeHeight } = getNonCodeTurnMetrics(turn);
            const estLines = Math.max(nonCodeLines, Math.round(nonCodeHeight / 24));
            if (turnMode === "collapse" && turnsChanged && estLines >= turnMaxLines && nonCodeHeight > 130) {
              handledTurns.add(turn);
              collapseSingleTurn(turn, i);
              if (distFromBottom >= 120 && isTurnVisible(turn) && !autoShrunkVisibleTurn) {
                autoShrunkVisibleTurn = turn;
              }
            } else if (turnMode === "truncate" && estLines >= turnMaxLines && nonCodeHeight > 260) {
              handledTurns.add(turn);
              truncateSingleTurn(turn);
              if (distFromBottom >= 120 && isTurnVisible(turn) && !autoShrunkVisibleTurn) {
                autoShrunkVisibleTurn = turn;
              }
            }
          }
        }
      });

      if (autoShrunkVisibleTurn) {
        requestAnimationFrame(() => scrollToTurnTopSmooth(autoShrunkVisibleTurn));
      }

      if (needsCodeRetry) {
        clearTimeout(codeRetryTimer);
        codeRetryTimer = setTimeout(() => AISPro.Performance?.processAll(), 450);
      }
    },

    processAddedNodesSync(rootNode) {
      const s = AISPro.settings;
      if (!s.enabled || (s.codeAutoMode || "truncate") !== "truncate") return;
      if (!rootNode || rootNode.nodeType !== 1) return;

      const blocks =
        rootNode.matches && rootNode.matches("ms-code-block")
          ? [rootNode]
          : rootNode.querySelectorAll
            ? rootNode.querySelectorAll("ms-code-block")
            : [];
      if (!blocks || blocks.length === 0) return;

      const codeMaxLines = Math.max(5, Number(s.codeAutoLines) || 45);
      const streaming = isGlobalStreaming();
      const lastTurn = streaming ? document.querySelector("ms-chat-turn:last-child") : null;

      for (let i = 0; i < blocks.length; i++) {
        const cb = blocks[i];
        if (handledCodes.has(cb)) continue;
        if (lastTurn && lastTurn.contains(cb)) continue;
        const pre = cb.querySelector("pre");
        if (!pre) continue;
        const txt = pre.textContent || "";
        if (txt.length < codeMaxLines * 4) continue;
        const linesCount = txt.split(/\r?\n/).length;
        if (linesCount < codeMaxLines) continue;
        handledCodes.add(cb);
        applyCodeTruncate(cb, pre, linesCount);
      }
    },

    resetCodeState() {
      handledCodes = new WeakSet();
      codeAttempts = new WeakMap();
    },

    resetTurnState() {
      handledTurns = new WeakSet();
    },

    refreshUiLabels() {
      document.querySelectorAll(".ais-turn-showmore-btn").forEach((btn) => {
        const turn = btn.closest("ms-chat-turn");
        btn.textContent = t(turn && turn.classList.contains("ais-turn-truncated") ? "show_more" : "show_less");
      });
      document.querySelectorAll(".ais-code-showmore-bar").forEach((bar) => {
        const pre = bar.parentElement ? bar.parentElement.querySelector("pre") : null;
        const linesCount = pre ? (pre.textContent || "").split(/\r?\n/).length : 0;
        const isTrunc = Boolean(pre && pre.classList.contains("ais-code-truncated"));
        bar.textContent = isTrunc ? t("show_more_lines", { lines: linesCount }) : t("show_less");
      });
      document.querySelectorAll(".ais-turn-collapse-bar strong").forEach((el) => {
        const turn = el.closest("ms-chat-turn");
        el.textContent = t(turn && turn.classList.contains("ais-turn-is-collapsed") ? "expand" : "collapse");
      });
    },

    expandAllCode() {
      document.querySelectorAll('ms-code-block button[data-test-id="expand-icon-button"]').forEach((btn) => {
        if (/expand_more/i.test(btn.textContent || "")) btn.click();
      });
      document.querySelectorAll(".ais-code-truncated").forEach((pre) => pre.classList.remove("ais-code-truncated"));
      document.querySelectorAll(".ais-code-showmore-bar").forEach((bar) => {
        bar.textContent = t("show_less");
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
        if (pre) applyCodeTruncate(cb, pre, (pre.textContent || "").split(/\r?\n/).length);
      });
      document.querySelectorAll(".ais-code-wrapper pre").forEach((pre) => {
        handledCodes.add(pre);
        applyCodeTruncate(pre.parentElement, pre, (pre.textContent || "").split(/\r?\n/).length);
      });
    },

    expandAllTurns() {
      document.querySelectorAll("ms-chat-turn").forEach((turn) => {
        wakeHibernatedTurn(turn);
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