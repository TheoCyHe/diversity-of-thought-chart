// Loads site/data/*.json and builds the table of {{placeholder}} values used in content.md.
// Nothing here computes new results: it only reads, rounds and formats numbers already in site/data/.

const Data = (() => {
  const FILES = ["drawings", "pool", "layouts", "multiverse", "items", "playground", "metric_grid", "prolific", "identity"];
  const D = {};

  async function load() {
    await Promise.all(FILES.map(async (f) => {
      const r = await fetch(`data/${f}.json`, { cache: "no-store" });
      if (!r.ok) throw new Error(`Could not load data/${f}.json (${r.status})`);
      // multiverse.json contains bare NaN values (not valid JSON); read them as null.
      D[f] = JSON.parse((await r.text()).replace(/([:,\[]\s*)-?NaN/g, "$1null"));
    }));
    return D;
  }

  // ---- formatting helpers -------------------------------------------------
  const pctMore = (logRatio) => Math.round((Math.exp(Math.abs(logRatio)) - 1) * 100); // "35% more"
  const ratio1 = (logRatio) => Math.exp(Math.abs(logRatio)).toFixed(1);               // "1.3"
  const ratio2 = (logRatio) => Math.exp(Math.abs(logRatio)).toFixed(2);               // "1.35"
  const pct = (share) => Math.round(share * 100);                                      // 0.94 -> 94
  const num = (n) => Math.round(n).toLocaleString("en-US");                            // 1776 -> 1,776
  const dec2 = (x) => x.toFixed(2);
  const dec3 = (x) => x.toFixed(3).replace(/^0\./, ".");

  function gridRow(dataset, metric, band = 0.1, dk = false) {
    return D.metric_grid.rows.find((r) => r.dataset === dataset && r.metric === metric
      && Math.abs(r.band - band) < 1e-9 && r.dk_as_node === dk);
  }
  function profile(source, group, v) {
    return D.prolific.profile.find((r) => r.source === source && r.group === group && r.var === v);
  }
  const ageShare = (row) => row[Object.keys(row).find((k) => k.startsWith("share_18"))];
  function compo(survey, scheme, metric) {
    return D.prolific.composition.find((c) => c.survey === survey && c.scheme === scheme && c.metric === metric);
  }
  function idComp(set, comparison) {
    return D.identity.comparisons.find((c) => c.set === set && c.comparison === comparison);
  }
  // Try it pool (pool.json): everyone who answered that one question, weighted
  function poolShare(itemKey, party, optionName) {
    return D.pool.nodes.find((n) => n.item === itemKey && n.option === optionName).share[party];
  }
  const poolItem = (itemKey) => D.pool.items.find((it) => it.key === itemKey);

  // ---- the placeholder table ---------------------------------------------
  function placeholders() {
    const P = {};
    const viral = D.drawings.sets.viral, mirror = D.drawings.sets.mirror;

    // Original study (Prolific)
    P["prolific.n"] = num(D.layouts.prolific.n);
    P["prolific.n_dem"] = num(profile("prolific", "Dem", "age").n);
    P["prolific.n_rep"] = num(profile("prolific", "Rep", "age").n);
    P["prolific.n_ind"] = num(profile("prolific", "Ind", "age").n);
    P["prolific.b.pct_more"] = pctMore(gridRow("prolific", "b").log_ratio);
    P["prolific.young.dem"] = pct(ageShare(profile("prolific", "Dem", "age")));
    P["prolific.young.rep"] = pct(ageShare(profile("prolific", "Rep", "age")));

    // National survey, paper's 8 topics
    P["anes2020.n"] = num(D.layouts.anes2020.n);
    P["anes2020.b.pct_more"] = pctMore(gridRow("anes2020", "b").log_ratio);
    P["anes2024.young.dem"] = pct(ageShare(profile("anes2024", "Dem", "age")));
    P["anes2024.young.rep"] = pct(ageShare(profile("anes2024", "Rep", "age")));

    // Viral 8 in ANES 2024 (reference cell: metric_grid, 20 layout seeds)
    P["viral.n"] = num(viral.n);
    P["viral.b.pct_more"] = pctMore(gridRow("anes2024", "b").log_ratio);
    P["viral.b.ratio"] = ratio1(gridRow("anes2024", "b").log_ratio);
    P["viral.b.ratio2"] = ratio2(gridRow("anes2024", "b").log_ratio);
    P["viral.b.dem"] = dec2(gridRow("anes2024", "b").dem);
    P["viral.b.rep"] = dec2(gridRow("anes2024", "b").rep);
    P["viral.c.pct_more"] = pctMore(gridRow("anes2024", "c").log_ratio);   // members' spread (FAQ "varied people")

    // The reversed 8: a set built like the original 8 (drawings.json "mirror")
    P["mirror.n"] = num(mirror.n);
    P["mirror.b.pct_more"] = pctMore(mirror.metrics.b.log_ratio);

    // 1,000 random 8-question sets (pool A, k = 8)
    const b = D.multiverse.pools.A_k8.log_ratio.b;
    const eq = Math.log(1.05);
    const sorted = [...b].sort((x, y) => x - y);
    const median = (sorted[499] + sorted[500]) / 2;
    const shareRep = b.filter((x) => x > eq).length / b.length;
    P["multiverse.n_sets"] = num(D.multiverse.pools.A_k8.n_sets);
    P["multiverse.share_rep"] = pct(shareRep);
    P["multiverse.share_dem"] = pct(b.filter((x) => x < -eq).length / b.length);
    P["multiverse.share_equal"] = pct(b.filter((x) => Math.abs(x) <= eq).length / b.length);
    P["multiverse.out_of_5"] = Math.round(shareRep * 5);
    P["multiverse.median_pct_more"] = pctMore(median);
    P["multiverse.viral_percentile"] = pct(b.filter((x) => x < viral.metrics.b.log_ratio).length / b.length);
    // Same 1,000 sets, the "how spread out are the members" measure (c); same 5% band as for b
    const c = D.multiverse.pools.A_k8.log_ratio.c.filter((x) => x !== null && Number.isFinite(x));
    P["multiverse.c_share_rep"] = pct(c.filter((x) => x > eq).length / c.length);
    P["multiverse.c_share_dem"] = pct(c.filter((x) => x < -eq).length / c.length);

    // Section 3 pair: two questions from the same spending battery (pool.json)
    P["pair.sch.dem_inc"] = pct(poolShare("spend_schools", "Dem", "increase"));
    P["pair.sch.rep_inc"] = pct(poolShare("spend_schools", "Rep", "increase"));
    P["pair.bor.dem_inc"] = pct(poolShare("spend_border", "Dem", "increase"));
    P["pair.bor.rep_inc"] = pct(poolShare("spend_border", "Rep", "increase"));
    P["pair.sch.dem_var"] = dec2(poolItem("spend_schools").entropy.Dem);   // "how varied" (0 to 1)
    P["pair.sch.rep_var"] = dec2(poolItem("spend_schools").entropy.Rep);
    P["pair.bor.dem_var"] = dec2(poolItem("spend_border").entropy.Dem);
    P["pair.bor.rep_var"] = dec2(poolItem("spend_border").entropy.Rep);

    // Section 3 wording (GSS 2024 random halves)
    const w = D.items.gss2024_wording_pairs.natfare.versions;
    P["wording.welfare.dem_top"] = pct(w.natfare.parties.Dem.shares[w.natfare.options.indexOf("too little")]);
    P["wording.poor.dem_top"] = pct(w.natfarey.parties.Dem.shares[w.natfarey.options.indexOf("too little")]);
    P["wording.welfare.dem_split"] = dec2(w.natfare.parties.Dem.entropy);
    P["wording.poor.dem_split"] = dec2(w.natfarey.parties.Dem.entropy);

    // FAQ: resampling the original sample
    const bs = D.prolific.bootstrap;
    P["boot.n_draws"] = num(bs.n_draws);
    P["boot.b_same"] = num(Math.round(bs.intervals.b.share_draws_same_direction * bs.n_draws));
    P["boot.knot_same"] = num(Math.round(bs.intervals.a2.share_draws_same_direction * bs.n_draws));

    // FAQ: composition (ANES 2024 reweighted to Prolific's party-specific age mix)
    const cb = compo("anes2024", "age", "b");
    P["compo.2024.b.pct_standard"] = pctMore(cb.standard.log_ratio);
    P["compo.2024.b.pct_age"] = pctMore(cb.reweighted.log_ratio);

    // FAQ: robustness (viral 8, ANES 2024)
    P["robust.strong.b.pct_more"] = pctMore(idComp("viral_anes2024", "R vs D, strong").b_log_ratio);
    P["robust.dk.b.pct_more"] = pctMore(gridRow("anes2024", "b", 0.1, true).log_ratio);
    P["robust.all38.b.pct_more"] = pctMore(D.playground.presets.all_38.browser_formula_band010.b_log_ratio);

    // Replication
    P["replication.h1"] = dec3(bs.intervals.H1.original);
    P["replication.h2"] = dec3(bs.intervals.H2.original);

    // Try it (pool.json: all 71 pool-A questions)
    P["pool.n"] = num(D.pool.n);
    P["pool.k"] = num(D.pool.items.length);
    P["pool.viral_browser_pct_more"] = pctMore(D.pool.presets.viral.browser.b_log_ratio);

    for (const k in P) P[k] = String(P[k]);
    return P;
  }

  return { load, placeholders, get: () => D, pctMore };
})();
