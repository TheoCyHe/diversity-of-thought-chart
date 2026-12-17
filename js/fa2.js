// ForceAtlas2 as Gephi runs it, with Gephi's default settings for a small graph: linear attraction,
// scaling 10, gravity 1, edge weight influence 1, mass = 1 + degree. This follows Gephi's algorithm step
// by step (forces, then its adaptive-speed rule), like the Python port (the fa2_modified package) used for
// the precomputed pictures in data/drawings.json. Both settle at a force balance of the same forces.
// Then: PCA rotation, centring, and a 180-degree turn if needed so Democratic-side answers are on the left.
// Output coordinates are in the layout's own units (never rescaled), like site/data/drawings.json.

const FA2 = (() => {
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // W: n x n symmetric matrix of non-negative weights (0 = no edge)
  function layout(W, { iterations = 2000, seed = 1, scaling = 10, gravity = 1 } = {}) {
    const n = W.length;
    const rnd = mulberry32(seed);
    const x = new Float64Array(n), y = new Float64Array(n), mass = new Float64Array(n);
    const edges = [];
    for (let i = 0; i < n; i++) {
      x[i] = rnd(); y[i] = rnd();
      let deg = 0;
      for (let j = 0; j < n; j++) if (j !== i && W[i][j] > 0) { deg++; if (j > i) edges.push([i, j, W[i][j]]); }
      mass[i] = 1 + deg;
    }
    const dx = new Float64Array(n), dy = new Float64Array(n), odx = new Float64Array(n), ody = new Float64Array(n);
    let speed = 1, speedEff = 1;
    const optJitter = 0.05 * Math.sqrt(n), minJitter = Math.sqrt(optJitter), maxJitter = 10, minSpeedEff = 0.05;

    for (let it = 0; it < iterations; it++) {
      for (let i = 0; i < n; i++) { odx[i] = dx[i]; ody[i] = dy[i]; dx[i] = 0; dy[i] = 0; }
      // repulsion between every pair: scaling * mass_i * mass_j / distance
      for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
        const xd = x[i] - x[j], yd = y[i] - y[j], d2 = xd * xd + yd * yd;
        if (d2 > 0) {
          const f = scaling * mass[i] * mass[j] / d2;
          dx[i] += xd * f; dy[i] += yd * f; dx[j] -= xd * f; dy[j] -= yd * f;
        }
      }
      // gravity towards the origin: mass * gravity
      for (let i = 0; i < n; i++) {
        const d = Math.hypot(x[i], y[i]);
        if (d > 0) { const f = mass[i] * gravity / d; dx[i] -= x[i] * f; dy[i] -= y[i] * f; }
      }
      // linear attraction along each edge: weight * distance
      for (let e = 0; e < edges.length; e++) {
        const i = edges[e][0], j = edges[e][1], w = edges[e][2];
        const xd = x[i] - x[j], yd = y[i] - y[j];
        dx[i] -= xd * w; dy[i] -= yd * w; dx[j] += xd * w; dy[j] += yd * w;
      }
      // Gephi's adaptive speed: slow down when nodes swing back and forth, speed up when they travel
      let swing = 0, traction = 0;
      for (let i = 0; i < n; i++) {
        swing += mass[i] * Math.hypot(odx[i] - dx[i], ody[i] - dy[i]);
        traction += 0.5 * mass[i] * Math.hypot(odx[i] + dx[i], ody[i] + dy[i]);
      }
      let jitter = Math.max(minJitter, Math.min(maxJitter, optJitter * traction / (n * n)));
      if (traction && swing / traction > 2) { if (speedEff > minSpeedEff) speedEff *= 0.5; jitter = Math.max(jitter, 1); }
      const target = swing === 0 ? Infinity : jitter * speedEff * traction / swing;
      if (swing > jitter * traction) { if (speedEff > minSpeedEff) speedEff *= 0.7; } else if (speed < 1000) speedEff *= 1.3;
      speed = speed + Math.min(target - speed, 0.5 * speed);
      if (!Number.isFinite(speed) || !Number.isFinite(speedEff)) break;     // nothing moves any more
      for (let i = 0; i < n; i++) {
        const sw = mass[i] * Math.hypot(odx[i] - dx[i], ody[i] - dy[i]);
        const f = speed / (1 + Math.sqrt(speed * sw));
        x[i] += dx[i] * f; y[i] += dy[i] * f;
      }
    }
    return Array.from({ length: n }, (_, i) => [x[i], y[i]]);
  }

  // PCA-rotate, centre, and turn 180 degrees if the Democratic-side answers aren't on the left.
  // demWeight[i] >= 0: how Democratic answer i is (max(0, -phi_party) in the export).
  function orient(P, demWeight) {
    const n = P.length;
    const mx = P.reduce((s, p) => s + p[0], 0) / n, my = P.reduce((s, p) => s + p[1], 0) / n;
    let cxx = 0, cyy = 0, cxy = 0;
    P.forEach(([a, b]) => { cxx += (a - mx) ** 2; cyy += (b - my) ** 2; cxy += (a - mx) * (b - my); });
    const th = 0.5 * Math.atan2(2 * cxy, cxx - cyy), c = Math.cos(th), s = Math.sin(th);
    let Q = P.map(([a, b]) => [(a - mx) * c + (b - my) * s, -(a - mx) * s + (b - my) * c]);
    let sw = 0, sx = 0;
    Q.forEach((q, i) => { const w = demWeight[i] + 1e-9; sw += w; sx += w * q[0]; });
    if (sx / sw > 0) Q = Q.map(([a, b]) => [-a, -b]);
    return Q;
  }

  return { layout, orient };
})();
