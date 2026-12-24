// noel.js 时间线 —— 整段动画是主时钟 T 的纯函数（秒），
// 因此“跳过/重播”只需改写 T，所有阶段自然落到正确状态。

import { personal, wrapBlessing } from "./personal.js";

export const PHASE = {
  idle:    { start: 0,    end: 2.4 },   // 礼物盒发光浮现
  open:    { start: 2.4,  end: 3.7 },   // gift.open() 开盖闪光
  spiral:  { start: 3.7,  end: 9.7 },   // light.spiral() 光之螺旋（6s，从容盘旋上升）
  scatter: { start: 9.7,  end: 11.1 },  // light.scatter() 星尘爆散
  gather:  { start: 11.1, end: 12.7 },  // dust.gather() 聚拢成云
  form:    { start: 12.7, end: 15.9 },  // tree.formFrom(dust) 成树
  ribbon:  { start: 15.9, end: 18.5 },  // dust.trace(ribbon) 丝带
  heart:   { start: 18.5, end: 19.7 },  // tree.tip = heart(dust) 爱心
};

export const SHOW_END = 19.7;   // 镜头编排结束（之后进入终章：下雪 + 祝福）
export const UNLOCK_AT = 21.7;  // 解锁轨道相机，交给观众
export const REPLAY_AT = 32.0;  // “重播”按钮出现

// —— 右侧祝福文字 ——
export const T_MERRY = 20.3;        // Merry Christmas 逐字母显现
export const MERRY_STEP = 0.055;
export const T_TO = 21.8;           // TO:亲爱的你
export const BLESSING_START = 22.8; // 祝福语逐行打字
export const BLESSING_CPS = 8.5;    // 每秒字数
export const BLESSING_GAP = 0.5;    // 行间隔
export const BLESSING_LINES = personal.m ? wrapBlessing(personal.m) : [
  "圣诞快乐！",
  "但愿这个冬天，爱与好运同在，",
  "在无法预料的未来里，",
  "我们平安就好。",
  "祝眉目舒展，顺问冬安。",
];
export const BLESSING_STARTS = (() => {
  let t = BLESSING_START;
  return BLESSING_LINES.map(src => { const st = t; t += src.length / BLESSING_CPS + BLESSING_GAP; return st; });
})();
// 署名行（—— 来自 ××）在祝福全部写完后出现
export const T_FROM = BLESSING_STARTS[BLESSING_STARTS.length - 1]
  + BLESSING_LINES[BLESSING_LINES.length - 1].length / BLESSING_CPS + 0.6;

// —— 左侧 noel.js 代码（与场景阶段同步逐行敲出）——
export const CODE_LINES = [
  { no: 1,  t: 0.4,   cps: 13, src: "// Christmas Eve" },
  { no: 2,  t: 1.15,  cps: 15, src: "const tree = new Pine();" },
  { no: 3,  t: 2.0,   cps: 0,  src: "" },
  { no: 4,  t: 2.55,  cps: 15, src: "const light = gift.open();" },
  { no: 5,  t: 3.9,   cps: 15, src: "await light.spiral();" },
  { no: 6,  t: 9.8,   cps: 15, src: "const dust = light.scatter();" },
  { no: 7,  t: 11.3,  cps: 15, src: "await dust.gather();" },
  { no: 8,  t: 12.5,  cps: 0,  src: "" },
  { no: 9,  t: 12.8,  cps: 15, src: "tree.formFrom(dust);" },
  { no: 10, t: 15.7,  cps: 0,  src: "" },
  { no: 11, t: 16.05, cps: 15, src: "await dust.trace(ribbon);" },
  { no: 12, t: 18.65, cps: 15, src: "tree.tip = heart(dust);" },
  { no: 13, t: 19.9,  cps: 13, src: personal.to ? `greet("Merry Christmas, ${personal.to}");` : 'write("Merry Christmas");' },
];
