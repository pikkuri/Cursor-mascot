// 自動で作った物（dance/kit/make_lib.py）。直接は直さない
// 体の区分に使う骨。指・髪・服などの骨は、いちばん近い祖先の区分に入れる
export const KEYS = ["hips", "spine", "chest", "upperChest", "neck", "head",
  ...["left", "right"].flatMap(s => ["Shoulder", "UpperArm", "LowerArm", "Hand", "UpperLeg", "LowerLeg", "Foot"].map(k => s + k))];
