import { open, dance, draw } from "./kit.js";
let c = null, n = 1, sec = 1, face = ""; const DO = {
  async load({ file, coarse }) { c = await open(new Blob([file]), coarse); return {}; },
  dance({ D, swing, look }) { face = look || ""; ({ n, sec } = dance(c, D, swing)); return {}; },
  frame({ i }) { return { i, ...draw(c, i, face || (i / n * sec % 2.9 > 2.78 ? "blink" : "")) }; },
};
onmessage = async ({ data }) => { try { const r = await DO[data.do](data); postMessage({ ok: true, ...r }, r.im ? [r.im.data.buffer] : []); } catch (e) { postMessage({ ok: false, text: String(e?.stack || e) }); } };
