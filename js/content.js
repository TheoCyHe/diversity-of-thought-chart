// Reads content/content.md at page load and puts each block into the page.
//
// Block syntax in content.md:   ## any label {#block-id}
// HTML elements ask for a block with  data-c="block-id".
//   - headings, buttons, spans, labels, summaries, figcaptions get the block as one line (inline Markdown)
//   - everything else gets full Markdown (paragraphs, lists, links)
//   - data-c-mode="inline" or "block" overrides the default
// Charts ask for text with Content.text(id, locals) (plain text) or Content.inline(id, locals).
// {{name}} placeholders are filled from Data.placeholders() or from `locals` passed by a chart.
// Missing blocks and unknown placeholders show up in red on the page instead of breaking it.

const Content = (() => {
  const blocks = {};
  const drafts = new Set();
  let vars = {};
  const INLINE_TAGS = new Set(["H1", "H2", "H3", "H4", "H5", "H6", "BUTTON", "SPAN", "LABEL", "SUMMARY",
    "FIGCAPTION", "A", "STRONG", "EM", "LEGEND", "TEXT", "TSPAN", "TITLE", "OPTION", "SMALL", "B"]);
  const BLOCK_RE = /^##\s+.*?\{#([A-Za-z0-9_.-]+)\}\s*$/;

  async function load(url) {
    const r = await fetch(url, { cache: "no-store" });
    if (!r.ok) throw new Error(`Could not load ${url} (${r.status})`);
    parse(await r.text());
    setupMarked();
  }

  function parse(txt) {
    const lines = txt.replace(/\r\n?/g, "\n").split("\n");
    let cur = null, buf = [];
    const flush = () => {
      if (cur === null) return;
      const raw = buf.join("\n");
      if (blocks[cur] !== undefined) console.warn(`content.md: block id "${cur}" appears twice; the later one wins.`);
      if (/<!--\s*DRAFT\s*-->/i.test(raw)) drafts.add(cur); else drafts.delete(cur);
      blocks[cur] = raw.replace(/<!--[\s\S]*?-->/g, "").trim();
    };
    for (const line of lines) {
      const m = line.match(BLOCK_RE);
      if (m) { flush(); cur = m[1]; buf = []; } else if (cur !== null) buf.push(line);
    }
    flush();
  }

  function setupMarked() {
    // "### Title {#some-id}" inside a block gives that heading an id (used by the "how we got this" links).
    marked.use({
      renderer: {
        heading(text, level) {
          const m = text.match(/^(.*?)\s*\{#([A-Za-z0-9_-]+)\}\s*$/);
          if (m) return `<h${level} id="${m[2]}">${m[1]}</h${level}>\n`;
          return `<h${level}>${text}</h${level}>\n`;
        },
      },
    });
  }

  function setVars(v) { vars = v; }
  const has = (id) => blocks[id] !== undefined;
  const isDraft = (id) => drafts.has(id);

  // Fill {{name}}. html=true wraps errors in a red span; html=false leaves the [[...]] text.
  function fill(s, locals = {}, html = true) {
    return s.replace(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g, (_, name) => {
      if (locals[name] !== undefined) return String(locals[name]);
      if (vars[name] !== undefined) return vars[name];
      console.warn(`content.md: unknown placeholder {{${name}}}`);
      return html ? `<span class="c-error">[[unknown: ${name}]]</span>` : `[[unknown: ${name}]]`;
    });
  }

  function raw(id) {
    if (!has(id)) { console.warn(`content.md: missing block {#${id}}`); return null; }
    return blocks[id];
  }

  function html(id, locals) {
    const r = raw(id);
    if (r === null) return `<span class="c-error">[[missing: ${id}]]</span>`;
    return marked.parse(fill(r, locals));
  }
  function inline(id, locals) {
    const r = raw(id);
    if (r === null) return `<span class="c-error">[[missing: ${id}]]</span>`;
    return marked.parseInline(fill(r.replace(/\s*\n\s*/g, " "), locals));
  }
  // Plain text for SVG labels and attributes (Markdown markers stripped).
  function text(id, locals) {
    const r = raw(id);
    if (r === null) return `[[missing: ${id}]]`;
    const s = fill(r.replace(/\s*\n\s*/g, " "), locals, false);
    return s.replace(/\*\*(.+?)\*\*/g, "$1").replace(/\*(.+?)\*/g, "$1").replace(/\[(.+?)\]\(.+?\)/g, "$1");
  }
  // "- key: value" list blocks -> {key: value}
  function list(id) {
    const r = raw(id) || "";
    const out = {};
    r.split("\n").forEach((line) => {
      // "- key = value" (for keys that contain colons) or "- key: value"
      const m = line.match(/^\s*[-*]\s*(.+?)\s+=\s+(.+)$/) || line.match(/^\s*[-*]\s*([^:]+?)\s*:\s*(.+)$/);
      if (m) out[m[1]] = m[2].trim();
    });
    return out;
  }
  // Set an SVG/HTML element's text and mark it red if something was missing.
  function setText(sel, id, locals) {
    const t = text(id, locals);
    sel.text(t).classed("c-error", t.includes("[[missing:") || t.includes("[[unknown:"));
    return sel;
  }

  // Fill every [data-c] element under root.
  function render(root = document) {
    const showDrafts = new URLSearchParams(location.search).has("drafts");
    root.querySelectorAll("[data-c]").forEach((el) => {
      const id = el.getAttribute("data-c");
      const mode = el.getAttribute("data-c-mode") || (INLINE_TAGS.has(el.tagName.toUpperCase()) ? "inline" : "block");
      el.innerHTML = mode === "inline" ? inline(id) : html(id);
      if (showDrafts && isDraft(id)) el.classList.add("is-draft");
    });
    root.querySelectorAll("[data-c-alt]").forEach((el) => {
      el.setAttribute("aria-label", text(el.getAttribute("data-c-alt")));
    });
    root.querySelectorAll("img[data-c-img-alt]").forEach((el) => {
      const t = text(el.getAttribute("data-c-img-alt"));
      el.setAttribute("alt", t);
      el.classList.toggle("c-error", t.includes("[[missing:") || t.includes("[[unknown:"));
    });
  }

  return { load, setVars, render, html, inline, text, list, setText, has, isDraft, fill };
})();
