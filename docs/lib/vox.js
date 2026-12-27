// 自動で作った物（dance/kit/make_lib.py）。直接は直さない
const FACEW = 8, KEEP = .2, ISLAND = 12, PARTS = [];
function fill(shell, g, gd, h, open = null) {
  const gg = g * gd, N = gg * h, D6 = [1, -1, g, -g, gg, -gg], dil = shell.slice();
  for (let c = gg; c < N - gg; c++) if (shell[c]) for (const d of D6) dil[c + d] = 1;
  const solid = shell.map(v => v ? 1 : 0); for (let c = gg; c < N - gg; c++) if (dil[c] && !solid[c]) { let ok = 1; for (const d of D6) if (!dil[c + d]) { ok = 0; break; } solid[c] = ok; }
  const st = new Int32Array(gg);
  for (let z = 0; z < h; z++) {
    const o = z * gg, out = new Uint8Array(gg); let k = 0; if (open) { const put = (x, y) => { const c = y * g + x; if (!out[c] && !solid[o + c] && open(x, y, z)) { out[c] = 1; st[k++] = c; } }; for (let x = 0; x < g; x++) { put(x, 0); put(x, gd - 1); } for (let y = 0; y < gd; y++) { put(0, y); put(g - 1, y); } } else { st[k++] = 0; out[0] = 1; }
    while (k) { const c = st[--k], x = c % g; if (x > 0 && !out[c - 1] && !solid[o + c - 1]) { out[c - 1] = 1; st[k++] = c - 1; } if (x < g - 1 && !out[c + 1] && !solid[o + c + 1]) { out[c + 1] = 1; st[k++] = c + 1; } if (c >= g && !out[c - g] && !solid[o + c - g]) { out[c - g] = 1; st[k++] = c - g; } if (c < gg - g && !out[c + g] && !solid[o + c + g]) { out[c + g] = 1; st[k++] = c + g; } }
    for (let c = 0; c < gg; c++) if (!out[c]) solid[o + c] = 1;
  }
  return solid;
}
export function bake(Q, I, S, P, vox, FINE, G, lo, box, pid, wantOwn) {
  const hv = vox / FINE, { n, feat, part } = S, { W, D, H } = box, g = W * FINE, gd = D * FINE, h = H * FINE, gg = g * gd, N = gg * h, nc = P.nc, half = G * FINE / 2, bx = box.x * FINE, by = box.y * FINE, bz = box.z * FINE;
  const id = new Int32Array(N).fill(-1); let used = 0; const cell = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    if (pid >= 0 && part[i] !== pid) { cell[i] = -1; continue; }
    const x = Math.floor(Q[i * 3] / hv + half) - bx, y = Math.floor(Q[i * 3 + 2] / hv + half) - by, z = Math.floor((Q[i * 3 + 1] - lo) / hv) + 1 - bz;
    if (x < 1 || y < 1 || x >= g - 1 || y >= gd - 1 || z < 0 || z >= h - 1) { cell[i] = -1; continue; }
    const c = z * gg + y * g + x; if (id[c] < 0) id[c] = used++; cell[i] = id[c];
  }
  const vote = new Float32Array(used * nc); for (let i = 0; i < n; i++) if (cell[i] >= 0 && !S.mute[i]) vote[cell[i] * nc + P.cl[i]] += (feat[i] ? FACEW * S.cnt[i] : S.wt[i]) * (P.hold[P.cl[i]] === 2 ? 3 : 1);
  const lab = new Uint8Array(N).fill(255), shell = new Uint8Array(N);
  for (let c = 0; c < N; c++) if (id[c] >= 0) { let b = -1, v = 0; for (let k = 0, o = id[c] * nc; k < nc; k++) if (vote[o + k] > v) { v = vote[o + k]; b = k; } if (b >= 0) lab[c] = b; shell[c] = b >= 0 ? 1 : 2; }
  for (let i = 0; i < n; i++) if (cell[i] >= 0 && (I[i * 2] || I[i * 2 + 1])) { const X = Q[i * 3] / hv + half - bx, Y = Q[i * 3 + 2] / hv + half - by, z = (Math.floor((Q[i * 3 + 1] - lo) / hv) + 1 - bz) * gg; for (let k = .5; k <= THICK * FINE; k += .5) { const x = Math.floor(X + I[i * 2] * k), y = Math.floor(Y + I[i * 2 + 1] * k); if (x < 1 || y < 1 || x >= g - 1 || y >= gd - 1) break; const c = z + y * g + x; if (!shell[c]) shell[c] = 2; } }
  // 小さなすき間を閉じてから、水平な断面ごとに中を詰める
  const D6 = [1, -1, g, -g, gg, -gg], solid = fill(shell, g, gd, h, box.open && ((x, y, z) => box.open(Math.floor(x / FINE) + box.x, Math.floor(y / FINE) + box.y, Math.floor(z / FINE) + box.z)));
  // 色のないマスへ、近い表面の色を広げる。次に、外から見えないマスを、外に出ているマスの色にそろえる（髪の下の地肌が、にじんで見えないように）
  const spread = (seed, lab) => { const done = seed.slice(), q = new Int32Array(N); let a = 0, b = 0; for (let c = 0; c < N; c++) if (done[c]) q[b++] = c; while (a < b) { const c = q[a++]; if (c < gg || c >= N - gg) continue; for (const d of D6) { const e = c + d; if (!done[e] && solid[e]) { done[e] = 1; lab[e] = lab[c]; q[b++] = e; } } } };
  spread(shell.map(v => v === 1 ? 1 : 0), lab);
  const exp = new Uint8Array(N); for (let c = 0; c < N; c++) if (solid[c]) { if (c < gg || c >= N - gg) { exp[c] = 1; continue; } for (const d of D6) if (!solid[c + d]) { exp[c] = 1; break; } }
  spread(exp, lab);
  let own = null, fown = null; const np = PARTS.length;
  if (wantOwn) {      // 持ち主：点の多い部位。点のないマスは、いちばん近い部位
    fown = new Uint8Array(N); own = new Uint8Array(W * D * H); const pv = new Float32Array(used * np); for (let i = 0; i < n; i++) if (cell[i] >= 0) pv[cell[i] * np + part[i]]++;
    for (let c = 0; c < N; c++) if (id[c] >= 0) { const o = id[c] * np; let b = 0; for (let k = 1; k < np; k++) if (pv[o + k] > pv[o + b]) b = k; fown[c] = b; }
    spread(id.map(v => v >= 0 ? 1 : 0), fown);
  }
  // 粗いマスへまとめる
  const O = new Uint8Array(W * D * H).fill(255), v = new Float32Array(nc), F3 = FINE ** 3, pc = new Uint8Array(np);
  for (let z = 0; z < H; z++) for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
    let k = 0; v.fill(0); if (own) pc.fill(0);
    for (let c = 0; c < FINE; c++) for (let b = 0; b < FINE; b++) for (let a = 0; a < FINE; a++) { const e = (z * FINE + c) * gg + (y * FINE + b) * g + x * FINE + a; if (solid[e]) { k++; if (own) pc[fown[e]]++; v[lab[e]] += 1 + 2 * exp[e] + (exp[e] && lab[e] >= P.nb ? FACEW - 1 : 0); } }
    if (k / F3 >= KEEP) { let m = 0; for (let c = 1; c < nc; c++) if (v[c] > v[m]) m = c; const o = (z * D + y) * W + x; O[o] = m; if (own) { let b = 0; for (let c = 1; c < np; c++) if (pc[c] > pc[b]) b = c; own[o] = b; } }
  }
  islands(O, W, D, H); calm(O, W, D, P.hold, P.grain);
  return { vox: O, own };
}
const THICK = 2.5;
function islands(O, G, D, H) {
  const seen = new Uint8Array(O.length), st = [];
  for (let s = 0; s < O.length; s++) {
    if (O[s] === 255 || seen[s]) continue; const got = []; st.push(s); seen[s] = 1;
    while (st.length) { const c = st.pop(); got.push(c); const z = Math.floor(c / G / D), y = Math.floor(c / G) % D, x = c % G; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let d = -1; d < 2; d++) { const X = x + d, Y = y + b, Z = z + a; if (X < 0 || Y < 0 || Z < 0 || X >= G || Y >= D || Z >= H) continue; const e = (Z * D + Y) * G + X; if (!seen[e] && O[e] !== 255) { seen[e] = 1; st.push(e); } } }
    if (got.length < ISLAND) for (const c of got) O[c] = 255;
  }
}
function calm(O, G, Dp, hold, grain = 0) {
  const I = O.slice(), L = Dp * G, N = I.length, cnt = new Uint8Array(256), D = []; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let d = -1; d < 2; d++) if (a || b || d) D.push((a * Dp + b) * G + d);
  const lo = L + G + 1, end = N - lo, out = c => c >= lo && c < end && (I[c + 1] === 255 || I[c - 1] === 255 || I[c + G] === 255 || I[c - G] === 255 || I[c + L] === 255), max = grain || (N / L > 90 ? 4 : 1), seen = new Uint8Array(N);
  for (let s = lo; s < end; s++) {
    const k = I[s]; if (k === 255 || hold[k] || seen[s] || !out(s)) continue;
    const got = [s]; seen[s] = 1; for (let i = 0; i < got.length; i++) for (const d of D) { const e = got[i] + d; if (I[e] === k && !seen[e] && out(e)) { seen[e] = 1; got.push(e); } }
    if (got.length > max) continue;
    cnt.fill(0); let m = k, all = 0; for (const c of got) for (const d of D) { const q = I[c + d]; if (q !== 255 && q !== k && !hold[q]) { all++; if (++cnt[q] > cnt[m]) m = q; } }
    if (m !== k && cnt[m] >= 5 && cnt[m] >= all * .25) for (const c of got) O[c] = m;
  }
}
