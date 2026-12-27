// ダンス教室の画面。動画を落とす → 使う所を決める → 動きを読み取る → 見本 → 選んだ子に覚えさせる → ダンスパックを保存。全部、このページの中だけで動く
import { ready, read } from "./read.js";
import { zip } from "./pack.js";
const $ = id => document.getElementById(id), st = { url: null, D: null, busy: false, crew: [], stop: false, chars: [], from: 0 }, PART = 40, FPS = 20, SCREENS = ["drop", "range", "busy", "ready", "done"];
const note = (t, bad) => { $("note").hidden = !t; $("note").textContent = t || ""; $("note").className = bad ? "bad" : ""; if (t) $("note").scrollIntoView({ block: "nearest" }); };
const show = k => { for (const id of SCREENS) $(id).hidden = id !== k; for (const v of document.querySelectorAll("video")) if (v.closest("section").hidden) v.pause(); };
const mins = s => s < 90 ? `約 ${Math.max(1, Math.round(s / 10)) * 10} 秒` : `約 ${Math.round(s / 60)} 分`, halt = () => { if (st.stop) throw new Error("やめました"); };
const cores = navigator.hardwareConcurrency || 4, CREW = cores >= 8 && (navigator.deviceMemory || 8) >= 8 ? 4 : 2;      // 描く係は、1 つで約 300 MB 使う

const kits = new Map(), kit = async key => { if (!kits.has(key)) { const r = await fetch(`kits/${key}.kit`); if (!r.ok) throw new Error("キャラクターのデータを読み込めませんでした。インターネットの接続を確かめて、もう一度試してください。"); kits.set(key, await r.blob()); } return kits.get(key); };
function hire() {
  const w = new Worker(new URL("worker.js", import.meta.url), { type: "module" }); let job = null; const fail = t => { const j = job; job = null; j?.[1](new Error(t)); };
  w.onmessage = ({ data }) => { const j = job; job = null; data.ok ? j?.[0](data) : j?.[1](new Error(data.text)); }; w.onerror = e => { e.preventDefault?.(); fail("描く係が止まりました。メモリが足りない時に起きます。ほかのタブやアプリを閉じて、もう一度試してください。"); };
  return { ask: (what, more) => new Promise((ok, no) => { job = [ok, no]; w.postMessage({ ...more, do: what }); }), end() { w.terminate(); fail("やめました"); } };
}
const dismiss = () => { for (const w of st.crew) w.end(); st.crew = []; };
// 1 体ぶんの全部のコマを描く。each(コマ) は、描けた順に呼ばれる
async function draw(key, { swing, look, coarse = 1, skip = 1 }, each) {
  dismiss(); const D = st.D, file = await (await kit(key)).arrayBuffer(); halt(); let next = 0; const n = D.J.length; st.crew = [...Array(CREW)].map(hire);
  try { await Promise.all(st.crew.map(async w => { await w.ask("load", { file, coarse }); await w.ask("dance", { D: { names: D.names, fps: D.fps, J: D.J }, swing, look }); while (next < n) { const i = next; next += skip; await each(await w.ask("frame", { i })); } })); } finally { dismiss(); } halt();
}

let t0 = 0; function busy(t, n) { $("busyT").textContent = t; $("busyN").textContent = n || ""; $("live").hidden = true; $("bar").value = 0; t0 = performance.now(); show("busy"); }
const tick = (k, text) => { $("bar").value = k; if (text !== undefined) $("busyN").textContent = text; };
// 続けて押せないようにして、失敗したら back の画面へ戻す
const run = (back, f) => async () => { if (st.busy) return; st.busy = true; st.stop = false; note(""); try { await f(); } catch (e) { console.error(e); dismiss(); show(back); note(e.message, e.message !== "やめました"); } finally { st.busy = false; } };

const take = f => run("drop", async () => {
  if (st.url) URL.revokeObjectURL(st.url); st.url = URL.createObjectURL(f); const v = $("video"); await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error("この動画は、ブラウザで開けません。mp4（H.264）か webm に変えてから試してください。")); v.src = st.url; }); v.onloadeddata = v.onerror = null;
  if (!v.videoWidth || !isFinite(v.duration) || v.duration < 1) throw new Error("この動画は使えません。1 秒以上の動画を選んでください。"); $("same").src = st.url; $("from").value = 0; $("from").max = Math.max(0, v.duration - 1).toFixed(1); $("long").value = Math.min(10, Math.max(1, Math.floor(v.duration * 2) / 2)); show("range");
})();
const learn = run("range", async () => {
  const all = $("video").duration, start = Math.max(0, +$("from").value || 0), length = Math.min(30, +$("long").value, all - start); if (!(length >= 1)) throw new Error("始まりか長さを、直してください。動画の中に、1 秒以上残るようにします。"); st.from = start; busy("動きを読み取っています", "読み取る部品を用意しています");
  await ready().catch(e => { console.error(e); throw new Error("動きを読み取る部品を用意できませんでした。ページを読み込み直して、もう一度試してください。"); }); halt();
  const v = document.createElement("video"); v.muted = true; v.preload = "auto"; await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error("動画を読めませんでした。")); v.src = st.url; }); v.onloadeddata = null;
  st.D = await read(v, start, length, FPS, k => { halt(); tick(k, "動画の中の人を見ています"); }); v.removeAttribute("src"); v.load(); await sample();
});
let play = null;
async function sample() {
  const key = picked()[0] || st.chars[0].key, ch = st.chars.find(c => c.key === key), shots = []; busy("見本を描いています", ch.name); let k = 0; const n = st.D.J.length;
  await draw(key, { swing: +$("swing").value, look: $("look").value, coarse: 2, skip: 2 }, f => { shots[f.i >> 1] = f; tick(++k * 2 / n); });
  const l = Math.min(...shots.map(s => s.ox)), t = Math.min(...shots.map(s => s.oy)), r = Math.max(...shots.map(s => s.ox + s.im.width)), b = Math.max(...shots.map(s => s.oy + s.im.height)), half = Math.max(-l, r) + 4, cv = $("try"); cv.width = half * 2; cv.height = b - t + 8;
  const o = cv.getContext("2d"), v = $("same"), sec = n / FPS; if (play) cancelAnimationFrame(play); let last = -1; v.pause(); v.currentTime = st.from; v.onseeked = () => { if (!$("ready").hidden) v.play().catch(() => 0); };
  // キャラは、いつも動画の時刻に合わせる。終わりまで来たら、動画を始めへ戻す
  const step = () => { const s = v.currentTime - st.from, i = Math.max(0, Math.min(shots.length - 1, Math.floor(s * FPS / 2))); if (!v.seeking && (s >= sec || v.ended)) v.currentTime = st.from; if (i !== last && !v.seeking) { last = i; const f = shots[i]; o.clearRect(0, 0, cv.width, cv.height); o.putImageData(f.im, half + f.ox, f.oy - t + 4); } play = $("ready").hidden ? null : requestAnimationFrame(step); };
  $("warn").textContent = (st.D.warn || []).join(" "); show("ready"); cost(); step();
}
const picked = () => [...document.querySelectorAll("#who input:checked")].map(i => i.value);
const cost = () => { const k = picked().length, n = st.D?.J.length || 0; $("save").disabled = !k; $("cost").textContent = k ? `${k} 体に覚えさせます。全部で ${mins(k * (5 + n * (st.pace || 1.6 / CREW)))}ほどかかります（パソコンによって変わります）。` : "覚える子を、1 体以上選んでください。"; };

// 選んだ子に覚えさせる。1 体ずつ、いつもの細かさで描き、絵の帯にして、パックに入れる
const save = run("ready", async () => {
  const name = $("name").value.trim(), keys = picked(); if (!name) throw new Error("ダンスの名前を入れてください。"); if (!keys.length) throw new Error("覚える子を、1 体以上選んでください。"); const D = st.D, n = D.J.length, swing = +$("swing").value, look = $("look").value, files = [["dance.json", JSON.stringify({ format: "cursor-mascot-dance", version: 1, id: "d" + Date.now(), name, swing, face: look, fps: FPS, n, chars: keys, names: D.names, J: D.J })]], cutNames = [];
  for (const [q, key] of keys.entries()) {
    const ch = st.chars.find(c => c.key === key), W = ch.cell.width, H = ch.cell.height, P = Math.ceil(n / PART), parts = [...Array(P)].map((_, p) => Math.min(PART, n - p * PART)), strips = [], left = parts.slice(), pngs = []; let k = 0, cut = 0, t1 = 0;
    busy(`${ch.name}が、練習しています${keys.length > 1 ? `（${q + 1} / ${keys.length} 体目）` : ""}`, "準備しています"); const live = $("live"), lo = live.getContext("2d"); live.width = W; live.height = H; live.hidden = false;
    await draw(key, { swing, look }, f => {
      const p = Math.floor(f.i / PART), x = ch.pivot.x + f.ox, y = ch.pivot.y + f.oy; if (!strips[p]) { const cv = new OffscreenCanvas(W * parts[p], H); strips[p] = [cv, cv.getContext("2d", { willReadFrequently: true })]; }
      if (x < 0 || y < 0 || x + f.im.width > W || y + f.im.height > H) cut++; const sx = Math.max(0, -x), sy = Math.max(0, -y); strips[p][1].putImageData(f.im, f.i % PART * W + x, y, sx, sy, Math.min(W - x, f.im.width) - sx, Math.min(H - y, f.im.height) - sy); lo.clearRect(0, 0, W, H); lo.putImageData(f.im, x, y);
      if (!k++) t1 = performance.now(); const s = (performance.now() - t1) / 1000; tick(k / n, k < 12 ? "残り時間を計っています" : `残り ${mins(s / k * (n - k))}`); if (k === n) st.pace = s / n;
      if (!--left[p]) { const cv = strips[p][0]; strips[p] = null; pngs[p] = cv.convertToBlob(); }
    });
    files.push([key + ".json", JSON.stringify({ parts, fps: FPS, cell: ch.cell, pivot: ch.pivot })]); for (const [p, b] of pngs.entries()) files.push([`${key}_${p}.png`, await b]); if (cut > n * .1) cutNames.push(ch.name);
  }
  if (st.pack) URL.revokeObjectURL(st.pack); const z = await zip(files); st.pack = URL.createObjectURL(z); st.size = z.size; $("get").href = st.pack; $("get").download = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_") + ".cmdance"; $("doneT").textContent = `「${name}」を、${keys.map(k => st.chars.find(c => c.key === k).name).join("、")}が覚えました`; show("done"); if (cutNames.length) note(`${cutNames.join("、")}は、手や髪の端が少し切れている所があります。`);
});

document.querySelector("#drop input").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) take(f); };
addEventListener("dragover", e => { e.preventDefault(); document.body.classList.add("over"); }); addEventListener("dragleave", e => { if (!e.relatedTarget) document.body.classList.remove("over"); }); addEventListener("drop", e => { e.preventDefault(); document.body.classList.remove("over"); const f = e.dataTransfer.files[0]; if (f) take(f); });
$("here").onclick = () => { $("from").value = $("video").currentTime.toFixed(1); }; $("check").onclick = () => { const v = $("video"), a = +$("from").value || 0, b = a + (+$("long").value || 1); v.currentTime = a; v.play(); v.ontimeupdate = () => { if (v.currentTime >= b) { v.pause(); v.ontimeupdate = null; } }; };
$("learn").onclick = learn; $("save").onclick = save; $("again").onclick = run("ready", sample); $("stop").onclick = () => { st.stop = true; dismiss(); }; for (const b of document.querySelectorAll(".back")) b.onclick = () => { if (!st.busy) { note(""); show("drop"); } };
addEventListener("beforeunload", e => { if (st.busy) e.preventDefault(); });
st.chars = await (await fetch("kits/list.json")).json();
$("who").append(...st.chars.map((c, i) => { const l = document.createElement("label"), n = document.createElement("input"), g = new Image(95, 95); n.type = "checkbox"; n.value = c.key; n.checked = !i; n.onchange = cost; g.src = `kits/${c.key}.png`; g.alt = ""; l.append(g, n, " " + c.name); return l; }));
globalThis.CLASS = { st, take, learn, save, sample };
