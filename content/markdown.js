(function (root) {
  "use strict";

  const AISPro = (root.__AISPro = root.__AISPro || {});
  const t = (k, v) => (root.__AIS_I18N ? root.__AIS_I18N.t(k, v, AISPro.settings.uiLanguage) : k);
  const processedRaw = new WeakSet();
  const processedNested = new WeakSet();
  const injectedMergeBtn = new WeakSet();
  const injectedJumpBtns = new WeakSet();
  const injectedTurnNav = new WeakSet();
  let jumpListenerBound = false;

  function ensureJumpListener() {
    if (jumpListenerBound) return;
    jumpListenerBound = true;
    document.addEventListener(
      "click",
      (e) => {
        const turnBtn = e.target.closest(".ais-turn-jump-btn");
        if (turnBtn) {
          e.preventDefault();
          e.stopPropagation();
          const turn = turnBtn.closest("ms-chat-turn");
          if (!turn) return;
          const action = turnBtn.getAttribute("data-action");
          if (action === "shorten") {
            if (AISPro.Performance) AISPro.Performance.toggleTurnShorten(turn);
          } else {
            turn.scrollIntoView({
              behavior: "smooth",
              block: action === "bottom" ? "end" : "start"
            });
          }
          return;
        }

        const btn = e.target.closest(".ais-code-jump-btn, .ais-code-bottom-btn");
        if (!btn) return;
        e.preventDefault();
        e.stopPropagation();
        const block = btn.closest("ms-code-block, .ais-code-wrapper");
        if (!block) return;
        const edge = btn.getAttribute("data-edge") === "bottom" ? "bottom" : "top";
        const pre = block.querySelector("pre");
        if (edge === "top") {
          if (pre) pre.scrollTo({ top: 0, behavior: "smooth" });
          block.scrollIntoView({ behavior: "smooth", block: "start" });
        } else {
          if (pre) pre.scrollTo({ top: pre.scrollHeight, behavior: "smooth" });
          block.scrollIntoView({ behavior: "smooth", block: "end" });
        }
      },
      true
    );
  }

  /**
   * Balances nested markdown code fences (e.g. ```markdown containing ```bash ... ```)
   * by upgrading outer fences to 4+ backticks whenever inner fenced blocks exist.
   */
  function balanceNestedFences(md) {
    const lines = md.replace(/\r\n/g, "\n").split("\n");
    const out = [];
    let i = 0;

    while (i < lines.length) {
      const openMatch = lines[i].match(/^(\s*)(`{3,})\s*([a-zA-Z0-9_+#.-]*)\s*$/);
      if (!openMatch) {
        out.push(lines[i]);
        i++;
        continue;
      }

      const indent = openMatch[1];
      const fence = openMatch[2];
      const lang = (openMatch[3] || "").toLowerCase();
      const isMdContainer = lang === "markdown" || lang === "md" || lang === "mdx";

      if (!isMdContainer) {
        out.push(lines[i]);
        i++;
        while (i < lines.length) {
          out.push(lines[i]);
          if (new RegExp("^\\s*" + fence + "\\s*$").test(lines[i])) {
            i++;
            break;
          }
          i++;
        }
        continue;
      }

      const innerLines = [];
      let j = i + 1;
      let innerCodeOpen = false;
      let innerFenceLen = 3;
      let maxInnerBackticks = fence.length;

      while (j < lines.length) {
        const line = lines[j];
        const innerOpen = line.match(/^\s*(`{3,})\s*([a-zA-Z0-9_+#.-]+)\s*$/);
        const bareClose = line.match(/^\s*(`{3,})\s*$/);

        if (!innerCodeOpen && innerOpen) {
          innerCodeOpen = true;
          innerFenceLen = innerOpen[1].length;
          if (innerFenceLen > maxInnerBackticks) maxInnerBackticks = innerFenceLen;
          innerLines.push(line);
          j++;
          continue;
        }

        if (innerCodeOpen && bareClose && bareClose[1].length >= innerFenceLen) {
          innerCodeOpen = false;
          if (bareClose[1].length > maxInnerBackticks) maxInnerBackticks = bareClose[1].length;
          innerLines.push(line);
          j++;
          continue;
        }

        if (!innerCodeOpen && bareClose && bareClose[1].length >= fence.length) {
          let remainingBare = 0;
          for (let k = j + 1; k < lines.length; k++) {
            if (/^\s*`{3,}\s*$/.test(lines[k])) remainingBare++;
            if (/^\s*`{3,}\s*[a-zA-Z0-9_+#.-]+\s*$/.test(lines[k])) break;
          }
          if (remainingBare > 0 && remainingBare % 2 === 0) {
            innerCodeOpen = true;
            innerFenceLen = bareClose[1].length;
            innerLines.push(line);
            j++;
            continue;
          }
          j++;
          break;
        }

        innerLines.push(line);
        j++;
      }

      const outerTicks = "`".repeat(Math.max(fence.length, maxInnerBackticks + 1));
      out.push(`${indent}${outerTicks}${openMatch[3]}`);
      for (const l of innerLines) out.push(l);
      out.push(`${indent}${outerTicks}`);
      i = j;
    }

    return out.join("\n");
  }

  function highlightCode(code, lang) {
    const escaped = AISPro.escapeHtml(code);
    const l = (lang || "").toLowerCase();
    if (!l || l === "text" || l === "plain" || l === "txt") return escaped;

    const tokenRegex =
      /(&quot;.*?&quot;|&#39;.*?&#39;|`[^`\n]*`|\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/|\b(?:const|let|var|function|return|if|else|for|while|switch|case|break|import|from|export|default|class|extends|new|try|catch|finally|async|await|def|elif|pass|with|as|in|not|and|or|true|false|null|undefined|None|True|False|public|private|interface|type|enum|struct|impl|fn|pub|use|sudo|apt|npm|pip|git|docker)\b|\b\d+(?:\.\d+)?\b)/g;

    return escaped.replace(tokenRegex, (match) => {
      if (match.startsWith("//") || match.startsWith("/*") || (match.startsWith("#") && !match.startsWith("&#"))) {
        return `<span class="ais-tok-com">${match}</span>`;
      }
      if (match.startsWith("&quot;") || match.startsWith("&#39;") || match.startsWith("`")) {
        return `<span class="ais-tok-str">${match}</span>`;
      }
      if (/^\d/.test(match)) {
        return `<span class="ais-tok-num">${match}</span>`;
      }
      return `<span class="ais-tok-kw">${match}</span>`;
    });
  }

  function renderCodeBoxHtml(code, lang) {
    ensureJumpListener();
    const displayLang = AISPro.escapeHtml(lang || "code");
    const highlighted = highlightCode(code, lang);
    const encodedRaw = AISPro.escapeHtml(encodeURIComponent(code));
    const linesCount = (code || "").split(/\r?\n/).length;
    const headerJump = `<button type="button" class="ais-code-jump-btn" data-edge="top" title="${AISPro.escapeHtml(t("code_jump_start"))}">↑</button><button type="button" class="ais-code-jump-btn" data-edge="bottom" title="${AISPro.escapeHtml(t("code_jump_end"))}">↓</button>`;
    const bottomNav =
      linesCount >= 16
        ? `<div class="ais-code-bottom-nav"><button type="button" class="ais-code-bottom-btn" data-edge="top">${AISPro.escapeHtml(t("code_top_btn"))}</button></div>`
        : "";
    return `
      <div class="ais-code-wrapper" data-raw-code="${encodedRaw}">
        <div class="ais-code-header">
          <span class="ais-code-lang">${displayLang}</span>
          <div class="ais-code-actions">
            ${headerJump}
            <button type="button" class="ais-code-btn ais-copy-code-btn">${AISPro.escapeHtml(t("code_copy"))}</button>
          </div>
        </div>
        <pre><code>${highlighted}</code></pre>
        ${bottomNav}
      </div>
    `;
  }

  function renderInline(text) {
    const codeTokens = [];
    let working = text.replace(/`([^`\n]+)`/g, (_, inner) => {
      const idx = codeTokens.length;
      codeTokens.push(`<code>${AISPro.escapeHtml(inner)}</code>`);
      return `\u0000ICODE${idx}\u0000`;
    });

    working = AISPro.escapeHtml(working);
    working = working.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) => {
      return `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    });
    working = working.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    working = working.replace(/__([^_]+)__/g, "<strong>$1</strong>");
    working = working.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
    working = working.replace(/\u0000ICODE(\d+)\u0000/g, (_, idx) => codeTokens[Number(idx)] || "");
    return working;
  }

  function renderMarkdown(rawMd) {
    const balanced = balanceNestedFences(rawMd);
    const lines = balanced.split("\n");
    const blocks = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      const fenceMatch = line.match(/^\s*(`{3,}|~{3,})\s*([a-zA-Z0-9_+#.-]*)\s*$/);
      if (fenceMatch) {
        const fenceChar = fenceMatch[1][0];
        const fenceLen = fenceMatch[1].length;
        const lang = fenceMatch[2] || "";
        const codeLines = [];
        i++;
        const closeRe = new RegExp(`^\\s*\\${fenceChar}{${fenceLen},}\\s*$`);
        while (i < lines.length && !closeRe.test(lines[i])) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++;
        blocks.push(renderCodeBoxHtml(codeLines.join("\n"), lang));
        continue;
      }

      if (!line.trim()) {
        i++;
        continue;
      }

      const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        blocks.push(`<h${level}>${renderInline(headingMatch[2].trim())}</h${level}>`);
        i++;
        continue;
      }

      if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
        blocks.push("<hr>");
        i++;
        continue;
      }

      if (/^\s*>\s?/.test(line)) {
        const quoteLines = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          quoteLines.push(lines[i].replace(/^\s*>\s?/, ""));
          i++;
        }
        blocks.push(`<blockquote><p>${renderInline(quoteLines.join("<br>"))}</p></blockquote>`);
        continue;
      }

      if (
        line.includes("|") &&
        i + 1 < lines.length &&
        /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])
      ) {
        const parseRow = (r) =>
          r.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
        const headers = parseRow(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
          rows.push(parseRow(lines[i]));
          i++;
        }
        let tbl = "<table><thead><tr>";
        for (const h of headers) tbl += `<th>${renderInline(h)}</th>`;
        tbl += "</tr></thead><tbody>";
        for (const r of rows) {
          tbl += "<tr>";
          for (let c = 0; c < headers.length; c++) {
            tbl += `<td>${renderInline(r[c] || "")}</td>`;
          }
          tbl += "</tr>";
        }
        tbl += "</tbody></table>";
        blocks.push(tbl);
        continue;
      }

      const ulMatch = line.match(/^\s*[-*+]\s+(.*)$/);
      const olMatch = line.match(/^\s*\d+\.\s+(.*)$/);
      if (ulMatch || olMatch) {
        const isOl = Boolean(olMatch);
        const tag = isOl ? "ol" : "ul";
        const itemRe = isOl ? /^\s*\d+\.\s+(.*)$/ : /^\s*[-*+]\s+(.*)$/;
        const items = [];
        while (i < lines.length) {
          const m = lines[i].match(itemRe);
          if (!m) break;
          items.push(`<li>${renderInline(m[1])}</li>`);
          i++;
        }
        blocks.push(`<${tag}>${items.join("")}</${tag}>`);
        continue;
      }

      const pLines = [];
      while (
        i < lines.length &&
        lines[i].trim() !== "" &&
        !/^\s*(`{3,}|~{3,})/.test(lines[i]) &&
        !/^#{1,6}\s+/.test(lines[i]) &&
        !/^\s*>\s?/.test(lines[i]) &&
        !/^\s*[-*+]\s+/.test(lines[i]) &&
        !/^\s*\d+\.\s+/.test(lines[i])
      ) {
        pLines.push(lines[i]);
        i++;
      }
      blocks.push(`<p>${renderInline(pLines.join("\n")).replace(/\n/g, "<br>")}</p>`);
    }

    return blocks.join("\n");
  }

  function bindRepairedActions(container, originalEl) {
    container.addEventListener("click", async (e) => {
      const copyBtn = e.target.closest(".ais-copy-code-btn");
      if (copyBtn) {
        const wrapper = copyBtn.closest(".ais-code-wrapper");
        const encoded = wrapper ? wrapper.getAttribute("data-raw-code") : "";
        if (encoded && (await AISPro.copyText(decodeURIComponent(encoded)))) {
          copyBtn.textContent = t("code_copied");
          setTimeout(() => { copyBtn.textContent = t("code_copy"); }, 1500);
        }
        return;
      }

      const toggleBtn = e.target.closest(".ais-repaired-md-badge");
      if (toggleBtn && originalEl) {
        const showingRaw = !originalEl.classList.contains("ais-raw-hidden");
        if (showingRaw) {
          originalEl.classList.add("ais-raw-hidden");
          container.querySelector(".ais-repaired-body").style.display = "block";
          toggleBtn.textContent = t("badge_raw_repaired");
        } else {
          originalEl.classList.remove("ais-raw-hidden");
          container.querySelector(".ais-repaired-body").style.display = "none";
          toggleBtn.textContent = t("badge_raw_original");
        }
      }
    });
  }

  function looksLikeUnrenderedMarkdown(node) {
    if (!node || !node.isConnected) return false;
    if (node.querySelector("ms-code-block, pre, h1, h2, h3, table, .ais-repaired-md")) return false;
    const text = node.textContent || "";
    if (text.length < 90) return false;

    const hasFences = /(?:^|\n)\s*```[a-zA-Z0-9_+#.-]*[\s\S]*?\n\s*```/.test(text);
    const hasHeadingAndBold = /(?:^|\n)#{1,4}\s+\S/.test(text) && /\*\*[^*\n]+\*\*/.test(text);
    const fenceCount = (text.match(/(?:^|\n)\s*```/g) || []).length;

    return hasFences || fenceCount >= 2 || hasHeadingAndBold;
  }

  function extractCodeBlockInfo(msCodeBlock) {
    const pre = msCodeBlock.querySelector("pre");
    const codeText = pre ? pre.textContent || "" : "";
    let lang = "";
    const langEl = msCodeBlock.querySelector(".language, [class*='lang'], header span, .header span, mat-panel-title");
    if (langEl) {
      lang = (langEl.textContent || "").trim().toLowerCase();
    }
    if (!lang) {
      const codeEl = msCodeBlock.querySelector("code[class*='language-']");
      if (codeEl) {
        const m = codeEl.className.match(/language-([a-zA-Z0-9_+-]+)/);
        if (m) lang = m[1].toLowerCase();
      }
    }
    return { lang, codeText };
  }

  function mergeBrokenMarkdownBlock(startCodeBlock) {
    const parent = startCodeBlock.parentElement;
    if (!parent) return false;

    const { lang, codeText } = extractCodeBlockInfo(startCodeBlock);
    const siblings = Array.from(parent.children);
    const startIdx = siblings.indexOf(startCodeBlock);
    if (startIdx === -1) return false;

    const collectedNodes = [startCodeBlock];
    const parts = [codeText];
    let lastRelevantCount = 1;

    for (let i = startIdx + 1; i < siblings.length; i++) {
      const sib = siblings[i];
      if (sib.classList.contains("ais-repaired-md")) break;

      if (sib.tagName === "MS-CODE-BLOCK") {
        const sub = extractCodeBlockInfo(sib);
        parts.push("\n```" + (sub.lang || "") + "\n" + sub.codeText + "\n```\n");
        collectedNodes.push(sib);
        lastRelevantCount = collectedNodes.length;
      } else {
        const txt = (sib.textContent || "").trim();
        const hasStrayFence = /```/.test(txt);
        const looksLikeMdLeak =
          hasStrayFence ||
          /^#{1,6}\s+/.test(txt) ||
          /^\s*[-*]\s+/.test(txt);

        if (!looksLikeMdLeak) break;

        parts.push("\n" + txt + "\n");
        collectedNodes.push(sib);
        if (hasStrayFence) {
          lastRelevantCount = collectedNodes.length;
          if (/```\s*$/.test(txt)) break;
        }
      }
    }

    collectedNodes.length = lastRelevantCount;
    parts.length = lastRelevantCount;

    if (collectedNodes.length <= 1) {
      AISPro.showToast(t("toast_no_fragments"));
      return false;
    }

    const combined = parts.join("\n").replace(/\n```\s*$/g, "").trim();
    const wrapper = document.createElement("div");
    wrapper.className = "ais-repaired-md";
    wrapper.innerHTML = `
      <div class="ais-repaired-md-badge">${AISPro.escapeHtml(t("badge_nested_unified"))}</div>
      <div class="ais-repaired-body">${renderCodeBoxHtml(combined, lang || "markdown")}</div>
    `;

    for (const node of collectedNodes) {
      node.classList.add("ais-raw-hidden");
    }
    startCodeBlock.parentElement.insertBefore(wrapper, startCodeBlock);

    wrapper.addEventListener("click", async (e) => {
      const copyBtn = e.target.closest(".ais-copy-code-btn");
      if (copyBtn) {
        const box = copyBtn.closest(".ais-code-wrapper");
        const encoded = box ? box.getAttribute("data-raw-code") : "";
        if (encoded && (await AISPro.copyText(decodeURIComponent(encoded)))) {
          copyBtn.textContent = t("code_copied");
          setTimeout(() => { copyBtn.textContent = t("code_copy"); }, 1500);
        }
        return;
      }
      const badge = e.target.closest(".ais-repaired-md-badge");
      if (badge) {
        const isCurrentlyUnified = startCodeBlock.classList.contains("ais-raw-hidden");
        const nextShowUnified = !isCurrentlyUnified;
        for (const node of collectedNodes) {
          node.classList.toggle("ais-raw-hidden", nextShowUnified);
        }
        wrapper.querySelector(".ais-repaired-body").style.display = nextShowUnified ? "block" : "none";
        badge.textContent = t(nextShowUnified ? "badge_nested_unified" : "badge_nested_original");
      }
    });

    return true;
  }

  function isTurnStreaming(turn) {
    if (!turn || !turn.isConnected) return false;
    if (turn.querySelector('[aria-label*="Stop"], .streaming, mat-spinner')) return true;
    if (AISPro.Performance && AISPro.Performance.isGlobalStreaming && AISPro.Performance.isGlobalStreaming()) {
      const turns = document.querySelectorAll("ms-chat-turn");
      if (turns.length > 0 && turns[turns.length - 1] === turn) return true;
    }
    return false;
  }

  function injectTurnControls(scope) {
    ensureJumpListener();
    const turns = scope.querySelectorAll("ms-chat-turn");
    for (let i = 0; i < turns.length; i++) {
      const turn = turns[i];
      if (injectedTurnNav.has(turn)) continue;
      if (!turn.querySelector(".ais-turn-controls-top")) {
        injectedTurnNav.add(turn);
        const topNav = document.createElement("div");
        topNav.className = "ais-turn-controls ais-turn-controls-top";
        topNav.innerHTML = `
          <button type="button" class="ais-turn-jump-btn" data-action="bottom" title="${AISPro.escapeHtml(t("turn_jump_end"))}">↓</button>
          <button type="button" class="ais-turn-jump-btn" data-action="shorten" title="${AISPro.escapeHtml(t("turn_shorten_btn"))}">⊟</button>
        `;
        turn.insertBefore(topNav, turn.firstChild);

        const bottomNav = document.createElement("div");
        bottomNav.className = "ais-turn-controls ais-turn-controls-bottom";
        bottomNav.innerHTML = `
          <button type="button" class="ais-turn-jump-btn" data-action="top" title="${AISPro.escapeHtml(t("turn_jump_start"))}">↑</button>
        `;
        turn.appendChild(bottomNav);
      }
    }
  }

  AISPro.Markdown = {
    renderMarkdown,
    balanceNestedFences,

    processRoot(rootEl) {
      const s = AISPro.settings;
      if (!s.enabled) return;

      const scope = rootEl && rootEl.querySelectorAll ? rootEl : document;

      if (AISPro.SettingsUI && AISPro.SettingsUI.syncHeaderDock) {
        AISPro.SettingsUI.syncHeaderDock();
      }

      if (s.showTurnControls !== false) {
        injectTurnControls(scope);
      }

      if (s.fixRawMarkdown) {
        const chunks = scope.querySelectorAll("ms-chat-turn ms-text-chunk, ms-chat-turn ms-cmark-node");
        for (let i = 0; i < chunks.length; i++) {
          const chunk = chunks[i];
          if (processedRaw.has(chunk)) continue;
          const turn = chunk.closest("ms-chat-turn");
          if (isTurnStreaming(turn)) continue;

          if (looksLikeUnrenderedMarkdown(chunk)) {
            processedRaw.add(chunk);
            const rawText = chunk.textContent || "";
            const html = renderMarkdown(rawText);

            const container = document.createElement("div");
            container.className = "ais-repaired-md";
            container.innerHTML = `
              <div class="ais-repaired-md-badge">${AISPro.escapeHtml(t("badge_raw_repaired"))}</div>
              <div class="ais-repaired-body">${html}</div>
            `;

            chunk.classList.add("ais-raw-hidden");
            chunk.parentElement.insertBefore(container, chunk.nextSibling);
            bindRepairedActions(container, chunk);

            if (AISPro.Bidi) {
              AISPro.Bidi.processRoot(container);
            }
          }
        }
      }

      if (s.fixNestedMarkdown || s.showManualMergeBtn || s.showCodeJumpButtons !== false) {
        const codeBlocks = scope.querySelectorAll("ms-chat-turn ms-code-block");
        for (let i = 0; i < codeBlocks.length; i++) {
          const cb = codeBlocks[i];
          const turn = cb.closest("ms-chat-turn");
          if (isTurnStreaming(turn)) continue;

          const { lang, codeText } = extractCodeBlockInfo(cb);
          const isMdLike =
            lang === "markdown" ||
            lang === "md" ||
            lang === "mdx" ||
            (/^#\s+.+/m.test(codeText) && cb.nextElementSibling && cb.nextElementSibling.tagName === "MS-CODE-BLOCK");

          if (s.fixNestedMarkdown && !processedNested.has(cb) && isMdLike) {
            const nextSib = cb.nextElementSibling;
            if (
              nextSib &&
              !nextSib.classList.contains("ais-repaired-md") &&
              (nextSib.tagName === "MS-CODE-BLOCK" || /```/.test(nextSib.textContent || ""))
            ) {
              processedNested.add(cb);
              mergeBrokenMarkdownBlock(cb);
              continue;
            }
          }

          if (s.showCodeJumpButtons !== false && !injectedJumpBtns.has(cb)) {
            ensureJumpListener();
            const actionsWrap =
              cb.querySelector(".projected-actions-wrapper") ||
              cb.querySelector("header, .header, .code-header, [class*='header'], mat-expansion-panel-header");
            if (actionsWrap) {
              injectedJumpBtns.add(cb);
              const grp = document.createElement("span");
              grp.className = "ais-code-jump-group";
              grp.innerHTML = `<button type="button" class="ais-code-jump-btn" data-edge="top" title="${AISPro.escapeHtml(t("code_jump_start"))}">↑</button><button type="button" class="ais-code-jump-btn" data-edge="bottom" title="${AISPro.escapeHtml(t("code_jump_end"))}">↓</button>`;
              actionsWrap.insertBefore(grp, actionsWrap.firstChild);

              const linesCount = (codeText || "").split(/\r?\n/).length;
              if (linesCount >= 16 && !cb.querySelector(".ais-code-bottom-nav")) {
                const pre = cb.querySelector("pre");
                if (pre && pre.parentElement) {
                  const nav = document.createElement("div");
                  nav.className = "ais-code-bottom-nav";
                  nav.innerHTML = `<button type="button" class="ais-code-bottom-btn" data-edge="top">${AISPro.escapeHtml(t("code_top_btn"))}</button>`;
                  pre.parentElement.appendChild(nav);
                }
              }
            }
          }

          if (s.showManualMergeBtn && !injectedMergeBtn.has(cb)) {
            const nextSib = cb.nextElementSibling;
            const hasPotentialLeak =
              nextSib &&
              !nextSib.classList.contains("ais-repaired-md") &&
              (isMdLike || nextSib.tagName === "MS-CODE-BLOCK" || /```/.test(nextSib.textContent || ""));
            const headerBar = cb.querySelector("header, .header, .code-header, [class*='header']");
            if (headerBar && hasPotentialLeak) {
              injectedMergeBtn.add(cb);
              const btn = document.createElement("button");
              btn.type = "button";
              btn.className = "ais-merge-btn";
              btn.textContent = t("code_unify_btn");
              btn.title = t("code_unify_title");
              btn.addEventListener("click", (e) => {
                e.stopPropagation();
                mergeBrokenMarkdownBlock(cb);
              });
              headerBar.appendChild(btn);
            }
          }
        }
      }
    }
  };
})(window);