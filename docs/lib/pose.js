// 自動で作った物（dance/kit/make_lib.py）。直接は直さない
// 動きの式（character-making/tools/vrm_pose.py から移した物）と、骨ごとの変形の組み立て。正面は +z、キャラの左は +x。
import { I4, mul, about, chain, Rx, Ry, Rz } from "./mat.js";
import { KEYS } from "./keys.js";
const G = 1.5, TAU = Math.PI * 2, { sin, cos, max, min } = Math;      // G：振り幅。粗いドットでは 1.5 倍が読みやすい
// armDown 以下は、カーソルマスコット（cursor-mascot）のために足した物（2026年12月26日）。初めの値なら、ゲームの動きは前と同じ
// armDown：下ろした腕の角度（水平から）。head：首の [左右, うなずき（+ で下）, かしげ]。body：体ごと [前後（+ で前）, 左右]。side：胴の左右の傾き。bend：腕を上げた時（dir）の肘の曲げ（+ で上へ）
const BASE = { thigh: [0, 0], knee: [0, 0], arm: [0, 0], elbow: [0, 0], twist: 0, lean: 0, wind: 0, dir: [null, null], drop: [0, 0], armDown: 1.1, head: [0, 0, 0], body: [0, 0], side: 0, bend: [0, 0] };
export const MOTIONS = {};
export const REST = BASE;

const PARENT = { spine: ["hips"], chest: ["spine"], upperChest: ["chest", "spine"], neck: ["upperChest", "chest", "spine"], head: ["neck", "upperChest", "chest", "spine"] };
for (const s of ["left", "right"]) Object.assign(PARENT, { [s + "Shoulder"]: ["upperChest", "chest", "spine"], [s + "UpperArm"]: [s + "Shoulder", "upperChest", "chest", "spine"], [s + "LowerArm"]: [s + "UpperArm"], [s + "Hand"]: [s + "LowerArm"], [s + "UpperLeg"]: ["hips"], [s + "LowerLeg"]: [s + "UpperLeg"], [s + "Foot"]: [s + "LowerLeg"] });

const axis = (v, a) => { const [x, y, z] = v, c = cos(a), s = sin(a), t = 1 - c; return [c + x * x * t, y * x * t + z * s, z * x * t - y * s, 0, x * y * t - z * s, c + y * y * t, z * y * t + x * s, 0, x * z * t + y * s, y * z * t - x * s, c + z * z * t, 0, 0, 0, 0, 1]; };
// 骨の位置 pos（SD にした後）と姿勢 → 区分ごとの行列（KEYS の並び）
export function bones(pos, pose) {
  const q = { ...BASE, ...pose }, Q = {};
  const sr = pos.rightUpperArm[0] > 0 ? 1 : -1, wind = sr * q.wind;
  Q.hips = Ry(-.4 * q.twist); Q.spine = mul(Ry(1.4 * q.twist + wind), Rx(q.lean)); Q.head = mul(Rx(-q.lean), Ry(-.6 * q.twist - .7 * wind));
  if (q.body[0] || q.body[1]) Q.hips = mul(Q.hips, mul(Rx(q.body[0]), Rz(q.body[1])));
  if (q.side) Q.spine = mul(Q.spine, Rz(q.side));
  if (q.head[0] || q.head[1] || q.head[2]) Q.head = mul(Q.head, mul(Ry(q.head[0]), mul(Rx(q.head[1]), Rz(q.head[2]))));      // 体が前に傾いても、頭は起こす（SD は頭が大きく、傾くと顔が見えない）
  ["left", "right"].forEach((s, i) => {
    Q[s + "UpperLeg"] = Rx(-q.thigh[i]); Q[s + "LowerLeg"] = Rx(q.knee[i]);
    const U = pos[s + "UpperArm"], L = pos[s + "LowerArm"], sx = U[0] > 0 ? 1 : -1, slope = Math.atan2(U[1] - L[1], Math.abs(L[0] - U[0]));      // slope：休めの姿勢で、もう下がっている角度（A ポーズのモデル）
    if (q.dir[i] !== null) { Q[s + "UpperArm"] = chain(Ry(-sx * q.dir[i]), Rz(-sx * (q.drop[i] - slope))); if (q.bend[i]) Q[s + "LowerArm"] = Rz(sx * q.bend[i]); return; }      // 肘を上へ曲げる（関節のまわりで回すのは、下の get がする）
    const a = -sx * (q.armDown - slope); Q[s + "UpperArm"] = mul(Rx(-q.arm[i]), Rz(a));
    Q[s + "LowerArm"] = axis([cos(-a), sin(-a), 0], -q.elbow[i]);      // 腕を下ろした後の、左右の軸まわりに曲げる
  });
  if (q.raw) Object.assign(Q, q.raw(pos, Q));      // 動画から取った動きなど、骨の向きを直に渡す時だけ使う（骨の名前 → 親から見た回転の行列。Q はふだんの姿勢）
  const A = {}, get = k => A[k] ||= (P => { const M = Q[k] ? about(pos[k], Q[k]) : I4(); return P ? mul(get(P), M) : M; })((PARENT[k] || []).find(n => pos[n]));
  return KEYS.map(k => pos[k] ? get(k) : I4());
}
