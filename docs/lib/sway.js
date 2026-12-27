// 自動で作った物（dance/kit/make_lib.py）。直接は直さない
// 髪・しっぽ・リボンの揺れ。VRM に登録された「揺れる骨」を、ばねでつないだ棒として動かし、コマごとの行列にする。
// くり返す動きは、何周か回して落ち着いた所を取り出すので、最後のコマと最初のコマがつながる。
import { I4, mul, apply, about } from "./mat.js";
import { bones, MOTIONS } from "./pose.js";
import { KEYS } from "./keys.js";
const DT = 1 / 120, { hypot, min, max, sin, cos, acos, PI } = Math;
// w：ばねの速さ、z：おさまり方、wind：風の受けやすさ、wag：自分で左右に振る大きさ
const KIND = { hair: { w: 10, z: .32, wind: 1, wag: 0 }, tail: { w: 9, z: .4, wind: .7, wag: .16 }, ear: { w: 20, z: .45, wind: .25, wag: 0 }, cloth: { w: 12, z: .4, wind: .8, wag: 0 }, heavy: { w: 18, z: .7, wind: .5, wag: 0 } };
const WIND = { idle: .03, walk: .09, run: .24 };      // 進む向きと反対（後ろ）へ流れる強さ
export const kindOf = n => /pony|twin/i.test(n) ? "hair" : /tail|sippo|しっぽ|尻尾|尾/i.test(n) ? "tail" : /ear(?![a-z])|mimi|耳/i.test(n) ? "ear" : /ribbon|himo|skirt|coat|tie|リボン|紐|ひも|スカート|ネクタイ|袖|裾|マント|帯|フリル/i.test(n) ? "cloth" : "hair";

const dir = (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2], m[1] * v[0] + m[5] * v[1] + m[9] * v[2], m[2] * v[0] + m[6] * v[1] + m[10] * v[2]];
const unit = v => { const l = hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// 向き a を b に重ねる回転
function turn(a, b) {
  const c = dot(a, b); if (c > 1 - 1e-9) return I4(); if (c < -.999) return I4();
  const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0], k = 1 / (1 + c);
  return [c + x * x * k, y * x * k + z, z * x * k - y, 0, x * y * k - z, c + y * y * k, z * y * k + x, 0, x * z * k + y, y * z * k - x, c + z * z * k, 0, 0, 0, 0, 1];
}
// 向き a から b へ、角度 q だけ回した向き。ほぼ逆向きの時は、横へ倒れる向きに回す
function toward(a, b, q) {
  let k = dot(a, b), o = [0, 1, 2].map(i => b[i] - a[i] * k); if (hypot(...o) < .05) o = [a[1] + .01, -a[0], a[2] * .1 + .3].map((v, i, A) => v - a[i] * dot(A, a));
  o = unit(o); return [0, 1, 2].map(i => a[i] * cos(q) + o[i] * sin(q));
}
// 揺れる骨を、親にそのまま付いて行かせた時の行列（立ち姿と、揺れ 0 の時）
export function rigid(springs, K) { const A = K.slice(); springs.forEach(s => A.push(A[s.parent])); return A; }

// springs：[{ parent, key, p, tail, kind }]（親が先。parent は行列の番号、key は体の区分）。返すのは、コマごとの行列の並び
// droop の付いた骨（ぶかぶかの袖など）は、元の形へ戻らずに、真下へ垂れる。floor：コマごとの床の高さ（あれば、垂れた先を床より上に止める）
export function sway(springs, pos, motion, amount, floor) {
  const M = MOTIONS[motion], n = KEYS.length, frames = [];
  if (!springs.length || !(amount > 0)) { for (let i = 0; i < M.n; i++) frames.push(rigid(springs, bones(pos, M.f(i / M.n)))); return frames; }
  const J = springs.map(s => { const d = [0, 1, 2].map(k => s.tail[k] - s.p[k]), len = hypot(...d); return { ...s, ...KIND[s.kind], len, r: unit(d), x: null, v: [0, 0, 0] }; });
  // 1 本の毛束で曲がる角度の合計に、上限を付ける（骨の数が多いほど、1 か所の曲がりは小さい）。顔の前の髪は、目を隠さないように控えめ
  const long = J.map(() => 1), head = KEYS.indexOf("head"); for (let i = J.length - 1; i >= 0; i--) { const q = J[i].parent - n; if (q >= 0) long[q] = max(long[q], long[i] + 1); }
  J.forEach((s, i) => { const q = s.parent - n; s.root = q >= 0 ? J[q].root : s; s.count = q >= 0 ? s.root.count : long[i]; if (s.root === s) { const x = s.p[0] - pos.head[0], z = (s.p[2] + s.tail[2]) / 2 - pos.head[2]; s.front = s.key === head && s.kind === "hair" && z > .5 * hypot(x, z) && z > 0; } s.cap = (s.root.front ? .28 : 1) * max(1, amount) / s.count; });
  const per = Math.round(M.sec / DT), laps = M.loop ? max(2, Math.ceil(2.5 / M.sec)) : 1, lead = M.loop ? 0 : 60, total = lead + per * laps, want = new Map();
  for (let i = 0; i < M.n; i++) want.set(lead + (laps - 1) * per + Math.round(i / M.n * per), i);
  for (let t = 0; t < total; t++) {
    const p = t < lead ? 0 : (t - lead) % per / per, K = bones(pos, M.f(p)), A = K.slice(), wind = WIND[motion] ?? 0;
    // 足が上がると、体は下がる（描く時に、いちばん低い所を地面に合わせるため）。その上下も、揺れに伝える
    const up = -min(...["leftFoot", "rightFoot"].map(f => apply(K[KEYS.indexOf(f)], pos[f])[1])) * .5;
    for (const s of J) {
      const P = A[s.parent], base = apply(P, s.p); if (s.len < 1e-4) { A.push(P); continue; }
      const own = dir(P, s.r), body = dir(K[s.key], s.r), hang = .35 * max(0, -s.r[1]);      // 親に従う・体に従う・垂れ下がる、を混ぜた「戻りたい向き」
      let g = s.droop ? unit([own[0] * .2, own[1] * .2 - 1, own[2] * .2]) : unit([0, 1, 2].map(k => own[k] * .5 + body[k] * .5 + s.r[k] * hang));
      const gust = wind * s.wind * (motion === "idle" ? sin(2 * PI * p) : 1 + .25 * sin(4 * PI * p)), wag = s.wag * sin(2 * PI * p);
      const goal = unit([g[0] + wag, g[1], g[2] - gust]), y = base[1] + up, tip = [base[0] + goal[0] * s.len, y + goal[1] * s.len, base[2] + goal[2] * s.len];
      if (!s.x) s.x = tip.slice();
      for (let k = 0; k < 3; k++) { s.v[k] += (s.w * s.w * (tip[k] - s.x[k]) - 2 * s.z * s.w * s.v[k]) * DT; s.x[k] += s.v[k] * DT; }
      let d = unit([s.x[0] - base[0], s.x[1] - y, s.x[2] - base[2]]);
      if (s.droop) {
        const lag = [0, 1, 2].map(k => s.x[k] - tip[k]), far = hypot(...lag) / s.len; if (far > .6) for (let k = 0; k < 3; k++) s.x[k] = tip[k] + lag[k] * .6 / far; d = unit([s.x[0] - base[0], s.x[1] - y, s.x[2] - base[2]]);      // 速い動きで、跳ね上がりすぎない
        if (floor) { const q = p * M.n, i = Math.floor(q), a = floor[i % M.n], b = floor[M.loop ? (i + 1) % M.n : min(i + 1, M.n - 1)], low = (a + (b - a) * (q - i) + s.len * .5 - base[1]) / s.len; if (d[1] < low) { const y1 = min(low, .95), h = hypot(d[0], d[2]) > .05 ? [d[0], d[2]] : hypot(own[0], own[2]) > .05 ? [own[0], own[2]] : [s.p[0] < 0 ? -1 : 1, 0], w = Math.sqrt(1 - y1 * y1) / hypot(...h); d = [h[0] * w, y1, h[1] * w]; } }
        const a = acos(max(-1, min(1, dot(own, d)))); if (a > 1.3) d = toward(own, d, 1.3);
        A.push(mul(about(base, turn(own, d)), P)); const e = unit([s.x[0] - base[0], s.x[1] - y, s.x[2] - base[2]]), out = dot(s.v, e); s.x = [base[0] + e[0] * s.len, y + e[1] * s.len, base[2] + e[2] * s.len]; for (let k = 0; k < 3; k++) s.v[k] -= out * e[k]; continue;
      }
      // 体の内側へは、あまり入らせない
      const c = apply(K[s.key], pos[KEYS[s.key]]), rx = base[0] + own[0] * s.len - c[0], rz = base[2] + own[2] * s.len - c[2], rl = hypot(rx, rz);
      if (rl > 1e-5) { const q = ((d[0] - own[0]) * rx + (d[2] - own[2]) * rz) / rl; if (q < 0) d = unit([d[0] - .75 * q * rx / rl, d[1], d[2] - .75 * q * rz / rl]); }
      d = unit([0, 1, 2].map(k => own[k] + (d[k] - own[k]) * amount));
      const a = acos(max(-1, min(1, dot(own, d)))); if (a > s.cap) d = unit([0, 1, 2].map(k => own[k] + (d[k] - own[k]) * s.cap / a));
      A.push(mul(about(base, turn(own, d)), P));
      // 棒の長さは変わらない
      const e = unit([s.x[0] - base[0], s.x[1] - y, s.x[2] - base[2]]); s.x = [base[0] + e[0] * s.len, y + e[1] * s.len, base[2] + e[2] * s.len];
      const out = dot(s.v, e) ; for (let k = 0; k < 3; k++) s.v[k] -= out * e[k];
    }
    if (want.has(t)) frames[want.get(t)] = A;
  }
  return frames;
}
