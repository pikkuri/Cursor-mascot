// 動画から、人の動きを読み取る（ブラウザの中だけで動く。動画はどこにも送らない）。dance/extract.py を書き直した物で、返す形も同じ
// 向き：+x キャラの左、+y 上、+z 正面（メートル、腰のまん中 = 0）
const NAMES = ["pelvis", "spine2", "neck", "left_ear", "right_ear", "nose", ...["left", "right"].flatMap(s => ["shoulder", "elbow", "wrist", "hand", "hip", "knee", "ankle", "foot"].map(p => `${s}_${p}`))], H = 720;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), hyp = Math.hypot, sin = Math.sin, cos = Math.cos;
const quant = (a, q) => { const s = [...a].sort((x, y) => x - y), k = (s.length - 1) * q, i = Math.floor(k); return s[i] + ((s[i + 1] ?? s[i]) - s[i]) * (k - i); };

let net = null, kind = "";
export async function ready(how = "CPU") {
  if (net && kind === how) return net; net?.close(); net = null;
  const { FilesetResolver, PoseLandmarker } = await import("./mediapipe/vision_bundle.js"), base = new URL("./mediapipe", import.meta.url).href, set = await FilesetResolver.forVisionTasks(base);
  net = await PoseLandmarker.createFromOptions(set, { baseOptions: { modelAssetPath: base + "/pose_landmarker_full.task", delegate: how }, runningMode: "VIDEO", numPoses: 1, minPoseDetectionConfidence: .4, minTrackingConfidence: .4 }); kind = how; return net;
}
const seek = (v, t) => new Promise((ok, no) => { const end = f => () => { clearTimeout(q); v.onseeked = v.onerror = null; f(); }, q = setTimeout(end(() => no(new Error("動画のコマを読めませんでした。別の動画で試してください。"))), 15000); v.onseeked = end(ok); v.onerror = end(() => no(new Error("この動画は、ブラウザで開けません。"))); v.currentTime = t; });

let clock = 0;      // 1 つの道具に渡す時刻は、増え続けないといけない
export async function read(video, start, length, fps, tick = () => 0, how = "CPU") {
  const lm = await ready(how), n = Math.min(Math.round(length * fps), Math.floor((video.duration - start) * fps)), W = Math.max(2, Math.round(video.videoWidth * H / video.videoHeight / 2) * 2), cv = new OffscreenCanvas(W, H), o = cv.getContext("2d", { willReadFrequently: how === "CPU" }), got = [], screen = [], small = [], step = [0], t0 = clock + 1000, sm = new OffscreenCanvas(48, 48), so = sm.getContext("2d", { willReadFrequently: true });
  for (let i = 0; i < n; i++) {
    await seek(video, Math.min(video.duration - .001, start + (i + .5) / fps - .001)); o.drawImage(video, 0, 0, W, H); clock = t0 + Math.round(i * 1000 / fps);
    so.drawImage(cv, 0, 0, 48, 48); const px = so.getImageData(0, 0, 48, 48).data, g = new Float32Array(2304); for (let k = 0; k < 2304; k++) g[k] = .299 * px[k * 4] + .587 * px[k * 4 + 1] + .114 * px[k * 4 + 2]; small.push(g);
    // カメラが切り替わったら、真っ黒な絵を 1 枚はさんで、前の場面の体を追わせない（探し直させる）
    if (i) { step[i] = g.reduce((s, v, k) => s + Math.abs(v - small[i - 1][k]), 0) / 2304; small[i - 1] = null; if (step[i] > 14 && step[i] > 2.6 * quant(step.slice(Math.max(1, i - 6), i).concat(i < 2 ? 0 : []), .5)) { o.fillRect(0, 0, W, H); lm.detectForVideo(cv, clock - 10, () => {}); o.drawImage(video, 0, 0, W, H); } }
    lm.detectForVideo(cv, clock, r => { const w = r.worldLandmarks[0], s = r.landmarks[0]; got.push(w ? w.map(p => [p.x, p.y, p.z, p.visibility]) : null); screen.push(s ? s.map(p => [p.x, p.y]) : null); }); tick((i + 1) / n);
  }
  return shape(got, screen, fps, step);
}

// 絵が急に変わったコマのうち、体の写り方も飛んだ所だけが、カメラの切り替わり（照明が変わっただけの所は数えない）
function cutsIn(d, at) {
  const med = l => l.length ? quant(l, .5) : 0, n = d.length, out = [], hop = at.map((f, i) => i ? f.reduce((s, p, j) => s + hyp(p[0] - at[i - 1][j][0], p[1] - at[i - 1][j][1]), 0) / f.length : 0), near = (l, i, r) => [...l.slice(Math.max(1, i - r), i), ...l.slice(i + 1, i + 1 + r)];
  for (let i = 3; i <= n - 3; i++) if (d[i] > 14 && d[i] > 2.6 * med(near(d, i, 6)) && d[i] >= Math.max(...d.slice(Math.max(0, i - 2), i + 3)) && !(i - out.at(-1) < 3)) out.push(i);
  return out.filter(c => hop[c] > .025 && hop[c] > 2 * med(near(hop, c, 5)));
}
// 場面ごとに読んだ後に残る段差を、切り替わりの前後 0.25 秒ほどへ分けてつなぐ
function join(p, cuts, fps) {
  const q = p.map(f => f.map(v => v.slice())), e = [0, ...cuts, p.length];
  cuts.forEach((c, k) => { for (let j = 0; j < 33; j++) for (let x = 0; x < 3; x++) { const jump = (p[c][j][x] + p[c + 1][j][x] - p[c - 2][j][x] - p[c - 1][j][x]) / 2; for (let i = e[k]; i < e[k + 2]; i++) q[i][j][x] += (i < c ? 1 : -1) * jump / 2 * Math.exp(-(((i < c ? c - 1 - i : i - c) / (.16 * fps)) ** 2)); } });
  return q;
}
// 足が画面の外にある間は、見えていた時の動きから補う。長く見えない時は、軽く立つ形に寄せる
function legs(p, see, fps) {
  const q = p.map(f => f.map(v => v.slice())), n = p.length, len = f => hyp(...f[23].map((v, k) => v - f[25][k])) + hyp(...f[25].map((v, k) => v - f[27][k])), long = Math.max(.6, quant(p.map(len), .6));
  for (const [s, x] of [[0, 1], [1, -1]]) {
    const hip = 23 + s, ks = [25 + s, 27 + s, 29 + s, 31 + s], stand = [[.05 * x, -.49, .06], [.09 * x, -.98, 0], [.09 * x, -1.03, -.04], [.13 * x, -1.05, .11]].map(v => v.map(c => c * long)), w0 = see.map(f => clamp((f[27 + s] - .35) / .3, 0, 1)), w = w0.map((_, k) => Math.min(...w0.slice(Math.max(0, k - 1), k + 2)));
    for (let k = 0; k < n; k++) if (w[k] < 1) { const g = w.map((v, t) => v * Math.exp(-.5 * ((t - k) / (.12 * fps)) ** 2)), sum = g.reduce((a, b) => a + b, 0); ks.forEach((j, m) => { for (let c = 0; c < 3; c++) { let v = .15 * stand[m][c]; for (let t = 0; t < n; t++) if (g[t] > 1e-6) v += g[t] * (p[t][j][c] - p[t][hip][c]); q[k][j][c] = p[k][hip][c] + w[k] * (p[k][j][c] - p[k][hip][c]) + (1 - w[k]) * v / (sum + .15); } }); }
  }
  return q;
}

export function shape(got, screen, fps, step = []) {
  const n = got.length, ok = got.flatMap((g, i) => g ? [i] : []); if (ok.length < Math.max(8, n * .5)) throw new Error("人の体を、うまく見つけられませんでした。1 人だけが、頭から足先まで写っている所を選んでください。");
  // 見失ったコマは、前後からつなぐ
  let q = 0; const a = got.map((g, i) => { if (g) return g; while (q < ok.length && ok[q] < i) q++; const r = ok[Math.min(q, ok.length - 1)], l = ok[Math.max(0, q - 1)], k = r > l ? clamp((i - l) / (r - l), 0, 1) : 0; return got[l].map((p, j) => p.map((v, c) => v + (got[r][j][c] - v) * k)); });
  const link = (f, i, j) => { const r = ok.find(k => k >= i) ?? ok.at(-1), l = ok.findLast(k => k <= i) ?? ok[0], k = r > l ? (i - l) / (r - l) : 0; return f(l, j).map((v, c) => v + (f(r, j)[c] - v) * k); }, inside = (i, j) => { const [x, y] = screen[i][j]; return [x > -.02 && x < 1.02 && y > -.02 && y < 1.02 ? got[i][j][3] : 0]; };
  const cuts = step.length === n ? cutsIn(step, got.map((_, i) => [0, 11, 12, 23, 24, 25, 26].map(j => link((k, j) => screen[k][j], i, j)))) : [], see = got.map((_, i) => got[ok[0]].map((_, j) => link(inside, i, j)[0])), e = [0, ...cuts, n], raw = a.map(f => f.map(([x, y, z]) => [x, -y, -z]));
  const p = smooth(legs(join(e.slice(1).flatMap((b, k) => steady(smooth(raw.slice(e[k], b), Math.max(.6, fps * .045)), fps)), cuts, fps), see, fps), .6), mid = (f, i, j) => f[i].map((v, k) => (v + f[j][k]) / 2);
  const J = p.map(f => { const pel = mid(f, 23, 24), neck = mid(f, 11, 12); return [pel, pel.map((v, k) => v + .55 * (neck[k] - v)), neck, f[7], f[8], f[0], ...[0, 1].flatMap(s => [f[11 + s], f[13 + s], f[15 + s], mid(f, 17 + s, 19 + s), f[23 + s], f[25 + s], f[27 + s], f[31 + s]])].map(v => v.map(x => Math.round(x * 1e4) / 1e4)); });
  const warn = [], sc = ok.map(i => screen[i]), mean = l => l.reduce((s, v) => s + v, 0) / l.length;
  if (mean(sc.flatMap(s => [s[27][1] > 1, s[28][1] > 1].map(Number))) > .3 || mean(a.flatMap(f => [f[27][3], f[28][3]])) < .4) warn.push("足もとが写っていない所があります。足の動きが、少しおかしくなることがあります。");
  const back = mean(p.map((f, i) => { const s = f[11].map((v, k) => v - f[12][k]), u = J[i][2].map((v, k) => v - J[i][0][k]); return s[0] * u[1] - s[1] * u[0] > 0 ? 0 : 1; })); if (back > .3) warn.push("後ろを向いている所があります。");
  if (ok.length < n * .9) warn.push("体を見失った所があります。前後の動きから、つないでいます。");
  return { names: NAMES, fps, warn, J, found: ok.length, cuts: cuts.map(c => c / fps) };
}
function smooth(a, sigma) {
  const r = Math.floor(3 * sigma + 1), k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-.5 * ((i - r) / sigma) ** 2)), s = k.reduce((x, y) => x + y, 0), n = a.length;
  return a.map((f, i) => f.map((p, j) => p.map((_, c) => { let v = 0; for (let q = -r; q <= r; q++) v += k[q + r] * a[clamp(i + q, 0, n - 1)][j][c]; return v / s; })));
}
// 肩・腰・頭の向きは、体の幅がちゃんと出ているコマだけを信じて、ほかは前後から決める（腕が顔の前に来た時や横向きで、向きを読みちがえるため）
function steady(p, fps) {
  const n = p.length, ix = [...Array(n).keys()];
  const turn = (l, r) => { const v = p.map(f => f[l].map((x, c) => x - f[r][c])), w = v.map(q => hyp(...q)), full = quant(w, .75); return { yaw: v.map(q => Math.atan2(-q[2], q[0])), trust: w.map(x => clamp((x / full - .55) / .35, 0, 1) ** 2), roll: v.map(q => clamp(q[1] / full, -.45, .45)), full }; };
  const fill = ({ yaw, trust }) => ix.map(k => { let x = 0, y = 0; for (const i of ix) { const g = trust[i] * (Math.exp(-.5 * ((i - k) / (.07 * fps)) ** 2) + .02 * Math.exp(-.5 * ((i - k) / (.35 * fps)) ** 2)) + 1e-9; x += g * cos(yaw[i]); y += g * sin(yaw[i]); } return Math.atan2(y, x); });
  const S = turn(11, 12), P = turn(23, 24), E = turn(7, 8), sy = fill(S), hy = fill(P), ey = fill(E), wrap = d => Math.atan2(sin(d), cos(d));
  return p.map((f, i) => {
    const q = f.map(v => v.slice()), d = wrap(sy[i] - hy[i]), over = Math.sign(d) * Math.max(0, Math.abs(d) - .9) / 2, my = sy[i] - over;      // 腰は、50 度より先へはねじれない
    for (const [l, r, y, roll, w, L, R] of [[11, 12, my, S.roll[i], S.full, [13, 15, 17, 19, 21], [14, 16, 18, 20, 22]], [23, 24, hy[i] + over, P.roll[i], P.full, [25, 27, 29, 31], [26, 28, 30, 32]]]) {
      const c = f[l].map((v, k) => (v + f[r][k]) / 2), u = [cos(y), roll, -sin(y)], m = w / 2 / hyp(...u); for (const [a, s, rest] of [[l, 1, L], [r, -1, R]]) { q[a] = c.map((v, k) => v + s * u[k] * m); for (const k of rest) q[k] = f[k].map((v, e) => v - f[a][e] + q[a][e]); }
    }
    const e = my + clamp(wrap(ey[i] - my), -1.2, 1.2), c = f[7].map((v, k) => (v + f[8][k]) / 2), side = [cos(e), E.roll[i], -sin(e)].map(v => v * E.full / 2), o = f[0].map((v, k) => v - c[k]), flat = hyp(o[0], o[2]);
    q[7] = c.map((v, k) => v + side[k]); q[8] = c.map((v, k) => v - side[k]); q[0] = [c[0] + sin(e) * flat, c[1] + o[1], c[2] + cos(e) * flat]; return q;
  });
}
