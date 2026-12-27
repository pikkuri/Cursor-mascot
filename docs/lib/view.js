// 自動で作った物（dance/kit/make_lib.py）。直接は直さない
export function colour({ G, D = G, H, vox }, pal) {
  const cols = Math.ceil(Math.sqrt(H)), W = G * cols, Y = D * Math.ceil(H / cols), d = new Uint8ClampedArray(W * Y * 4), px = Array.from({ length: pal.length / 3 }, (_, i) => [0, 1, 2].map(k => Math.round(Math.min(1, pal[i * 3 + k]) * 255)));
  const full = (x, y, z) => z < H && vox[(z * D + y) * G + x] !== 255; let top = 0;
  for (let z = 0; z < H; z++) for (let y = 0; y < D; y++) for (let x = 0; x < G; x++) {
    const k = vox[(z * D + y) * G + x]; if (k === 255) continue; top = z;
    const s = full(x, y, z + 1) ? .95 : 1, o = ((Math.floor(z / cols) * D + y) * W + (z % cols) * G + x) * 4;      // 上に何か乗っているマスは、少し暗く
    d[o] = px[k][0] * s; d[o + 1] = px[k][1] * s; d[o + 2] = px[k][2] * s; d[o + 3] = 255;
  }
  return { data: d, W, Y, G, D, H: top + 1, cols };
}
export function pile(o, { cv, G, H, cols }, X, Y, yaw, tilt) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw); o.imageSmoothingEnabled = false;
  for (let z = 0; z < H; z++) { o.setTransform(cs, sn * tilt, -sn, cs * tilt, X, Y - z); o.drawImage(cv, z % cols * G, Math.floor(z / cols) * G, G, G, -G / 2, -G / 2, G, G); }
  o.setTransform(1, 0, 0, 1, 0, 0);
}
const FAR = .08;      // 身長（ドット数）に対する割合
export function through(px, w, h, X, Y, f, E, pal, yaw, tilt, look = "") {
  const cs = Math.cos(yaw), sn = Math.sin(yaw), { G, vox } = f, { box: b, vox: ev } = E.eyes[look], { hair, dir, k, nb } = E, far = FAR * (E.tall || 300), len = Math.hypot(1, tilt);
  if ((sn * dir[0] + cs * dir[2]) / len + dir[1] * tilt / len < .2) return px;      // 顔が向こうを向いている
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const x of [b.x, b.x + b.W]) for (const y of [b.y, b.y + b.D]) for (const z of [b.z, b.z + b.H]) { const u = X + cs * (x - G / 2) - sn * (y - G / 2), v = Y - z + (sn * (x - G / 2) + cs * (y - G / 2)) * tilt; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
  for (let v = Math.max(0, Math.floor(y0)); v < Math.min(h, y1); v++) for (let u = Math.max(0, Math.floor(x0)); u < Math.min(w, x1); u++) {
    const o = (v * w + u) * 4; if (px[o + 3] < 128) continue; const dx = u + .5 - X; let front = -1, eye = -1, top = 0, deep = 0;
    for (let z = vox.length / G / G - 1; z >= b.z && (front < 0 || eye < 0); z--) {
      const dy = (v + .5 - Y + z) / tilt, x = Math.floor(cs * dx + sn * dy + G / 2), y = Math.floor(cs * dy - sn * dx + G / 2); if (x < 0 || y < 0 || x >= G || y >= G) continue;
      if (front < 0) { const c = (z * G + y) * G + x; if (vox[c] !== 255) { if (!hair[c]) break; front = c; top = z; } }
      const q = x - b.x, r = y - b.y, s = z - b.z; if (q >= 0 && r >= 0 && q < b.W && r < b.D && s < b.H) { const e = ev[(s * b.D + r) * b.W + q]; if (e !== 255) { eye = e; deep = z; } }
    }
    if (front >= 0 && eye >= nb && top - deep <= far) for (let j = 0; j < 3; j++) px[o + j] = Math.round(px[o + j] * (1 - k) + Math.min(1, pal[eye * 3 + j]) * 255 * k);
  }
  return px;
}
export const INK = "#1c1a24";
export function edge(s, src, w, h) { s.globalCompositeOperation = "source-over"; for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) s.drawImage(src, x, y); s.globalCompositeOperation = "source-in"; s.fillStyle = INK; s.fillRect(0, 0, w, h); }
