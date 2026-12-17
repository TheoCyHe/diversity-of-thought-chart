// Network pictures in the style of the chart that circulated (the paper's Figure 2, drawn in Gephi):
// grey canvas; each answer coloured by how much more Democrats (blue) or Republicans (red) choose it;
// edges coloured by blending their two endpoints, wider and more opaque for stronger links.
//
// Scale: coordinates come in the layout's own units. A chart is given `fitTo` (the sets it will ever
// show) and uses ONE uniform scale for x and y across them, centred on 0. No per-panel stretching.

const Net = (() => {
  const NODE_DEM = "#2457d6", NODE_MID = "#b9b8c0", NODE_REP = "#e0352f";
  const CLIP = 0.4;                 // |phi_party| at which a node reaches full blue / red
  const SIDE = { D: "#2a78d6", R: "#e34948", N: "#a9a8a3" };   // party colours used elsewhere on the page
  const BAND = 0.10;
  const nodeColor = (phi) => {
    const t = Math.max(-CLIP, Math.min(CLIP, phi || 0)) / CLIP;
    return t < 0 ? d3.interpolateRgb(NODE_MID, NODE_DEM)(-t) : d3.interpolateRgb(NODE_MID, NODE_REP)(t);
  };
  const sideOf = (n) => (n.phi_party >= BAND ? "R" : n.phi_party <= -BAND ? "D" : "N");

  // The layouts are long and flat (as in the published figures), which gets very small on a phone.
  // NARROW_Y is one vertical factor applied to EVERY picture on narrow screens (never per panel):
  // there, all pictures are drawn twice as tall. Left-to-right positions are untouched.
  // (1 would be the layout exactly as computed; Methods says so in `how-drawing`.)
  const NARROW_Y = 2;
  const NARROW = "(max-width: 600px)";
  const yFactor = () => (window.matchMedia(NARROW).matches ? NARROW_Y : 1);

  // Break a label into lines of at most `max` characters (for callouts drawn in SVG).
  function wrap(text, max) {
    const lines = [];
    let cur = "";
    text.split(/\s+/).forEach((w) => {
      if (cur && (cur + " " + w).length > max) { lines.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w;
    });
    if (cur) lines.push(cur);
    return lines;
  }
  const calloutChars = (width) => Math.max(22, Math.min(48, Math.floor(width / 8.5)));

  // opts: {width, maxHeight, fitTo:[sets], padX, padTop, padBottom, nodeR, partyLabels, tooltip, altId,
  //        hoverFocus (pointing at a dot highlights its question), focusLabel(d), onHoverItem(itemKey|null)}
  function chart(container, opts = {}) {
    const o = Object.assign({ width: 640, maxHeight: 520, padX: 18, padTop: 34, padBottom: 16, nodeR: 6,
      partyLabels: true, hoverFocus: false }, opts);
    const ky = yFactor();
    const root = d3.select(container).classed("net", true);
    const svg = root.append("svg").attr("role", "img").attr("class", "net-svg");
    if (o.altId) svg.attr("aria-label", Content.text(o.altId));
    const bg = svg.append("rect").attr("class", "net-bg").attr("rx", 6);
    const gHull = svg.append("g").attr("class", "hulls");
    const gEdges = svg.append("g").attr("class", "edges");
    const gNodes = svg.append("g").attr("class", "nodes");
    const gAnno = svg.append("g").attr("class", "anno");
    const gLabels = svg.append("g").attr("class", "party-labels");
    const gCall = svg.append("g").attr("class", "callout");
    const gFocus = svg.append("g").attr("class", "focus-labels");
    const tip = root.append("div").attr("class", "tip").attr("aria-hidden", "true").style("opacity", 0);
    let H = 300, s = 1, cur = null, xExt = 1, yExt = 1;
    let heldFocus = null, calloutCfg = null, pinned = false;
    const wScale = Math.max(0.55, Math.min(1, o.width / 640));   // thinner strokes on phones

    function fit(sets) {
      xExt = d3.max(sets, (st) => d3.max(st.nodes, (n) => Math.abs(n.x))) || 1;
      yExt = d3.max(sets, (st) => d3.max(st.nodes, (n) => Math.abs(n.y))) || 1;
      s = Math.min((o.width - 2 * o.padX) / (2 * xExt), (o.maxHeight - o.padTop - o.padBottom) / (2 * yExt * ky));
      H = Math.round(o.padTop + o.padBottom + 2 * yExt * ky * s);
      svg.attr("viewBox", `0 0 ${o.width} ${H}`);
      bg.attr("width", o.width).attr("height", H);
    }
    const sx = (x) => o.width / 2 + x * s;
    const sy = (y) => o.padTop + (yExt + y) * ky * s;
    fit(o.fitTo || []);

    // ---- tooltips: hover with a mouse; tap to pin on a touch screen (tap elsewhere to dismiss)
    function showTip(ev, d) {
      if (!o.tooltip) return;
      const box = container.getBoundingClientRect();
      tip.html(o.tooltip(d)).style("opacity", 1);
      const tw = tip.node().offsetWidth;
      let left = ev.clientX - box.left + 12;
      if (left + tw > box.width) left = Math.max(0, ev.clientX - box.left - tw - 12);
      tip.style("left", `${left}px`).style("top", `${ev.clientY - box.top + 12}px`);
    }
    const hideTip = () => tip.style("opacity", 0);
    const itemFocus = (d) => ({ match: (n) => n.item === d.item, label: o.focusLabel });
    function enterNode(ev, d) {
      if (pinned && ev.type !== "click") return;
      showTip(ev, d);
      if (o.hoverFocus) { applyFocus(itemFocus(d)); if (o.onHoverItem) o.onHoverItem(d.item); }
    }
    function leaveNode(ev) {
      if (pinned || (ev && ev.pointerType && ev.pointerType !== "mouse")) return;
      hideTip();
      if (o.hoverFocus) { applyFocus(heldFocus); if (o.onHoverItem) o.onHoverItem(null); }
    }
    function unpin() {
      if (!pinned) return;
      pinned = false;
      leaveNode(null);
    }
    svg.on("click", unpin);
    document.addEventListener("pointerdown", (ev) => { if (pinned && !container.contains(ev.target)) unpin(); });

    // data: {name, nodes:[{key, x, y, phi_party, ...}], edges:[[i, j, phi]]}
    function set(data, { duration = 0, refit = false } = {}) {
      if (refit) fit([data]);
      cur = data;
      pinned = false; hideTip();
      const t = svg.transition().duration(duration).ease(d3.easeCubicInOut);
      const nodes = data.nodes;
      const maxPhi = d3.max(data.edges, (e) => e[2]) || 1;
      const eData = data.edges.map((e) => ({ a: nodes[e[0]], b: nodes[e[1]], phi: e[2],
        key: `${data.name}|${nodes[e[0]].key}|${nodes[e[1]].key}` }));
      eData.sort((p, q) => p.phi - q.phi);                   // strongest links drawn on top
      const es = gEdges.selectAll("line").data(eData, (d) => d.key);
      es.exit().transition(t).style("opacity", 0).remove();
      es.enter().append("line")
        .attr("x1", (d) => sx(d.a.x)).attr("y1", (d) => sy(d.a.y))
        .attr("x2", (d) => sx(d.b.x)).attr("y2", (d) => sy(d.b.y))
        .style("opacity", 0)
        .merge(es)
        .attr("stroke", (d) => d3.interpolateRgb(nodeColor(d.a.phi_party), nodeColor(d.b.phi_party))(0.5))
        .attr("stroke-width", (d) => wScale * (0.5 + 2.2 * (d.phi / maxPhi)))
        .transition(t)
        .attr("x1", (d) => sx(d.a.x)).attr("y1", (d) => sy(d.a.y))
        .attr("x2", (d) => sx(d.b.x)).attr("y2", (d) => sy(d.b.y))
        .style("opacity", (d) => 0.3 + 0.6 * (d.phi / maxPhi));
      gEdges.selectAll("line").sort((p, q) => p.phi - q.phi);

      const ns = gNodes.selectAll("circle").data(nodes, (d) => d.key);
      ns.exit().transition(t).attr("r", 0).remove();
      ns.enter().append("circle")
        .attr("cx", (d) => sx(d.x)).attr("cy", (d) => sy(d.y)).attr("r", duration ? 0 : o.nodeR)
        .attr("fill", (d) => nodeColor(d.phi_party))
        .on("pointerenter pointermove", (ev, d) => { if (ev.pointerType === "mouse") enterNode(ev, d); })
        .on("pointerleave", leaveNode)
        .on("click", (ev, d) => {            // tap (or click) pins the tooltip: "Question: answer"
          ev.stopPropagation();
          const again = pinned === d.key;
          pinned = false;
          if (again) { leaveNode(null); return; }
          enterNode(ev, d);
          pinned = d.key;
        })
        .merge(ns)
        .transition(t)
        .attr("cx", (d) => sx(d.x)).attr("cy", (d) => sy(d.y)).attr("r", o.nodeR)
        .attr("fill", (d) => nodeColor(d.phi_party));

      drawPartyLabels(nodes, t);
      clearHighlight();
      applyFocus(heldFocus);
      drawCallout(t);
    }

    // Where a side's label goes: centred over the side's densest part (its 8 most one-sided answers),
    // kept inside the canvas, and above every dot that lies under the label's width.
    function labelSpot(nodes, side, text, charW = 3.7) {
      const ns = nodes.filter((n) => sideOf(n) === side);
      if (!ns.length) return null;
      const core = [...ns].sort((p, q) => Math.abs(q.phi_party) - Math.abs(p.phi_party)).slice(0, 8);
      const half = text.length * charW;
      const x = Math.min(o.width - half - 4, Math.max(half + 4, d3.mean(core, (n) => sx(n.x))));
      const under = nodes.filter((n) => Math.abs(sx(n.x) - x) < half + o.nodeR);
      const top = d3.min(under.length ? under : core, (n) => sy(n.y));
      return { side, x, y: Math.max(15, top - o.nodeR - 9), text };
    }

    function drawPartyLabels(nodes, t) {
      if (!o.partyLabels) return;
      const groups = ["D", "R"].map((side) =>
        labelSpot(nodes, side, Content.text(side === "D" ? "net-label-dem" : "net-label-rep"))).filter(Boolean);
      if (groups.length === 2 && Math.abs(groups[0].y - groups[1].y) < 16 && Math.abs(groups[0].x - groups[1].x) < (groups[0].text.length + groups[1].text.length) * 3.8) {
        groups[1].y = Math.max(15, groups[0].y - 18);
      }
      const ls = gLabels.selectAll("text").data(groups, (d) => d.side);
      ls.exit().remove();
      ls.enter().append("text").attr("class", (d) => `party-label ${d.side === "D" ? "dem" : "rep"}`)
        .attr("text-anchor", "middle").attr("x", (d) => d.x).attr("y", (d) => d.y).text((d) => d.text)
        .merge(ls).transition(t).attr("x", (d) => d.x).attr("y", (d) => d.y);
    }

    // ---- highlights (section 1 steps) -----------------------------------
    function clearHighlight() {
      gNodes.selectAll("circle").classed("dim", false).classed("hot", false);
      gEdges.selectAll("line").classed("dim", false).classed("hot", false);
      gHull.selectAll("*").remove();
      gAnno.selectAll("*").remove();
      gLabels.style("opacity", 1);
    }
    function highlight(h) {
      clearHighlight();
      if (!h || !cur) return;
      if (h.nodes) {
        gNodes.selectAll("circle").classed("dim", (d) => !h.nodes(d)).classed("hot", (d) => h.nodes(d));
        gEdges.selectAll("line").classed("dim", true);
      }
      if (h.edgesOf) {
        const hot = (d) => d.a.key === h.edgesOf || d.b.key === h.edgesOf;
        gEdges.selectAll("line").classed("dim", (d) => !hot(d)).classed("hot", hot);
        const linked = new Set([h.edgesOf]);
        gEdges.selectAll("line").each((d) => { if (hot(d)) { linked.add(d.a.key); linked.add(d.b.key); } });
        gNodes.selectAll("circle").classed("dim", (d) => !linked.has(d.key)).classed("hot", (d) => d.key === h.edgesOf);
      }
      if (h.annotate) {
        const byKey = new Map(cur.nodes.map((n) => [n.key, n]));
        const placed = [];
        h.annotate.forEach((a) => {
          const n = byKey.get(a.key); if (!n) return;
          let y = sy(n.y) - 11;
          // nudge labels that would sit on top of each other
          while (placed.some((p) => Math.abs(p.x - sx(n.x)) < 70 && Math.abs(p.y - y) < 14)) y -= 14;
          placed.push({ x: sx(n.x), y });
          gAnno.append("text").attr("class", "node-anno").attr("text-anchor", "middle")
            .attr("x", sx(n.x)).attr("y", y).text(a.text);
        });
      }
      if (h.hulls) {
        // Replace the party labels with descriptive ones, placed by the same rule as the party labels
        // (above each side's 8 most one-sided answers). No outlines: any outline rule draws its own picture.
        gLabels.style("opacity", 0);
        h.hulls.forEach((hu) => {
          const g = labelSpot(cur.nodes, hu.side, hu.text, 4.1);
          if (!g) return;
          gAnno.append("text").attr("class", `hull-label ${hu.side === "D" ? "dem" : "rep"}`)
            .attr("text-anchor", "middle").attr("x", g.x).attr("y", g.y).text(hu.text);
        });
      }
    }

    // ---- linked highlighting: one question's answers stand out, the rest fade, short labels appear.
    // f: null | {match(node) -> bool, label(node) -> string}
    function applyFocus(f) {
      gFocus.selectAll("*").remove();
      gNodes.selectAll("circle").classed("fade", f ? (d) => !f.match(d) : false).classed("lit", f ? (d) => f.match(d) : false);
      gEdges.selectAll("line").classed("fade", !!f);
      gLabels.classed("fade", !!f);
      gCall.classed("fade", !!f);
      if (!f || !cur || !f.label) return;
      const hits = cur.nodes.filter(f.match).sort((p, q) => sy(p.y) - sy(q.y));
      const placed = [];
      hits.forEach((n) => {
        const text = f.label(n);
        if (!text) return;
        const w = text.length * 6.1 + 6;
        const x0 = sx(n.x), left = x0 + o.nodeR + 4 + w > o.width - 2;    // flip to the left near the right edge
        const x = left ? x0 - o.nodeR - 4 : x0 + o.nodeR + 4;
        let y = sy(n.y) + 4;
        const box = (yy) => ({ x1: left ? x - w : x, x2: left ? x : x + w, y: yy });
        const hit = (b) => placed.some((p) => b.x1 < p.x2 && p.x1 < b.x2 && Math.abs(p.y - b.y) < 13);
        let guard = 0;
        while (hit(box(y)) && guard++ < 12) y += 13;
        y = Math.max(12, Math.min(H - 4, y));
        placed.push(box(y));
        gFocus.append("text").attr("class", "focus-label").attr("text-anchor", left ? "end" : "start")
          .attr("x", x).attr("y", y).text(text);
      });
    }
    function focus(f) { heldFocus = f || null; applyFocus(heldFocus); }

    // ---- callout: a short note tied to one answer (by node id), written under the picture with a leader
    // line. It follows that answer when the chart switches to another set. cfg: null | {id, text}
    function drawCallout(t) {
      const n = calloutCfg && cur ? cur.nodes.find((q) => q.id === calloutCfg.id) : null;
      if (!n) { gCall.selectAll("*").remove(); return; }
      const lines = wrap(calloutCfg.text, calloutChars(o.width));
      const tw = d3.max(lines, (l) => l.length) * 6.4;
      const x = sx(n.x), y = sy(n.y);
      const tx = Math.min(o.width - tw / 2 - 6, Math.max(tw / 2 + 6, x));
      const ty = H - o.padBottom + 20;
      const first = gCall.select("text").empty();
      if (first) {
        gCall.append("path").attr("class", "callout-line");
        gCall.append("circle").attr("class", "callout-ring");
        const tx0 = gCall.append("text").attr("class", "callout-text").attr("text-anchor", "middle");
        lines.forEach((l, i) => tx0.append("tspan").attr("dy", i ? 15 : 0).text(l));
      }
      const tt = first ? svg.transition().duration(0) : t;
      gCall.select("circle").transition(tt).attr("cx", x).attr("cy", y).attr("r", o.nodeR + 3.5);
      gCall.select("path").transition(tt).attr("d", `M${x},${y + o.nodeR + 3.5} L${x},${ty - 26} L${tx},${ty - 14}`);
      const text = gCall.select("text");
      text.transition(tt).attr("x", tx).attr("y", ty);
      text.selectAll("tspan").transition(tt).attr("x", tx);
    }
    function callout(cfg) { calloutCfg = cfg; gCall.selectAll("*").remove(); drawCallout(svg.transition().duration(0)); }

    // where a node is drawn (for checks and reports)
    const where = (id) => { const n = cur && cur.nodes.find((q) => q.id === id); return n ? { x: sx(n.x), y: sy(n.y) } : null; };

    return { set, highlight, focus, callout, fit, where, get height() { return H; } };
  }

  // Colour key under a network picture
  function legend(container) {
    const el = d3.select(container).append("div").attr("class", "net-legend");
    const row = el.append("div").attr("class", "legend-row scale");
    const bar = row.append("span").attr("class", "legend-gradient").attr("aria-hidden", "true");
    bar.style("background", `linear-gradient(90deg, ${NODE_DEM}, ${NODE_MID}, ${NODE_REP})`);
    const ends = row.append("span").attr("class", "legend-ends");
    ends.append("span").text(`← ${Content.text("legend-left")}`);
    ends.append("span").attr("class", "mid").text(Content.text("legend-mid"));
    ends.append("span").attr("class", "right").text(`${Content.text("legend-right")} →`);
    el.append("div").attr("class", "legend-lines").text(Content.text("legend-lines"));
  }

  // Give nodes a stable key. keyBy "rank" matches nodes across sets by left-to-right order (for morphs).
  function prep(set, { name, keyBy = "id" } = {}) {
    const nodes = set.nodes.map((n) => Object.assign({}, n, { key: n.id }));
    if (keyBy === "rank") {
      const order = nodes.map((_, i) => i).sort((a, b) => nodes[a].x - nodes[b].x || nodes[a].y - nodes[b].y);
      order.forEach((idx, r) => { nodes[idx].key = `rank${r}`; });
    }
    return { name, nodes, edges: set.edges };
  }

  return { chart, legend, prep, wrap, calloutChars, SIDE, BAND, sideOf, nodeColor };
})();
