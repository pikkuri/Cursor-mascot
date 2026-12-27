// ダンス専用データだけで、キャラを踊らせて描く（ページに載せる部品）。VRM は読まない
import { bones, MOTIONS } from "./lib/pose.js";
import { sway, rigid } from "./lib/sway.js";
import { KEYS } from "./lib/keys.js";
import { apply } from "./lib/mat.js";
import { bake } from "./lib/vox.js";
import { colour, pile, through, edge } from "./lib/view.js";
import { motionOf } from "./lib/motion.js";
const TILT = .6, HAIR = 8, LOOSE = 16;
// coarse：2 にすると、半分の細かさで速く描く（見本用）
export async function open(blob, coarse = 1) {
  const u = new Uint8Array(await new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()), l = new DataView(u.buffer).getUint32(0, true), K = JSON.parse(new TextDecoder().decode(u.subarray(4, 4 + l))), { n, step, lo } = K; let at = 4 + l; const next = () => u.subarray(at, at += n);
  const X = new Float32Array(n * 3), N = new Float32Array(n * 3), W = new Float32Array(n * 4), B = new Uint8Array(n * 4);
  for (let k = 0; k < 3; k++) { const a = next(), b = next(); let p = 0; for (let i = 0; i < n; i++) { p = p + a[i] + b[i] * 256 & 65535; X[i * 3 + k] = p * step + lo[k]; } }
  for (let k = 0; k < 3; k++) { const a = next(); for (let i = 0; i < n; i++) N[i * 3 + k] = (a[i] - 128) / 15; }
  const cl = next(), fl = next(), on = next(), cnt = next(); for (let j = 0; j < 4; j++) { const a = next(); for (let i = 0; i < n; i++) B[i * 4 + j] = a[i]; } for (let i = 0; i < n; i++) W[i * 4] = 1; for (let j = 1; j < 4; j++) { const a = next(); for (let i = 0; i < n; i++) { W[i * 4 + j] = a[i] / 63; W[i * 4] -= a[i] / 63; } }
  K.vox *= coarse; K.tall /= coarse; const P = { C: Float32Array.from(K.pal, v => v / 255), nb: K.nb, nc: K.nc, hold: Uint8Array.from(K.hold) }, c = { K, P, X, N, W, B, cl, fl, on, cnt };
  c.sets = K.looks.map((_, q) => pick(c, i => on[i] >> q & 1, false));
  if (K.see) { const wide = 40 * K.vox / coarse, pad = 16 * K.vox / coarse, a = K.eye[0].map((x, k) => x - (k === 1 ? pad : wide)), b = K.eye[1].map((x, k) => x + (k === 2 ? pad : wide)); c.eyes = K.looks.map((_, q) => pick(c, i => on[i] >> q & 1 && !(fl[i] & (HAIR | 32)) && [0, 1, 2].every(k => X[i * 3 + k] > a[k] && X[i * 3 + k] < b[k]), true)); }
  return c;
}
// 使う点を選び出す。eye：髪に隠れて色を外された肌を、元へ戻す
function pick(c, use, eye) {
  let n = 0; for (let i = 0; i < c.K.n; i++) if (use(i)) n++; const id = new Uint32Array(n), S = { n, id, feat: new Uint8Array(n), mute: new Uint8Array(n), wt: new Float32Array(n), cnt: new Uint8Array(n) }, cl = new Uint8Array(n); let j = 0;
  for (let i = 0; i < c.K.n; i++) if (use(i)) { const f = c.fl[i]; id[j] = i; cl[j] = c.cl[i]; S.feat[j] = f >> 1 & 1; S.mute[j] = f & 1; S.cnt[j] = c.cnt[i]; S.wt[j] = c.cnt[i] * (f & 4 ? .04 : 1); if (eye && !S.feat[j]) { S.mute[j] = 0; S.wt[j] = c.cnt[i]; } j++; }
  return { S, P: { ...c.P, cl, ...eye ? { grain: 4 } : {} } };
}
// 点と、布を厚くする向きを、骨で動かす
function move(c, { S }, mats, floor) {
  const { X, N, W, B, fl } = c, M = Float64Array.from(mats.flat()), Q = new Float32Array(S.n * 3), I = new Float32Array(S.n * 2); let low = Infinity;
  for (let j = 0; j < S.n; j++) {
    const i = S.id[j], x = X[i * 3], y = X[i * 3 + 1], z = X[i * 3 + 2], u = N[i * 3], v = N[i * 3 + 1], w = N[i * 3 + 2]; let a = 0, b = 0, d = 0, p = 0, q = 0, r = 0;
    for (let k = 0; k < 4; k++) { const s = W[i * 4 + k]; if (!s) continue; const o = B[i * 4 + k] * 16; a += s * (M[o] * x + M[o + 4] * y + M[o + 8] * z + M[o + 12]); b += s * (M[o + 1] * x + M[o + 5] * y + M[o + 9] * z + M[o + 13]); d += s * (M[o + 2] * x + M[o + 6] * y + M[o + 10] * z + M[o + 14]); if (!S.mute[j]) { p += s * (M[o] * u + M[o + 4] * v + M[o + 8] * w); q += s * (M[o + 1] * u + M[o + 5] * v + M[o + 9] * w); r += s * (M[o + 2] * u + M[o + 6] * v + M[o + 10] * w); } }
    Q[j * 3] = a; Q[j * 3 + 1] = b; Q[j * 3 + 2] = d; if (!(fl[i] & LOOSE) && b < low) low = b; const h = Math.hypot(p, r); if (h > .15 * Math.hypot(h, q) && h > 0) { I[j * 2] = p / h; I[j * 2 + 1] = r / h; }
  }
  if (floor) for (let j = 0; j < S.n; j++) if (fl[S.id[j]] & LOOSE && Q[j * 3 + 1] < low) Q[j * 3 + 1] = low; return { Q, I, low };
}
export function dance(c, D, swing) {
  const { K } = c; MOTIONS.dance = motionOf(D, swing, K.head); const M = MOTIONS.dance; let floor = null;
  if (K.springs.some(s => s.droop)) floor = Array.from({ length: M.n }, (_, i) => move(c, c.sets[0], rigid(K.springs, bones(K.pos, M.f(i / M.n))), false).low);
  c.mats = sway(K.springs, K.pos, "dance", K.amount, floor); return M;
}
const mk = (w, h) => { const cv = new OffscreenCanvas(w, h); return [cv, cv.getContext("2d", { willReadFrequently: true })]; };
export function vox(c, i, look = "") {
  const { K } = c, q = Math.max(0, K.looks.indexOf(look)), { vox } = K, set = c.sets[q], { S, P } = set, { Q, I } = move(c, set, c.mats[i], K.floor); let lo = Infinity, hi = 0, reach = 0;
  for (let j = 0; j < S.n; j++) { const y = Q[j * 3 + 1]; if (y < lo) lo = y; if (y > hi) hi = y; reach = Math.max(reach, Math.abs(Q[j * 3]), Math.abs(Q[j * 3 + 2])); }
  const G = Math.min(700, 2 * Math.ceil(reach / vox) + 10), H = Math.min(560, Math.ceil((hi - lo) / vox) + 3), f = { G, H, lo, vox: bake(Q, I, S, P, vox, 1, G, lo, { x: 0, y: 0, z: 0, W: G, D: G, H }, -1, false).vox }; if (!c.eyes) return { f };
  const h = G / 2, e = c.eyes[q], E = move(c, e, c.mats[i], K.floor), a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (let j = 0; j < E.Q.length; j++) { a[j % 3] = Math.min(a[j % 3], E.Q[j]); b[j % 3] = Math.max(b[j % 3], E.Q[j]); }
  const cut = (x, hi) => Math.max(0, Math.min(hi, Math.floor(x))), x = cut(a[0] / vox + h - 3, G), y = cut(a[2] / vox + h - 3, G), z = cut((a[1] - lo) / vox - 3, H), box = { x, y, z, W: cut(b[0] / vox + h + 4, G) - x, D: cut(b[2] / vox + h + 4, G) - y, H: cut((b[1] - lo) / vox + 4, H) - z }, B = c.mats[i][KEYS.indexOf("head")], o = apply(B, [0, 0, 0]);
  return { f, E: { hair: hairs(c, S, Q, G, H, lo), eyes: { "": { box, vox: bake(E.Q, E.I, e.S, e.P, vox, 1, G, lo, { ...box, open: () => true }, -1, false).vox } }, dir: apply(B, [0, 0, 1]).map((v, k) => v - o[k]), k: K.see, nb: K.nb, tall: K.tall } };
}
function hairs(c, S, Q, G, H, lo) {
  const n = new Int32Array(G * G * H), out = new Uint8Array(n.length), v = c.K.vox; for (let j = 0; j < S.n; j++) { const x = Math.floor(Q[j * 3] / v + G / 2), y = Math.floor(Q[j * 3 + 2] / v + G / 2), z = Math.floor((Q[j * 3 + 1] - lo) / v) + 1; if (x >= 0 && y >= 0 && x < G && y < G && z >= 0 && z < H) n[(z * G + y) * G + x] += c.fl[S.id[j]] & HAIR ? S.cnt[j] : -S.cnt[j]; }
  let e = []; for (let i = 0; i < n.length; i++) if (n[i]) { e.push(i); if (n[i] > 0) out[i] = 1; }
  for (let r = 0; r < 2; r++) { const next = []; for (const i of e) for (const d of [1, -1, G, -G, G * G, -G * G]) { const q = i + d; if (q >= 0 && q < n.length && !n[q]) { n[q] = out[i] ? 1 : -1; out[q] = out[i]; next.push(q); } } e = next; } return out;
}
// 1 コマ。返す ox, oy は、足もとの軸からのずれ
export function draw(c, i, look = "") {
  const { f, E } = vox(c, i, look), k = colour(f, c.P.C), [cv, o] = mk(k.W, k.Y); o.putImageData(new ImageData(k.data, k.W, k.Y), 0, 0); const L = { cv, G: k.G, H: k.H, cols: k.cols }, R = L.G * .5 * Math.SQRT2, W = Math.ceil(R) * 2 + 4, H = Math.ceil(L.H + R * TILT * 2) + 6, X = W / 2, Y = Math.ceil(L.H + R * TILT) + 3, [a, ac] = mk(W, H), [, bc] = mk(W, H);
  pile(ac, L, X, Y, 0, TILT); const im = ac.getImageData(0, 0, W, H), q = im.data; for (let i = 3; i < q.length; i += 4) q[i] = q[i] >= 128 ? 255 : 0; if (E) through(q, W, H, X, Y, f, E, c.P.C, 0, TILT); ac.putImageData(im, 0, 0); edge(bc, a, W, H); bc.globalCompositeOperation = "source-over"; bc.drawImage(a, 0, 0);
  const p = bc.getImageData(0, 0, W, H).data; let x0 = W, y0 = H, x1 = -1, y1 = -1; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (p[(y * W + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) throw new Error("絵が空になりました"); return { ox: x0 - X, oy: y0 - Y, im: bc.getImageData(x0, y0, x1 - x0 + 1, y1 - y0 + 1) };
}
