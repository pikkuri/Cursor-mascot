// 自動で作った物（dance/kit/make_lib.py）。直接は直さない
// 動画から取った関節の位置 → 骨の向き。J[コマ][関節] = [x, y, z]（+x キャラの左、+y 上、+z 正面）
const sub = (a, b) => a.map((x, i) => x - b[i]), len = v => Math.hypot(...v), unit = v => { const l = len(v) || 1; return v.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], T = m => [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1];
const mul = (a, b) => { const o = Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
const rot = (m, v) => [0, 1, 2].map(r => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2]);
const about = (ax, a) => { const [x, y, z] = ax, c = Math.cos(a), s = Math.sin(a), t = 1 - c; return [c + x * x * t, y * x * t + z * s, z * x * t - y * s, 0, x * y * t - z * s, c + y * y * t, z * y * t + x * s, 0, x * z * t + y * s, y * z * t - x * s, c + z * z * t, 0, 0, 0, 0, 1]; };
const frame = (x, y) => { const Y = unit(y), Z = unit(cross(x, Y)), X = cross(Y, Z); return [...X, 0, ...Y, 0, ...Z, 0, 0, 0, 0, 1]; };      // 左向きと上向きから、体の向き
const turn = (a, b) => { const x = cross(a, b), s = len(x), c = dot(a, b); if (s < 1e-6) return c > 0 ? I4 : about(unit(cross(a, Math.abs(a[1]) < .9 ? [0, 1, 0] : [1, 0, 0])), Math.PI); return about(x.map(v => v / s), Math.atan2(s, c)); };
const clamp = (v, a) => Math.max(-a, Math.min(a, v));
// 足の振りを大きくする：真下からの角度を k 倍（80 度まで。もともとそれより上がっている足は、そのまま）
const wide = (d, k) => { const u = unit(d), D = [0, -1, 0], x = cross(D, u), s = len(x), a = Math.atan2(s, dot(D, u)); return s < 1e-4 ? u : rot(about(x.map(v => v / s), Math.max(a, Math.min(1.4, a * k))), D); };
const lean = (m, k) => { const u = rot(m, [0, 1, 0]), x = cross([0, 1, 0], u), s = len(x); return s < 1e-4 ? m : mul(about(x.map(v => v / s), Math.min(.4, Math.atan2(s, u[1]) * (k - 1))), m); };
// 回転どうしを混ぜる（w=0 で a、1 で b）
export const mix = (a, b, w) => {
  if (w >= 1) return b; if (w <= 0) return a; const d = mul(b, T(a)), c = clamp((d[0] + d[5] + d[10] - 1) / 2, 1), g = Math.acos(c); if (g < 1e-4) return b;
  let ax = [d[6] - d[9], d[8] - d[2], d[1] - d[4]]; if (len(ax) < 1e-4) { const k = [0, 5, 10].reduce((p, q) => d[q] > d[p] ? q : p), j = k / 5; ax = [0, 1, 2].map(i => d[j * 4 + i] + (i === j ? 1 : 0)); }      // ちょうど半回転
  return mul(about(unit(ax), g * w), a);
};
// 胸の向き（世界から見た行列）
const chestOf = (j, swing) => lean(frame(sub(j("left_shoulder"), j("right_shoulder")), sub(j("neck"), j("pelvis"))), 1 + (swing - 1) * .5);
// 上げた手を、頭の外へ出す（2026年12月27日。SD は頭が大きく腕が短いので、そのまままねると、上げた手が頭にうもれて見えない）。
// head：頭のだ円（中心 c、半径 r。胸と同じ向きの空間）。手が中に入る分だけ、腕を「ひじを横、手を顔の横の上」か「手を顔の前」へ寄せる。返すのは、寄せる強さ 0〜1 と、寄せる先
function dodge(j, pos, s, C, head) {
  const S = pos[s + "UpperArm"], E = pos[s + "LowerArm"], W = pos[s + "Hand"]; if (!S || !E || !W) return null; const sd = S[0] > 0 ? 1 : -1, a = len(sub(E, S)), b = len(sub(W, E)) * 1.35, B = T(C);
  const u = unit(rot(B, sub(j(s + "_elbow"), j(s + "_shoulder")))), l = unit(rot(B, sub(j(s + "_wrist"), j(s + "_elbow")))), ear = (j("left_ear")[1] + j("right_ear")[1]) / 2, w = Math.max(0, Math.min(1, (j(s + "_wrist")[1] - j("neck")[1]) / Math.max(.05, ear - j("neck")[1])));
  const to = (f, h) => unit(f.map((v, i) => v + (h[i] - v) * w)), su = to([sd * .5, -.15, .85], [sd, .42, .3]), sl = to([-sd * .15, .25, 1], [sd * .5, 1, .3]);
  const out = k => { const U = slide(u, su, k), L = slide(l, sl, k), e = S.map((v, i) => v + U[i] * a); return [.55, 1].every(q => { const h = e.map((v, i) => v + L[i] * b * q); return h.reduce((m, v, i) => m + ((v - head.c[i]) / head.r[i]) ** 2, 0) > 1.12; }); };
  let k = 0; while (k < 1 && !out(k)) k += 1 / 24; return { k: Math.min(1, k), su, sl };
}
const slide = (a, b, k) => k <= 0 ? a : rot(mix(I4, turn(a, b), k), a);      // 向き a を、b の方へ k だけ回す
// 1 コマ分の体の向きを決める。pos：キャラの骨の位置、base：ふだんの姿勢、w：踊りの強さ（始めと終わりは、立ち姿とつなぐ）
export function pose(j, pos, base = {}, w = 1, swing = 1, nod = 0, arms = null) {
  const Q = {}, W = {}, up = sub(j("neck"), j("pelvis")), hips = frame(sub(j("left_hip"), j("right_hip")), sub(j("spine2"), j("pelvis"))), chest = frame(sub(j("left_shoulder"), j("right_shoulder")), up), C = chestOf(j, swing);
  const H = lean(hips, swing); Q.hips = W.hips = H; W.spine = C; Q.spine = mul(T(H), C);
  // 頭：耳と鼻から。うなずきは、ふだんの角度（nod）からの差だけを使う。大きな頭は、向けすぎると顔が見えないので、胸からの差に上限を付ける
  const ear = sub(j("left_ear"), j("right_ear")), face = sub(j("nose"), j("left_ear").map((v, i) => (v + j("right_ear")[i]) / 2)), cy = Math.atan2(chest[8], chest[10]), off = Math.atan2(face[0], face[2]) - cy, yaw = cy + clamp(Math.atan2(Math.sin(off), Math.cos(off)), .7) * .9;
  const pitch = clamp(nodOf(face) - nod, .5) * .6, tilt = clamp(Math.atan2(ear[1], Math.hypot(ear[0], ear[2])), .45) * .9; Q.head = mul(T(C), mul(about([0, 1, 0], yaw), mul(about([1, 0, 0], pitch), about([0, 0, 1], tilt))));
  const limb = (key, next, par, d) => { if (!pos[key] || !pos[next]) return; const r = unit(sub(pos[next], pos[key])), P = W[par]; W[key] = mul(turn(rot(P, r), unit(d)), P); Q[key] = mul(T(P), W[key]); };
  for (const s of ["left", "right"]) {
    const v = (a, b) => sub(j(`${s}_${b}`), j(`${s}_${a}`));
    const g = arms?.[s], arm = (d, to) => g ? rot(C, slide(unit(rot(T(C), d)), to, g.k)) : d;
    limb(s + "UpperArm", s + "LowerArm", "spine", arm(v("shoulder", "elbow"), g?.su)); limb(s + "LowerArm", s + "Hand", s + "UpperArm", arm(v("elbow", "wrist"), g?.sl));      // 腕は大きくしない（曲がって顔の前に来るため。2026年12月26日の試し）
    limb(s + "UpperLeg", s + "LowerLeg", "hips", wide(v("hip", "knee"), swing)); limb(s + "LowerLeg", s + "Foot", s + "UpperLeg", wide(v("knee", "ankle"), swing));
    const f = v("ankle", "foot"), P = W[s + "LowerLeg"]; if (P) Q[s + "Foot"] = mul(T(P), about([0, 1, 0], clamp(Math.atan2(f[0], f[2]), 1.4)));      // 足の裏は、床と平らに
  }
  for (const k in Q) Q[k] = mix(base[k] || I4, Q[k], w); return Q;
}
const nodOf = f => Math.atan2(-f[1], Math.hypot(f[0], f[2]));
const EASE = .35;      // 始めと終わりに、立ち姿とつなぐ秒数
// D：{ names, fps, J }。MOTIONS に入れる形で返す
export function motionOf(D, swing = 1.4, head = null) {
  const I = Object.fromEntries(D.names.map((n, i) => [n, i])), n = D.J.length, sec = n / D.fps, at = i => k => D.J[i][I[k]], nods = D.J.map((_, i) => { const j = at(i); return nodOf(sub(j("nose"), j("left_ear").map((v, q) => (v + j("right_ear")[q]) / 2))); }).sort((a, b) => a - b), nod = nods[n >> 1]; let arms = null;
  // 寄せる強さは、前後のコマとならして、手が急に飛ばないようにする
  const ready = pos => { arms = [...Array(n)].map(() => ({})); if (!head) return; for (const s of ["left", "right"]) { const a = D.J.map((_, i) => dodge(at(i), pos, s, chestOf(at(i), swing), head)); if (!a[0]) continue; const top = a.map((_, i) => Math.max(...[-2, -1, 0, 1, 2].map(q => a[i + q]?.k ?? 0))); a.forEach((g, i) => { let x = 0, y = 0; for (let q = -5; q <= 5; q++) if (top[i + q] !== undefined) { const h = Math.exp(-q * q / 6); x += top[i + q] * h; y += h; } arms[i][s] = { ...g, k: x / y }; }); } };
  return { name: "ダンス", loop: false, n, sec, f: p => { const i = Math.min(n - 1, Math.max(0, Math.round(p * n))), t = i / D.fps, e = Math.min(1, t / EASE, (n - 1 - i) / D.fps / EASE), w = e * e * (3 - 2 * e); return { raw: (pos, base) => { if (!arms) ready(pos); return pose(at(i), pos, base, w, swing, nod, arms[i]); } }; } };
}
