(function (root) {
  "use strict";

  const AISPro = (root.__AISPro = root.__AISPro || {});
  const t = (k, v) => (root.__AIS_I18N ? root.__AIS_I18N.t(k, v, AISPro.settings.uiLanguage) : k);
  const processedRaw = new WeakSet();
  const processedNested = new WeakSet();
  const injectedMergeBtn = new WeakSet();
  const injectedJumpBtns = new WeakSet();
  const injectedTurnNav = new WeakSet();
  let lastMoreMenuTurn = null;
  let jumpListenerBound = false;

  function unwrapGoogleRedirectUrl(rawUrl) {
    const str = String(rawUrl || "").trim();
    if (!str) return "";
    try {
      const u = new URL(str);
      if (/(?:^|\.)google\.com$/i.test(u.hostname) && u.pathname === "/url") {
        const real = u.searchParams.get("q") || u.searchParams.get("url");
        if (real) return real;
      }
    } catch (_) {}
    return str;
  }

  function normalizeUrlCompare(u) {
    return String(u || "").trim().replace(/\/+$/, "").toLowerCase();
  }

  const SKIP_SERIALIZE_CLASS = [
    "ais-turn-controls",
    "ais-turn-showmore-bar",
    "ais-turn-collapse-bar",
    "ais-code-bottom-nav",
    "ais-code-jump-group",
    "ais-merge-btn",
    "ais-native-copy-btn",
    "ais-turn-control-btn",
    "ais-repaired-md-badge"
  ];

  function shouldSkipNode(el) {
    const tag = el.tagName;
    if (
      tag === "BUTTON" ||
      tag === "MAT-ICON" ||
      tag === "SCRIPT" ||
      tag === "STYLE" ||
      tag === "MS-CHAT-TURN-OPTIONS" ||
      tag === "MS-THOUGHT-CHUNK"
    ) {
      return true;
    }
    if (el.classList.contains("ais-raw-hidden") || el.classList.contains("thought-container")) {
      return true;
    }
    for (let i = 0; i < SKIP_SERIALIZE_CLASS.length; i++) {
      if (el.classList.contains(SKIP_SERIALIZE_CLASS[i])) return true;
    }
    return false;
  }

  function serializeChildren(el, asMarkdown, preserveNewlines) {
    let out = "";
    for (let i = 0; i < el.childNodes.length; i++) {
      out += serializeDomNode(el.childNodes[i], asMarkdown, preserveNewlines);
    }
    return out;
  }

  function serializeDomNode(node, asMarkdown, preserveNewlines) {
    if (!node) return "";
    if (node.nodeType === 3) {
      let val = (node.nodeValue || "").replace(/[\u2066\u2067\u2068\u2069]/g, "").replace(/\r\n/g, "\n");
      if (!preserveNewlines) {
        val = val.replace(/[ \t]*\n[ \t]*/g, " ");
      }
      return val;
    }
    if (node.nodeType !== 1) return "";
    if (shouldSkipNode(node)) return "";

    const tag = node.tagName;

    if (tag === "BR") return "\n";

    if (tag === "MS-CODE-BLOCK" || node.classList.contains("ais-code-wrapper")) {
      const { lang, codeText } =
        tag === "MS-CODE-BLOCK"
          ? extractCodeBlockInfo(node)
          : {
              lang: (node.querySelector(".ais-code-lang")?.textContent || "").trim(),
              codeText: node.querySelector("pre")?.textContent || ""
            };
      const cleanCode = codeText.replace(/\r\n/g, "\n").replace(/\n+$/, "");
      const fence = /```/.test(cleanCode) ? "````" : "```";
      return asMarkdown ? `\n\n${fence}${lang}\n${cleanCode}\n${fence}\n\n` : `\n\n${cleanCode}\n\n`;
    }

    if (tag === "PRE") {
      const cleanCode = (node.textContent || "").replace(/\r\n/g, "\n").replace(/\n+$/, "");
      return asMarkdown ? `\n\n\`\`\`\n${cleanCode}\n\`\`\`\n\n` : `\n\n${cleanCode}\n\n`;
    }

    if (tag === "CODE") {
      const codeTxt = (node.textContent || "").replace(/[\u2066-\u2069]/g, "");
      return asMarkdown ? "`" + codeTxt + "`" : codeTxt;
    }

    if (tag === "A") {
      const label = serializeChildren(node, asMarkdown, false).trim();
      const href = unwrapGoogleRedirectUrl(node.getAttribute("href"));
      if (!asMarkdown || !href || normalizeUrlCompare(label) === normalizeUrlCompare(href)) {
        return label || href;
      }
      return `[${label}](${href})`;
    }

    if (tag === "STRONG" || tag === "B") {
      const inner = serializeChildren(node, asMarkdown, preserveNewlines);
      return asMarkdown && inner.trim() ? `**${inner}**` : inner;
    }

    if (tag === "EM" || tag === "I") {
      const inner = serializeChildren(node, asMarkdown, preserveNewlines);
      return asMarkdown && inner.trim() ? `*${inner}*` : inner;
    }

    if (/^H[1-6]$/.test(tag)) {
      const inner = serializeChildren(node, asMarkdown, false).trim();
      if (!inner) return "";
      return `\n\n${asMarkdown ? "#".repeat(Number(tag[1])) + " " : ""}${inner}\n\n`;
    }

    if (tag === "UL" || tag === "OL") {
      const items = [];
      let idx = 0;
      for (let i = 0; i < node.children.length; i++) {
        const ch = node.children[i];
        if (ch.tagName !== "LI") continue;
        idx++;
        const line = serializeChildren(ch, asMarkdown, false).replace(/\n{2,}/g, "\n").trim();
        if (line) {
          items.push(asMarkdown ? `${tag === "OL" ? `${idx}.` : "-"} ${line}` : line);
        }
      }
      return items.length > 0 ? `\n\n${items.join("\n")}\n\n` : "";
    }

    if (tag === "BLOCKQUOTE") {
      const inner = serializeChildren(node, asMarkdown, false).trim();
      if (!inner) return "";
      const q = asMarkdown
        ? inner
            .split("\n")
            .map((l) => `> ${l}`)
            .join("\n")
        : inner;
      return `\n\n${q}\n\n`;
    }

    if (tag === "HR") return asMarkdown ? "\n\n---\n\n" : "\n\n";

    if (tag === "TABLE") {
      const rows = Array.from(node.querySelectorAll("tr")).map((tr) =>
        Array.from(tr.children).map((c) => serializeChildren(c, asMarkdown, false).replace(/\n+/g, " ").trim())
      );
      if (rows.length === 0) return "";
      if (asMarkdown) {
        const mdRows = rows.map((r) => `| ${r.join(" | ")} |`);
        if (rows.length > 1) mdRows.splice(1, 0, `| ${rows[0].map(() => "---").join(" | ")} |`);
        return `\n\n${mdRows.join("\n")}\n\n`;
      }
      return `\n\n${rows.map((r) => r.join("\t")).join("\n")}\n\n`;
    }

    if (tag === "P") {
      const inner = serializeChildren(node, asMarkdown, false)
        .split("\n")
        .map((l) => l.trim())
        .join("\n")
        .trim();
      return inner ? `\n\n${inner}\n\n` : "";
    }

    const inner = serializeChildren(node, asMarkdown, preserveNewlines);
    if (tag === "DIV" || tag === "SECTION" || tag === "ARTICLE") {
      const hasBlockChild = Boolean(node.querySelector("p, div, ul, ol, h1, h2, h3, h4, h5, h6, pre, ms-code-block, table, blockquote"));
      if (!hasBlockChild && inner.trim()) {
        return `\n${inner.trim()}\n`;
      }
    }
    return inner;
  }

  function extractCleanTurnText(turn, opts = {}) {
    if (!turn) return "";
    const asMarkdown = opts.asMarkdown !== false;
    const chunks = turn.querySelectorAll("ms-text-chunk");
    const roots = chunks.length > 0 ? Array.from(chunks) : [turn];
    const sections = [];

    for (const chunk of roots) {
      if (chunk.closest("ms-thought-chunk, .thought-container")) continue;
      if (chunk.classList.contains("ais-raw-hidden")) {
        const raw = (chunk.textContent || "").replace(/[\u2066-\u2069]/g, "").replace(/\r\n/g, "\n").trim();
        if (raw) sections.push(raw);
        continue;
      }
      const isPlainUserChunk = !chunk.querySelector("ms-cmark-node");
      const rendered = serializeDomNode(chunk, asMarkdown, isPlainUserChunk)
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      if (rendered) sections.push(rendered);
    }

    return sections.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
  }

  function findChatScrollerFor(el) {
    let p = el ? el.parentElement : null;
    while (p && p !== document.body && p !== document.documentElement) {
      const cs = getComputedStyle(p);
      if (
        (cs.overflowY === "auto" || cs.overflowY === "scroll" || cs.overflowY === "overlay") &&
        p.scrollHeight > p.clientHeight + 20
      ) {
        return p;
      }
      p = p.parentElement;
    }
    return document.scrollingElement || document.documentElement;
  }

  function scrollTargetToEdge(targetEl, edge) {
    if (!targetEl) return;
    const scroller = findChatScrollerFor(targetEl);
    const isDoc = scroller === document.documentElement || scroller === document.body;
    const elRect = targetEl.getBoundingClientRect();
    const viewTop = isDoc ? 0 : scroller.getBoundingClientRect().top;
    const viewHeight = isDoc ? window.innerHeight : scroller.clientHeight;
    const topPos =
      edge === "top"
        ? scroller.scrollTop + (elRect.top - viewTop) - 12
        : scroller.scrollTop + (elRect.bottom - viewTop) - viewHeight + 16;
    scroller.scrollTo({ top: Math.max(0, topPos), behavior: "smooth" });
  }

  function ensureJumpListener() {
    if (jumpListenerBound) return;
    jumpListenerBound = true;

    let lastHoveredTurn = null;
    document.addEventListener(
      "pointerover",
      (e) => {
        const turn = e.target && e.target.closest ? e.target.closest("ms-chat-turn") : null;
        if (!turn || turn === lastHoveredTurn) return;
        lastHoveredTurn = turn;
        if (AISPro.settings.enabled && AISPro.settings.showTurnControls !== false) {
          mountHoverTurnControls(turn);
        }
      },
      { passive: true }
    );

    window.addEventListener(
      "pointerdown",
      (e) => {
        const btn = e.target && e.target.closest ? e.target.closest("ms-chat-turn button") : null;
        if (!btn || btn.closest(".ais-turn-controls, ms-code-block, .ais-code-wrapper")) return;
        const iconTxt = (btn.textContent || "").trim().toLowerCase();
        const aria = (btn.getAttribute("aria-label") || "").toLowerCase();
        if (iconTxt.includes("more_vert") || aria.includes("more") || aria.includes("option")) {
          lastMoreMenuTurn = btn.closest("ms-chat-turn");
        }
      },
      true
    );

    document.addEventListener(
      "click",
      (e) => {
        const menuItem = e.target.closest('.cdk-overlay-pane [role="menuitem"], .cdk-overlay-pane button');
        if (menuItem && lastMoreMenuTurn && lastMoreMenuTurn.isConnected) {
          const itemText = (menuItem.textContent || "").trim().toLowerCase();
          if (itemText.includes("copy as text") || itemText.includes("copy as markdown")) {
            const turnRef = lastMoreMenuTurn;
            const asMarkdown = itemText.includes("markdown");
            setTimeout(() => {
              const clean = extractCleanTurnText(turnRef, { asMarkdown });
              if (clean) AISPro.copyText(clean);
            }, 60);
          }
        }

        const nativeCopyBtn = e.target.closest(".ais-native-copy-btn");
        if (nativeCopyBtn) {
          e.preventDefault();
          e.stopPropagation();
          const turn = nativeCopyBtn.closest("ms-chat-turn");
          if (!turn) return;
          const clean = extractCleanTurnText(turn, { asMarkdown: true });
          if (clean) {
            AISPro.copyText(clean).then((ok) => {
              if (!ok) return;
              const iconEl = nativeCopyBtn.querySelector(".material-symbols-outlined");
              if (iconEl) iconEl.textContent = "check";
              nativeCopyBtn.classList.add("is-copied");
              AISPro.showToast(t("code_copied"), 1500);
              setTimeout(() => {
                if (iconEl) iconEl.textContent = "content_copy";
                nativeCopyBtn.classList.remove("is-copied");
              }, 1500);
            });
          }
          return;
        }

        const turnBtn = e.target.closest(".ais-turn-jump-btn, .ais-turn-control-btn");
        if (turnBtn) {
          e.preventDefault();
          e.stopPropagation();
          const turn = turnBtn.closest("ms-chat-turn");
          if (!turn) return;
          const action = turnBtn.getAttribute("data-action");
          if (action === "shorten") {
            if (AISPro.Performance) AISPro.Performance.toggleTurnShorten(turn);
          } else {
            scrollTargetToEdge(turn, action === "bottom" ? "bottom" : "top");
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
        if (pre && pre.scrollHeight > pre.clientHeight + 4) {
          pre.scrollTop = edge === "top" ? 0 : pre.scrollHeight;
        }
        scrollTargetToEdge(block, edge);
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

  function findNativeTurnMenuHost(turn) {
    const buttons = turn.querySelectorAll("button");
    let moreBtn = null;
    for (let i = 0; i < buttons.length; i++) {
      const b = buttons[i];
      if (b.closest(".ais-turn-controls, .ais-turn-showmore-bar, ms-code-block, .ais-code-wrapper")) continue;
      const iconText = (b.querySelector(".material-symbols-outlined")?.textContent || b.textContent || "").trim().toLowerCase();
      if (iconText === "more_vert") {
        moreBtn = b;
        break;
      }
    }
    if (!moreBtn || !moreBtn.parentElement) return null;

    let anchor = moreBtn;
    let host = null;
    let depth = 0;
    while (anchor.parentElement && anchor.parentElement !== turn && depth < 3) {
      const p = anchor.parentElement;
      if (p.querySelector("ms-text-chunk, ms-cmark-node, .author-label") || p.classList.contains("turn-header")) {
        break;
      }
      const nativeBtns = p.querySelectorAll("button:not(.ais-turn-control-btn):not(.ais-native-copy-btn)");
      if (nativeBtns.length >= 2) {
        host = p;
        break;
      }
      anchor = p;
      depth++;
    }
    return host ? { host, anchor } : null;
  }

  function mountHoverTurnControls(turn) {
    if (!turn || turn.dataset.aisCtrlMounted === "1") return;
    const found = findNativeTurnMenuHost(turn);
    if (!found) return;

    turn.dataset.aisCtrlMounted = "1";
    const { host, anchor } = found;
    const hostRect = host.getBoundingClientRect();
    const turnRect = turn.getBoundingClientRect();
    const barIsAtBottom = hostRect.top - turnRect.top > turnRect.height * 0.45;

    const makeNativeBtn = (extraClass, innerHtml, titleText, actionAttr) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `${extraClass} mat-mdc-tooltip-trigger ms-button-borderless ms-button-icon`;
      btn.setAttribute("ms-button", "");
      btn.setAttribute("variant", "icon-borderless");
      btn.setAttribute("title", titleText);
      btn.setAttribute("aria-label", titleText);
      if (actionAttr) btn.setAttribute("data-action", actionAttr);
      btn.innerHTML = innerHtml;
      return btn;
    };

    if (!host.querySelector(".ais-turn-control-btn")) {
      const upSvg =
        '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="19" x2="12" y2="5"></line><polyline points="5 12 12 5 19 12"></polyline></svg>';
      const downSvg =
        '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"></line><polyline points="19 12 12 19 5 12"></polyline></svg>';
      const shortenSvg =
        '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="7 6 12 11 17 6"></polyline><polyline points="7 18 12 13 17 18"></polyline></svg>';

      const jumpBtn = barIsAtBottom
        ? makeNativeBtn("ais-turn-control-btn", upSvg, t("turn_jump_start"), "top")
        : makeNativeBtn("ais-turn-control-btn", downSvg, t("turn_jump_end"), "bottom");
      const shortenBtn = makeNativeBtn("ais-turn-control-btn", shortenSvg, t("turn_shorten_btn"), "shorten");
      // Insert right before the More (⋮) button wrapper so Rerun/Edit first-child order stays intact
      host.insertBefore(jumpBtn, anchor);
      host.insertBefore(shortenBtn, anchor);
    }

    const hasNativeCopy = Array.from(host.querySelectorAll("button")).some((b) => {
      if (b.classList.contains("ais-native-copy-btn")) return false;
      const iconTxt = (b.querySelector(".material-symbols-outlined")?.textContent || "").trim().toLowerCase();
      const aria = (b.getAttribute("aria-label") || "").toLowerCase();
      return iconTxt === "content_copy" || aria.includes("copy");
    });

    if (!hasNativeCopy && !host.querySelector(".ais-native-copy-btn")) {
      const copyIcon =
        '<span class="material-symbols-outlined notranslate ms-button-icon-symbol" aria-hidden="true">content_copy</span>';
      host.insertBefore(makeNativeBtn("ais-native-copy-btn", copyIcon, t("turn_copy_msg"), ""), anchor);
    }

    if (barIsAtBottom && turnRect.height >= 150 && !turn.querySelector(".ais-turn-controls-top")) {
      const topNav = document.createElement("div");
      topNav.className = "ais-turn-controls ais-turn-controls-top";
      topNav.innerHTML = `<button type="button" class="ais-turn-jump-btn" data-action="bottom" title="${AISPro.escapeHtml(t("turn_jump_end"))}">↓</button>`;
      turn.insertBefore(topNav, turn.firstChild);
    }
  }

  function injectTurnControls(_scope) {
    ensureJumpListener();
  }

  AISPro.Markdown = {
    renderMarkdown,
    balanceNestedFences,

    refreshUiLabels() {
      document.querySelectorAll(".ais-native-copy-btn").forEach((btn) => {
        const label = t("turn_copy_msg");
        btn.title = label;
        btn.setAttribute("aria-label", label);
      });
      document.querySelectorAll(".ais-turn-jump-btn, .ais-turn-control-btn").forEach((btn) => {
        const act = btn.getAttribute("data-action");
        btn.title = t(act === "bottom" ? "turn_jump_end" : act === "shorten" ? "turn_shorten_btn" : "turn_jump_start");
      });
      document.querySelectorAll(".ais-code-jump-btn").forEach((btn) => {
        btn.title = t(btn.getAttribute("data-edge") === "bottom" ? "code_jump_end" : "code_jump_start");
      });
      document.querySelectorAll(".ais-code-bottom-btn").forEach((btn) => {
        btn.textContent = t("code_top_btn");
      });
      document.querySelectorAll(".ais-merge-btn").forEach((btn) => {
        btn.textContent = t("code_unify_btn");
        btn.title = t("code_unify_title");
      });
      document.querySelectorAll(".ais-copy-code-btn").forEach((btn) => {
        if (!btn.textContent.includes("!")) btn.textContent = t("code_copy");
      });
    },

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

      const runMdPass = () => {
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
      };

      if (AISPro.Performance && AISPro.Performance.withScrollPreserved) {
        AISPro.Performance.withScrollPreserved(runMdPass);
      } else {
        runMdPass();
      }
    }
  };
})(window);