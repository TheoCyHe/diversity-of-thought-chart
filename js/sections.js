// One function per section. All reader-facing words come from Content (content.md).
// (The opening screen has no chart: it shows the published Figure 2(b) as an image.)

const Sections = (() => {
  const C = Content;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const dur = (ms) => (reduceMotion ? 0 : ms);
  const EQ = Math.log(1.05); // "about equal" = within 5%
  const ACCENT = "#6250d6";
  const HIST_DOMAIN = [-0.6, 0.55];
  let itemLabels = {};

  // Re-build a chart whenever its container changes width (and only once it has a width,
  // so charts inside closed <details> draw when they're opened).
  function responsive(el, build) {
    let lastW = 0, timer = null;
    const run = () => {
      const w = Math.round(el.getBoundingClientRect().width);
      if (w < 40 || Math.abs(w - lastW) < 2) return;
      lastW = w;
      el.innerHTML = "";
      build(w);
    };
    new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(run, lastW ? 120 : 0); }).observe(el);
    run();
  }

  const nodeR = (w) => Math.max(3.8, Math.min(6.5, w / 95));
  const label = (key) => itemLabels[key] || key;
  const anesTip = (d) => `<strong>${label(d.item)}</strong><br>${d.option}`;
  const verdict = (lr) => (Math.abs(lr) <= EQ ? "equal" : lr > 0 ? "rep" : "dem");

  // ---------------------------------------------------------------------------
  // Section 1: the redraw, with scrolling steps
  // ---------------------------------------------------------------------------
  function s1(D) {
    const pro = Net.prep(D.drawings.sets.prolific, { name: "prolific" });
    const opts = C.list("prolific-options");
    const flip = { SD: "SA", D: "A", N: "N", A: "D", SA: "SD" };
    const stmt = (item) => {
      const w = D.items.prolific[item].wording;
      return w.includes("statements: ") ? w.split("statements: ")[1] : w;
    };
    // The data recode every statement so that "disagree" = the liberal end (the paper's convention).
    // Tooltips show the answer people actually gave to the statement as worded.
    const asked = (d) => (D.items.prolific[d.item].framing.stated_position === "liberal-stated" ? flip[d.option] : d.option);
    const tip = (d) => `<strong>“${stmt(d.item)}”</strong><br>${opts[asked(d)] || d.option}`;

    const el = document.getElementById("s1-chart");
    let chart = null, step = 0;
    const steps = {
      0: null,
      1: { nodes: (d) => d.item === "abortion",
           annotate: pro.nodes.filter((n) => n.item === "abortion").map((n) => ({ key: n.key, text: opts[n.option] })) },
      2: { edgesOf: "abortion:SD" },
      3: { hulls: [{ side: "D", text: C.text("s1-knot-label") }, { side: "R", text: C.text("s1-cloud-label") }] },
    };
    responsive(el, (w) => {
      chart = Net.chart(el, { width: w, maxHeight: Math.min(560, window.innerHeight * 0.62), fitTo: [pro], altId: "s1-alt",
        nodeR: nodeR(w), tooltip: tip, padTop: 40 });
      chart.set(pro);
      chart.highlight(steps[step]);
    });
    Net.legend(document.getElementById("s1-legend"));

    const stepEls = [...document.querySelectorAll("#s1 .step")];
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        step = +e.target.dataset.step;
        stepEls.forEach((s) => s.classList.toggle("active", s === e.target));
        if (chart) chart.highlight(steps[step]);
      });
    }, { rootMargin: "-45% 0px -45% 0px" });
    stepEls.forEach((s) => io.observe(s));
  }

  // ---------------------------------------------------------------------------
  // Section 2: switch questions on one canvas, then the histogram
  // ---------------------------------------------------------------------------
  function s2(D) {
    const viral = Net.prep(D.drawings.sets.viral, { name: "viral", keyBy: "rank" });
    const mirror = Net.prep(D.drawings.sets.mirror, { name: "mirror", keyBy: "rank" });
    const el = document.getElementById("s2-chart");
    const btn = document.getElementById("s2-toggle");
    const title = document.getElementById("s2-title");
    let showing = "viral", chart = null;

    const setTitle = () => {
      title.innerHTML = C.inline(showing === "viral" ? "title-viral" : "title-mirror");
      title.classList.toggle("accent", showing === "viral");
      btn.innerHTML = C.inline(showing === "viral" ? "s2-btn-to-mirror" : "s2-btn-to-viral");
      btn.setAttribute("aria-pressed", showing === "mirror");
    };
    // One answer that is in both sets gets a callout; it follows that answer when the chart switches.
    const anno = { id: "blackaid:1 govt should help", text: C.text("s2-anno") };
    responsive(el, (w) => {
      const lines = Net.wrap(anno.text, Net.calloutChars(w)).length;
      chart = Net.chart(el, { width: w, maxHeight: Math.min(560, w * 0.8), fitTo: [viral, mirror], altId: "s2-alt",
        nodeR: nodeR(w), tooltip: anesTip, padBottom: 34 + 15 * lines, hoverFocus: true, focusLabel: (d) => d.option });
      chart.callout(anno);
      chart.set(showing === "viral" ? viral : mirror);
    });
    btn.addEventListener("click", () => {
      showing = showing === "viral" ? "mirror" : "viral";
      setTitle();
      if (chart) chart.set(showing === "viral" ? viral : mirror, { duration: dur(1400) });
    });
    setTitle();
    Net.legend(document.getElementById("s2-legend"));

    // Histogram of 1,000 random 8-question sets (pool A, k = 8), b log(R/D)
    const vals = D.multiverse.pools.A_k8.log_ratio.b;
    const viralLR = D.drawings.sets.viral.metrics.b.log_ratio;
    const mirrorLR = D.drawings.sets.mirror.metrics.b.log_ratio;
    const hel = document.getElementById("s2-hist");
    hel.setAttribute("role", "img");
    hel.setAttribute("aria-label", C.text("s2-hist-alt"));
    responsive(hel, (w) => {
      const narrow = w < 520;
      const svg = d3.select(hel).append("svg").attr("aria-hidden", "true");
      const measure = (txt, cls) => {
        const t = svg.append("text").attr("class", cls).text(txt);
        const len = t.node().getComputedTextLength();
        t.remove();
        return len;
      };
      // The two direction labels share one line under the axis; if they don't both fit, each takes two lines.
      const sideText = [C.text("s2-hist-left"), C.text("s2-hist-right")];
      const twoLines = measure(sideText[0], "side-label") + measure(sideText[1], "side-label") + 20 > w - 28;
      // (narrow screens get more headroom, so the marker labels stay clear of the count label below them)
      const H = (narrow ? 314 : 320) + (twoLines ? 16 : 0), m = { t: narrow ? 72 : 58, r: 14, b: twoLines ? 78 : 62, l: 14 };
      svg.attr("viewBox", `0 0 ${w} ${H}`).attr("width", w).attr("height", H);
      const x = d3.scaleLinear().domain(HIST_DOMAIN).range([m.l, w - m.r]);
      const bins = d3.bin().domain(x.domain()).thresholds(d3.range(HIST_DOMAIN[0], HIST_DOMAIN[1] + 1e-5, 0.025))(vals);
      const y = d3.scaleLinear().domain([0, d3.max(bins, (b) => b.length) * 1.08]).range([H - m.b, m.t]);
      const fill = (b) => { const c = (b.x0 + b.x1) / 2; return c > EQ ? Net.SIDE.R : c < -EQ ? Net.SIDE.D : Net.SIDE.N; };

      const yt = y.ticks(3).filter((t) => t > 0);
      svg.append("g").attr("class", "grid").selectAll("line").data(yt).join("line")
        .attr("x1", m.l).attr("x2", w - m.r).attr("y1", y).attr("y2", y);
      // Count labels sit at the right end of their grid line. The top one also carries the unit
      // ("100 random sets"); if a marker line would run through it, it moves into the nearest gap
      // between the vertical lines that is wide enough. If no gap is wide enough (very narrow screens),
      // it keeps its place and shows the number only.
      let topLabel = `${yt[yt.length - 1]} ${C.text("s2-hist-yaxis")}`;
      const topLen = measure(topLabel, "grid-label-probe");
      const vlines = [x(mirrorLR), x(0), x(viralLR)].sort((p, q) => p - q);
      let topX = w - m.r;
      if (vlines.some((v) => v > topX - topLen - 5 && v < topX + 5)) {
        const edges = [m.l, ...vlines, w - m.r];
        let placed = false;
        for (let i = edges.length - 2; i >= 0 && !placed; i--) {
          if (edges[i + 1] - edges[i] >= topLen + 10) { topX = edges[i + 1] - (i === edges.length - 2 ? 0 : 5); placed = true; }
        }
        if (!placed) topLabel = String(yt[yt.length - 1]);
      }
      svg.append("g").attr("class", "grid-label").selectAll("text").data(yt).join("text")
        .attr("x", (d, i) => (i === yt.length - 1 ? topX : w - m.r)).attr("y", (d) => y(d) - 4).attr("text-anchor", "end")
        .text((d, i) => (i === yt.length - 1 ? topLabel : d));

      svg.append("g").selectAll("rect").data(bins).join("rect")
        .attr("class", "hbar")
        .attr("x", (b) => x(b.x0) + 0.5).attr("width", (b) => Math.max(0, x(b.x1) - x(b.x0) - 1))
        .attr("y", (b) => y(b.length)).attr("height", (b) => y(0) - y(b.length))
        .attr("fill", fill)
        .append("title").text((b) => C.text("s2-hist-tooltip", { count: b.length }));

      const ticks = narrow ? [-Math.log(1.5), 0, Math.log(1.5)]
        : [-Math.log(1.5), -Math.log(1.25), 0, Math.log(1.25), Math.log(1.5)];
      const ax = svg.append("g").attr("class", "axis");
      ax.append("line").attr("x1", m.l).attr("x2", w - m.r).attr("y1", y(0)).attr("y2", y(0));
      ax.selectAll("text.tick").data(ticks).join("text").attr("class", "tick")
        .attr("x", x).attr("y", y(0) + 18).attr("text-anchor", "middle")
        .text((t) => (t === 0 ? C.text("s2-hist-equal") : C.text("s2-hist-tick", { x: +Math.exp(Math.abs(t)).toFixed(2) })));
      svg.append("line").attr("class", "equal-line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", m.t - 6).attr("y2", y(0));
      [["dem", m.l, "start"], ["rep", w - m.r, "end"]].forEach(([cls, xx, anchor], k) => {
        const lines = twoLines ? Net.wrap(sideText[k], Math.ceil(sideText[k].length * 0.62)) : [sideText[k]];
        const t = ax.append("text").attr("class", `side-label ${cls}`).attr("text-anchor", anchor).attr("y", y(0) + 42);
        lines.forEach((ln, i) => t.append("tspan").attr("x", xx).attr("dy", i ? 16 : 0).text(ln));
      });

      const mark = (lr, id, dashed, row) => {
        const g = svg.append("g").attr("class", "marker");
        const labelY = m.t - (narrow ? 44 : 30) + row * 22;
        g.append("line").attr("x1", x(lr)).attr("x2", x(lr)).attr("y1", labelY + 4).attr("y2", y(0))
          .attr("stroke", ACCENT).attr("stroke-width", 2.5).attr("stroke-dasharray", dashed ? "5 4" : null);
        const right = x(lr) > w / 2;
        g.append("text").attr("x", x(lr) + (right ? -6 : 6)).attr("y", labelY)
          .attr("text-anchor", right ? "end" : "start").attr("fill", ACCENT).attr("class", "marker-label")
          .text(C.text(id));
      };
      mark(viralLR, "s2-hist-viral", false, 0);
      mark(mirrorLR, "s2-hist-mirror", true, 1);
    });
  }

  // ---------------------------------------------------------------------------
  // Stacked bars (section 3)
  // ---------------------------------------------------------------------------
  const OPTION_GREYS = ["#3d3a35", "#8f8b82", "#d7d3c9"];
  const OPTION_TEXT = ["#fff", "#fff", "#1f1e1b"];

  function stackBars(el, { options, rows, title, altId }) {
    const root = d3.select(el).classed("stack", true);
    if (altId) root.attr("role", "group").attr("aria-label", C.text(altId));
    if (title !== undefined) root.append("div").attr("class", "stack-title").html(title);
    const key = root.append("div").attr("class", "stack-key").attr("aria-hidden", "true");
    options.forEach((o, i) => {
      const k = key.append("span").attr("class", "key-item");
      k.append("span").attr("class", "sw").style("background", OPTION_GREYS[i]);
      k.append("span").text(o);
    });
    const rowSel = root.selectAll("div.stack-row").data(rows).join("div").attr("class", "stack-row");
    rowSel.append("div").attr("class", (r) => `stack-label ${r.cls}`).text((r) => r.label);
    rowSel.append("div").attr("class", "stack-bar");
    function update(newRows) {
      root.selectAll("div.stack-row").data(newRows).select(".stack-bar")
        .each(function (r) {
          const bar = d3.select(this);
          const segs = bar.selectAll("div.seg").data(r.shares).join("div").attr("class", "seg")
            .style("background", (_, i) => OPTION_GREYS[i]).style("color", (_, i) => OPTION_TEXT[i])
            .attr("title", (s, i) => `${r.label}, ${options[i]}: ${Math.round(s * 100)}%`)
            .style("width", (s) => `${s * 100}%`);
          segs.text((s) => (s >= 0.09 ? `${Math.round(s * 100)}%` : ""));
          bar.attr("aria-label", `${r.label}: ` + r.shares.map((s, i) => `${options[i]} ${Math.round(s * 100)}%`).join(", "))
            .attr("role", "img");
        });
    }
    update(rows);
    return { update };
  }

  function s3(D) {
    const partyRows = (item) => [
      { label: C.text("label-dem"), cls: "dem", shares: item.parties.Dem.shares },
      { label: C.text("label-rep"), cls: "rep", shares: item.parties.Rep.shares },
    ];
    // Example pair: two questions from the same spending battery (pool.json: everyone who answered
    // that question, weighted). Answer names come from content.md (s3-pair-options).
    const optName = C.list("s3-pair-options");
    const poolBars = (elId, key, titleId) => {
      const ns = D.pool.nodes.filter((n) => n.item === key);
      stackBars(document.getElementById(elId), { options: ns.map((n) => optName[n.option] || n.option), title: C.inline(titleId),
        rows: [{ label: C.text("label-dem"), cls: "dem", shares: ns.map((n) => n.share.Dem) },
               { label: C.text("label-rep"), cls: "rep", shares: ns.map((n) => n.share.Rep) }] });
    };
    poolBars("s3-a", "spend_schools", "s3-a-title");
    poolBars("s3-b", "spend_border", "s3-b-title");
    document.getElementById("s3-pair").setAttribute("aria-label", C.text("s3-pair-alt"));

    const V = D.items.gss2024_wording_pairs.natfare.versions;
    const word = { natfare: C.text("s3-wording-btn-a").replace(/["“”]/g, ""), natfarey: C.text("s3-wording-btn-b").replace(/["“”]/g, "") };
    const q = document.getElementById("s3-question");
    const btns = [...document.querySelectorAll("#s3-wording-toggle button")];
    const bars = stackBars(document.getElementById("s3-wording-bars"), {
      options: V.natfare.options, rows: partyRows(V.natfare), altId: "s3-wording-alt" });
    const show = (v) => {
      q.innerHTML = C.inline("s3-wording-question", { word: word[v].toLowerCase() });
      btns.forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === v));
      bars.update(partyRows(V[v]));
    };
    btns.forEach((b) => b.addEventListener("click", () => show(b.dataset.v)));
    show("natfare");
  }

  // ---------------------------------------------------------------------------
  // Section 7: Try it
  // ---------------------------------------------------------------------------
  const FORMAT_ORDER = ["proposal", "agree", "scale7", "direction", "closest", "other"];

  function s7(D) {
    const P = D.pool;
    const nN = P.nodes.length;
    const nodeIdx = new Map(P.nodes.map((n, i) => [n.id, i]));
    const byItem = d3.group(P.nodes, (n) => n.item);
    const itemByKey = new Map(P.items.map((it) => [it.key, it]));
    const phi = (i, j) => {
      if (i === j) return 0;
      if (i > j) [i, j] = [j, i];
      return P.phi_upper[i * nN - (i * (i + 1)) / 2 + (j - i - 1)];
    };
    const topicNames = C.list("topic-labels");
    const topicOf = (it) => topicNames[it.topic] || it.topic;
    const formatNames = C.list("format-labels");
    const formatOf = (it) => formatNames[it.format] || it.format;
    const viralLR = P.presets.viral.exact.b_log_ratio;
    const presetSets = { viral: P.presets.viral, mirror: P.presets.mirror };
    const drawings = {
      viral: Net.prep(D.drawings.sets.viral, { name: "viral" }),
      mirror: Net.prep(D.drawings.sets.mirror, { name: "mirror" }),
    };

    // ---- state (a shared link can set the starting questions: ?q=key1,key2,...)
    const fromUrl = (new URLSearchParams(location.search).get("q") || "").split(",").filter((k) => itemByKey.has(k));
    let selected = fromUrl.length >= 4 && fromUrl.length <= 12 ? [...new Set(fromUrl)] : [...P.presets.viral.items];
    let challenge = null, topic = "", sortBy = "topic", query = "";
    let touched = false;
    let hoverItem = null, stickyItem = null;      // linked highlighting: pointed-at question / tapped question

    const sameSet = (a, b) => a.length === b.length && a.every((k) => b.includes(k));
    const presetOf = (keys) => Object.keys(presetSets).find((p) => sameSet(presetSets[p].items, keys)) || null;

    // ---- picture
    const el = document.getElementById("pg-chart");
    let chart = null, lastData = null;
    responsive(el, (w) => {
      chart = Net.chart(el, { width: w, maxHeight: Math.min(620, Math.max(320, w * 0.62)),
        fitTo: [drawings.viral, drawings.mirror], altId: "s7-alt", nodeR: nodeR(w), tooltip: anesTip,
        hoverFocus: true, focusLabel: (d) => d.option, onHoverItem: (k) => markHot(k || shownItem()) });
      if (lastData) chart.set(lastData.data, { refit: lastData.refit });
      applyFocus();
    });
    Net.legend(document.getElementById("pg-legend"));
    const baseExt = (axis) => d3.max([drawings.viral, drawings.mirror], (s) => d3.max(s.nodes, (n) => Math.abs(n[axis])));
    const baseX = baseExt("x"), baseY = baseExt("y");

    function customDrawing(keys) {
      const idx = keys.flatMap((k) => byItem.get(k).map((n) => nodeIdx.get(n.id)));
      const W = idx.map((i) => idx.map((j) => Math.max(0, phi(i, j))));
      const pos = FA2.orient(FA2.layout(W), idx.map((i) => Math.max(0, -P.nodes[i].phi_party)));
      const nodes = idx.map((i, a) => Object.assign({}, P.nodes[i], { key: P.nodes[i].id, x: pos[a][0], y: pos[a][1] }));
      const edges = [];
      for (let a = 0; a < idx.length; a++) for (let b = a + 1; b < idx.length; b++) {
        const v = phi(idx[a], idx[b]);
        if (v > 0.05) edges.push([a, b, v]);
      }
      return { name: "custom", nodes, edges };
    }

    // ---- linked highlighting: a question's row or chip <-> its dots in the picture
    function shownItem() {
      const k = hoverItem || stickyItem;
      return k && selected.includes(k) && selected.length >= 4 ? k : null;
    }
    function applyFocus() {
      const k = shownItem();
      if (chart) chart.focus(k ? { match: (n) => n.item === k, label: (n) => n.option } : null);
      markHot(k);
    }
    function markHot(k) {
      d3.selectAll("#pg-chosen .qchip").classed("is-hot", (d) => d === k);
      d3.selectAll("#pg-list .pg-item").classed("is-hot", (d) => d.key === k);
    }
    const hoverOn = (ev, k) => { if (ev.pointerType === "mouse") { hoverItem = k; applyFocus(); } };
    const hoverOff = (ev) => { if (ev.pointerType === "mouse") { hoverItem = null; applyFocus(); } };
    const toggleSticky = (k) => { stickyItem = stickyItem === k ? null : k; drawChosen(); applyFocus(); };

    // ---- context strip: where this set falls among the 1,000 random sets (colours as in section 2)
    const stripEl = document.getElementById("pg-strip");
    const vals = D.multiverse.pools.A_k8.log_ratio.b;
    let stripValue = viralLR;
    function drawStrip() {
      const w = Math.round(stripEl.getBoundingClientRect().width);
      if (w < 40) return;
      stripEl.innerHTML = "";
      const H = 88, m = { l: 6, r: 6 }, base = 58, top = 32;
      const svg = d3.select(stripEl).append("svg").attr("viewBox", `0 0 ${w} ${H}`).attr("width", w).attr("height", H)
        .attr("role", "img").attr("aria-label", `${C.text("s7-strip-label")} ${document.getElementById("pg-result").textContent}`);
      const x = d3.scaleLinear().domain(HIST_DOMAIN).range([m.l, w - m.r]).clamp(true);
      const bins = d3.bin().domain(HIST_DOMAIN).thresholds(d3.range(HIST_DOMAIN[0], HIST_DOMAIN[1] + 1e-5, 0.025))(vals);
      const y = d3.scaleLinear().domain([0, d3.max(bins, (b) => b.length)]).range([base, top]);
      const fill = (b) => { const c = (b.x0 + b.x1) / 2; return c > EQ ? Net.SIDE.R : c < -EQ ? Net.SIDE.D : Net.SIDE.N; };
      svg.selectAll("rect").data(bins).join("rect").attr("class", "hbar").attr("x", (b) => x(b.x0) + 0.5)
        .attr("width", (b) => Math.max(0, x(b.x1) - x(b.x0) - 1)).attr("y", (b) => y(b.length))
        .attr("height", (b) => base - y(b.length)).attr("fill", fill);
      svg.append("line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", top - 6).attr("y2", base + 2).attr("class", "strip-equal");
      svg.append("line").attr("x1", m.l).attr("x2", w - m.r).attr("y1", base).attr("y2", base).attr("stroke", "#8c887f");
      const mk = (v, id, color, below) => {
        const xx = x(v);
        // marker triangle, with its label a clear line above (or below) it
        svg.append("path").attr("d", below ? `M${xx},${base + 3} l-5,8 h10 z` : `M${xx},${top - 3} l-5,-8 h10 z`).attr("fill", color);
        const anchor = xx < 70 ? "start" : xx > w - 70 ? "end" : "middle";
        svg.append("text").attr("x", xx).attr("y", below ? base + 26 : top - 17).attr("text-anchor", anchor).attr("class", "strip-label")
          .attr("fill", color).text(C.text(id));
      };
      mk(viralLR, "s7-strip-viral", ACCENT, false);
      mk(stripValue, "s7-strip-yours", "#1f1e1b", true);
    }
    new ResizeObserver(() => drawStrip()).observe(stripEl);

    // ---- "your questions": one chip per chosen question, in the order picked, each with a remove button
    const chosen = d3.select("#pg-chosen");
    function drawChosen() {
      const chips = chosen.selectAll("span.qchip").data(selected, (d) => d);
      chips.exit().remove();
      const enter = chips.enter().append("span").attr("class", "qchip");
      enter.append("button").attr("type", "button").attr("class", "qchip-name").text((d) => label(d))
        .on("click", (ev, d) => toggleSticky(d));
      enter.append("button").attr("type", "button").attr("class", "qchip-x")
        .attr("aria-label", (d) => `${C.text("s7-chip-remove")}: ${label(d)}`).attr("title", C.text("s7-chip-remove")).text("×")
        .on("click", (ev, d) => {
          selected = selected.filter((k) => k !== d);
          if (stickyItem === d) stickyItem = null;
          if (hoverItem === d) hoverItem = null;
          touched = true;
          refresh();
        });
      enter.on("pointerenter", (ev, d) => hoverOn(ev, d)).on("pointerleave", hoverOff);
      chosen.selectAll("span.qchip").order()
        .select(".qchip-name").attr("aria-pressed", (d) => d === stickyItem);
    }

    // ---- picker
    const list = d3.select("#pg-list");
    const rows = list.selectAll("div.pg-item").data(P.items, (d) => d.key).join("div").attr("class", "pg-item");
    rows.on("pointerenter", (ev, d) => hoverOn(ev, d.key)).on("pointerleave", hoverOff);
    const line = rows.append("div").attr("class", "pg-line");
    line.append("input").attr("type", "checkbox").attr("id", (d) => `pg-${d.key}`).attr("value", (d) => d.key)
      .on("change", function (ev, d) {
        if (this.checked) selected.push(d.key); else selected = selected.filter((k) => k !== d.key);
        if (!this.checked && stickyItem === d.key) stickyItem = null;
        touched = true;
        refresh();
      });
    const name = line.append("div").attr("class", "pg-namebox");
    name.append("label").attr("for", (d) => `pg-${d.key}`).attr("class", "pg-name").text((d) => label(d.key));
    name.append("span").attr("class", "pg-tag").text((d) => formatOf(d));
    // tapping a row's little bars highlights that question's dots (rows can't use hover on a touch screen)
    const mini = line.append("span").attr("class", "pg-mini").attr("aria-hidden", "true")
      .on("click", (ev, d) => { if (selected.includes(d.key)) toggleSticky(d.key); });
    ["Dem", "Rep"].forEach((p) => {
      const bar = mini.append("span").attr("class", `mini-bar ${p === "Dem" ? "dem" : "rep"}`);
      bar.selectAll("span").data((d) => byItem.get(d.key)).join("span").attr("class", "mini-seg")
        .style("width", (n) => `${n.share[p] * 100}%`).style("background", (n) => Net.nodeColor(n.phi_party))
        .attr("title", (n) => `${C.text(p === "Dem" ? "label-dem" : "label-rep")}: ${n.option} ${Math.round(n.share[p] * 100)}%`);
    });
    line.append("button").attr("type", "button").attr("class", "pg-more").attr("aria-expanded", "false")
      .attr("aria-controls", (d) => `pg-detail-${d.key}`)
      .attr("aria-label", (d) => `${C.text("s7-show-wording")}: ${label(d.key)}`)
      .html(`${C.inline("s7-show-wording")} <span aria-hidden="true">▾</span>`)
      .on("click", function (ev, d) {
        const open = this.getAttribute("aria-expanded") !== "true";
        this.setAttribute("aria-expanded", open);
        document.getElementById(`pg-detail-${d.key}`).hidden = !open;
      });
    const detail = rows.append("div").attr("class", "pg-detail").attr("id", (d) => `pg-detail-${d.key}`).attr("hidden", true);
    detail.append("p").attr("class", "pg-wording").text((d) => d.wording);
    detail.append("p").attr("class", "pg-options").text((d) => {
      const o = d.options;
      const body = o.length === 7 && /^2\b/.test(o[1]) ? `${o[0]} (1) … ${o[6]} (7)` : o.join(" / ");
      return `${C.text("s7-answers-label")} ${body}`;
    });

    // topic filter (dropdown), search and sort
    const addOption = (sel, value, text) => {
      const op = document.createElement("option"); op.value = value; op.textContent = text; sel.appendChild(op);
    };
    const topicSel = document.getElementById("pg-topic");
    addOption(topicSel, "", C.text("s7-topic-all"));
    [...new Set(P.items.map(topicOf))].sort((a, b) => a.localeCompare(b)).forEach((t) => addOption(topicSel, t, t));
    topicSel.addEventListener("change", () => { topic = topicSel.value; applyFilter(); });
    const search = document.getElementById("pg-search");
    search.setAttribute("placeholder", C.text("s7-search"));
    search.setAttribute("aria-label", C.text("s7-search"));
    search.addEventListener("input", () => { query = search.value.trim().toLowerCase(); applyFilter(); });
    const sortSel = document.getElementById("pg-sort");
    [["topic", "s7-sort-topic"], ["az", "s7-sort-az"], ["format", "s7-sort-format"], ["united", "s7-sort-united"]]
      .forEach(([v, id]) => addOption(sortSel, v, C.text(id)));
    sortSel.addEventListener("change", () => { sortBy = sortSel.value; applyFilter(); });

    function applyFilter() {
      const match = (d) => (!topic || topicOf(d) === topic) &&
        (!query || `${label(d.key)} ${d.wording} ${topicOf(d)} ${formatOf(d)}`.toLowerCase().includes(query));
      rows.classed("hidden", (d) => !match(d));
      const fmtRank = (d) => { const i = FORMAT_ORDER.indexOf(d.format); return String(i < 0 ? 99 : i).padStart(2, "0"); };
      const key = {
        topic: (d) => `${topicOf(d)}|${label(d.key)}`,
        az: (d) => label(d.key),
        format: (d) => `${fmtRank(d)}|${label(d.key)}`,
        united: (d) => d.entropy.Rep - d.entropy.Dem,     // Democrats more united (lower entropy) first
      }[sortBy];
      rows.sort((a, b) => (sortBy === "united" ? key(b) - key(a) : key(a).localeCompare(key(b))));
      document.getElementById("pg-sort-help").innerHTML = sortBy === "united" ? C.inline("s7-sort-united-help") : "";
      document.getElementById("pg-nomatch").hidden = rows.filter((d) => match(d)).size() > 0;
    }

    // ---- presets, challenges, share
    const presets = {
      viral: () => [...P.presets.viral.items],
      mirror: () => [...P.presets.mirror.items],
      random: () => d3.shuffle(P.items.map((i) => i.key)).slice(0, 8),
    };
    document.querySelectorAll("#pg-presets button[data-preset]").forEach((b) => b.addEventListener("click", () => {
      selected = presets[b.dataset.preset]();
      stickyItem = null;
      touched = true;
      refresh();
    }));
    const tests = { dem: (lr) => lr < -EQ, equal: (lr) => Math.abs(lr) <= EQ, more: (lr) => lr > viralLR + 1e-9 };
    document.querySelectorAll("#pg-challenges button").forEach((b) => b.addEventListener("click", () => {
      challenge = challenge === b.dataset.ch ? null : b.dataset.ch;
      refresh();
    }));
    const shareBtn = document.getElementById("pg-share");
    shareBtn.innerHTML = C.inline("s7-share");
    shareBtn.addEventListener("click", async () => {
      const url = shareUrl();
      try { await navigator.clipboard.writeText(url); } catch (e) { window.prompt(C.text("s7-share"), url); }
      shareBtn.innerHTML = C.inline("s7-shared");
      setTimeout(() => { shareBtn.innerHTML = C.inline("s7-share"); }, 1800);
    });
    function shareUrl() {
      const u = new URL(location.href);
      u.searchParams.set("q", selected.join(","));
      u.hash = "s7";
      return u.toString();
    }

    let layoutTimer = null;
    function refresh() {
      const n = selected.length;
      list.selectAll("input").property("checked", (d) => selected.includes(d.key))
        .property("disabled", (d) => n >= 12 && !selected.includes(d.key));
      rows.classed("is-selected", (d) => selected.includes(d.key));
      drawChosen();
      document.getElementById("pg-count").innerHTML = C.inline("s7-count", { n });
      document.getElementById("pg-max").innerHTML = n >= 12 ? C.inline("s7-max") : "";
      const preset = presetOf(selected);
      document.querySelectorAll("#pg-presets button[data-preset]").forEach((b) => {
        b.setAttribute("aria-pressed", b.dataset.preset === preset);
      });
      if (touched) {
        const u = new URL(location.href);
        u.searchParams.set("q", selected.join(","));
        history.replaceState(null, "", u.toString());
      }
      const res = document.getElementById("pg-result");
      const note = document.getElementById("pg-note");
      if (n < 4) {
        res.innerHTML = C.inline("s7-too-few");
        note.innerHTML = "";
        el.classList.add("is-empty");
        updateChallenge(null);
        applyFocus();
        return;
      }
      el.classList.remove("is-empty");
      let lr;
      if (preset) {
        lr = presetSets[preset].exact.b_log_ratio;
        note.innerHTML = C.inline("s7-note-preset");
      } else {
        const bD = d3.mean(selected, (k) => itemByKey.get(k).entropy.Dem);
        const bR = d3.mean(selected, (k) => itemByKey.get(k).entropy.Rep);
        lr = Math.log(bR / bD);
        note.innerHTML = C.inline("s7-note-custom");
      }
      const v = verdict(lr);
      res.innerHTML = v === "equal" ? C.inline("s7-result-equal")
        : C.inline(v === "rep" ? "s7-result-rep" : "s7-result-dem", { pct: Data.pctMore(lr) });
      stripValue = lr;
      drawStrip();
      updateChallenge(lr);
      // picture: precomputed for presets; computed in the browser otherwise (after the UI has updated)
      clearTimeout(layoutTimer);
      layoutTimer = setTimeout(() => {
        const data = preset ? drawings[preset] : customDrawing(selected);
        const over = d3.max(data.nodes, (q) => Math.abs(q.x)) > baseX * 1.02 || d3.max(data.nodes, (q) => Math.abs(q.y)) > baseY * 1.02;
        lastData = { data, refit: over };
        if (chart) {
          if (!over) chart.fit([drawings.viral, drawings.mirror]);
          chart.set(data, { duration: dur(900), refit: over });
          applyFocus();
        }
      }, 30);
    }

    function updateChallenge(lr) {
      const msg = document.getElementById("pg-challenge-msg");
      document.querySelectorAll("#pg-challenges button").forEach((b) => {
        const met = lr !== null && tests[b.dataset.ch](lr);
        b.setAttribute("aria-pressed", b.dataset.ch === challenge);
        b.classList.toggle("met", met);
      });
      if (!challenge) { msg.innerHTML = ""; msg.className = "pg-challenge-msg"; return; }
      const met = lr !== null && tests[challenge](lr);
      msg.className = `pg-challenge-msg ${met ? "met" : ""}`;
      msg.innerHTML = met ? `✓ ${C.inline("s7-challenge-done")}` : C.inline(`s7-challenge-hint-${challenge}`);
    }

    applyFilter();
    refresh();
  }

  // ---------------------------------------------------------------------------
  // FAQ: three resampled redraws of the original chart (same engine, one shared scale)
  // ---------------------------------------------------------------------------
  function faqFigure(D) {
    const keys = ["boot_5th", "boot_50th", "boot_95th"];
    const sets = keys.map((k) => Net.prep(D.drawings.sets[k], { name: k }));
    const wrap = document.getElementById("boot-fig");
    wrap.setAttribute("aria-label", C.text("faq-55-fig-alt"));
    sets.forEach((set, i) => {
      const fig = d3.select(wrap).append("figure").attr("class", "mini-net");
      const box = fig.append("div").node();
      fig.append("figcaption").html(C.inline(`faq-55-fig-${i + 1}`));
      responsive(box, (w) => {
        const ch = Net.chart(box, { width: w, maxHeight: w, fitTo: sets, nodeR: Math.max(2.6, nodeR(w) * 0.75),
          partyLabels: false, padTop: 8, padBottom: 8, padX: 8 });
        ch.set(set);
      });
    });
  }

  function init(D) {
    itemLabels = C.list("item-labels");
    s1(D); s2(D); s3(D); s7(D); faqFigure(D);
  }
  return { init };
})();
