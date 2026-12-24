// 雪夜小镇 —— 5 栋粒子小屋 + 3 棵迷你松树 + S 形金光小路 + 炊烟。
// 几何生成移植自 webgl-christmas-tree（PolyForm Noncommercial 1.0.0）的「14. 圣诞小镇」
// 一节：小屋/松树/小路的布局、配色与粒子分布原样保留；差异处——
// ① 构建期随机换成固定种子（createRng(424)），粒子位置不随会话变化；
// ② 渲染接进本项目的 Three.js 管线：一组 THREE.Points + ShaderMaterial，
//    逐段点亮（上游的 ord 字段）与窗灯闪烁、炊烟上升都在 vertex shader 里由 uTime=T 解析求值；
// ③ 整组放大并退到树后远景（scale 3.6 · z=-15），出场包络为 form 尾 → ribbon 的淡入。

import * as THREE from "three";
import { createRng } from "./lib.js";

const PI2 = Math.PI * 2;

// 五栋小屋：左二右三、近小远大（布局与配色原样取自上游 TOWNS）
const TOWNS = [
  { x: -2.78, z: 0.92, w: 0.80, h: 0.52, rh: 0.44, rot: 0.16 },
  { x: -1.86, z: 1.44, w: 0.72, h: 0.46, rh: 0.40, rot: 0.05 },
  { x: 1.86, z: 1.44, w: 0.72, h: 0.46, rh: 0.40, rot: -0.06 },
  { x: 2.78, z: 0.92, w: 0.80, h: 0.52, rh: 0.44, rot: -0.16 },
  { x: 3.86, z: 0.16, w: 0.62, h: 0.42, rh: 0.36, rot: -0.30 },
];
const TOWN_PINES = [
  { x: -2.36, z: 1.30, s: 0.52 },
  { x: 2.36, z: 1.32, s: 0.55 },
  { x: 3.44, z: 0.62, s: 0.42 },
];

const C_ROOF = [0.88, 0.94, 1.00], C_ROOF2 = [0.60, 0.74, 1.00], C_WALL = [0.42, 0.54, 0.82],
  C_WALL2 = [0.32, 0.44, 0.74], C_WIN = [1.00, 0.84, 0.46], C_WIN2 = [1.00, 0.74, 0.34],
  C_DOOR = [1.00, 0.80, 0.44], C_LAMP = [1.00, 0.90, 0.58], C_PINE = [0.42, 0.72, 0.64],
  C_PATH = [1.00, 0.82, 0.46];

const VERT = /* glsl */ `
attribute float aSize;
attribute float aOrd;
attribute float aKind;
attribute float aHouse;
uniform float uTime;
uniform float uScale;
uniform float uReveal;
uniform float uBright;
uniform float uHit;
uniform float uHitTime;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec3 p = position;
  float alpha;
  if (aKind > 0.5) {
    // 炊烟：自烟囱口上升、随风摆、渐消散（周期循环，逐粒错相）
    float h = 1.7;
    float k = mod(uTime * 0.24 + aOrd * 9.7, h);
    p.y += k;
    p.x += sin(uTime * 0.5 + aOrd * 41.0) * 0.09 * k;
    alpha = (1.0 - k / h) * 0.42;
  } else {
    // 逐段点亮：aOrd 0→1 在 uReveal 包络内先后显现（屋顶→墙→窗→门→小路，与上游的 ord 同构）
    alpha = clamp((uReveal - aOrd * 0.55) / 0.45, 0.0, 1.0);
  }
  vAlpha = alpha;
  // 点中小屋：整栋亮灯眨眼（指数衰减 + 轻微闪烁），像有人应声把灯全打开
  float hitF = (abs(aHouse - uHit) < .5) ? exp(-max(uTime - uHitTime, 0.) * 1.2) * (.75 + .25 * sin(uTime * 12.)) : 0.;
  vColor *= 1. + hitF * 2.4;
  vAlpha = min(1.4, vAlpha * (1. + hitF));
  // 暖黄光的窗灯 / 门灯 / 小路按颜色挑出（用原始颜色判断），整体提亮并让暖光更亮进 bloom
  float warm = step(0.85, color.r) * step(color.b, 0.62);
  float tw = 0.78 + 0.22 * sin(uTime * (1.6 + fract(aOrd * 7.0) * 2.4) + aOrd * 97.0);
  vColor = color * uBright * mix(1.0, 1.5, warm) * mix(1.0, tw, warm);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = aSize * uScale * 1.4 / max(0.1, -mv.z);
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.15, d) * vAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor * a, a);
}
`;

export function createTown({ tier = 1, pixelRatio = 1, camera = null } = {}) {
  const rng = createRng(424);
  const gauss = () => rng.gauss();
  const RND = (a, b) => rng.range(a, b);
  const rnd = () => rng();
  let curHouse = 5;   // 归属：0–4 小屋 / 5 松树 / 6 小路 / 7 炊烟（点小屋亮灯用）

  const pos = [], col = [], size = [], ord = [], kind = [], house = [];
  function push(x, y, z, c, s, o, k = 0) {
    pos.push(x, y, z);
    col.push(c[0], c[1], c[2]);
    size.push(s);
    ord.push(Math.min(o, 0.99));
    kind.push(k);
    house.push(curHouse);
  }
  // 上游 townPush：高斯抖动 + 星屑散色；本项目把散色并入轻微亮度抖动，色相不变
  function townPush(wx, wy, wz, c, s, o, jit = 0.008, k = 0) {
    const f = 0.94 + rnd() * 0.12;
    push(wx + gauss() * jit, wy + gauss() * jit, wz + gauss() * jit,
      [c[0] * f, c[1] * f, c[2] * f], s, o, k);
  }
  function townLine(x0, y0, z0, x1, y1, z1, c, s, o, step, k = 0) {
    const L = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
    const n = Math.max(1, Math.round(L / (step || 0.045)));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      townPush(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t, c, s, o, 0.008, k);
    }
  }
  const TOWN_FLOOR = 0;

  const roofN = Math.round(170 * tier), wallN = Math.round(100 * tier);
  TOWNS.forEach((T, hi) => {
    curHouse = hi;
    const cr = Math.cos(T.rot), sr = Math.sin(T.rot);
    const W2 = T.w / 2, D2 = T.w * 0.42, h = T.h, rh = T.rh, ridgeY = h + rh;
    const P = (lx, ly, lz) => [T.x + lx * cr - lz * sr, TOWN_FLOOR + ly, T.z + lx * sr + lz * cr];
    const L = (lx0, ly0, lz0, lx1, ly1, lz1, c, size, ord, step) => {
      const a = P(lx0, ly0, lz0), b = P(lx1, ly1, lz1);
      townLine(a[0], a[1], a[2], b[0], b[1], b[2], c, size, ord, step);
    };
    const o0 = hi * 0.020;
    const S_RIDGE = [1.0, 0.97, 0.90], S_EAVE = [0.86, 0.93, 1.0];
    // ① 屋顶雪坡：粒子铺满前/后坡面（前坡密、后坡疏，越近屋脊越亮）
    for (let k = 0; k < roofN; k++) {
      const front = k % 5 < 3;
      const u = Math.pow(rnd(), 0.72);           // 0 屋脊 → 1 檐口
      const lx = RND(-W2 * 1.03, W2 * 1.03);
      const sz = front ? 1 : -1;
      const ly = ridgeY - u * rh + RND(0.006, 0.030);
      const lz = sz * u * D2 * 1.12;
      const c = front ? [0.94 - 0.22 * u, 0.96 - 0.14 * u, 1.0] : [0.60 - 0.06 * u, 0.73 - 0.05 * u, 0.98];
      const q = P(lx, ly, lz);
      townPush(q[0], q[1], q[2], c, RND(0.022, 0.032) * (1 - 0.12 * u), 0.05 + o0 + rnd() * 0.10, 0.010);
    }
    // 屋脊厚雪线（双排）+ 檐口厚雪线（双排）
    L(-W2 * 1.04, ridgeY + 0.012, 0.012, W2 * 1.04, ridgeY + 0.012, 0.012, S_RIDGE, 0.040, 0.02 + o0, 0.030);
    L(-W2 * 1.04, ridgeY + 0.006, -0.022, W2 * 1.04, ridgeY + 0.006, -0.022, S_RIDGE, 0.030, 0.03 + o0, 0.032);
    L(-W2 * 1.08, h + 0.018, D2 * 1.12 + 0.012, W2 * 1.08, h + 0.018, D2 * 1.12 + 0.012, S_EAVE, 0.042, 0.055 + o0, 0.030);
    L(-W2 * 1.06, h + 0.052, D2 * 1.02, W2 * 1.06, h + 0.052, D2 * 1.02, C_ROOF, 0.032, 0.065 + o0, 0.034);
    L(-W2 * 1.06, h, -D2 * 1.10, W2 * 1.06, h, -D2 * 1.10, C_ROOF2, 0.028, 0.07 + o0, 0.036);
    // ② 雪墙：前墙雪粒填充 + 侧墙/山尖填充 + 四角立柱 + 墙脚厚雪线
    const wOrd = 0.26 + o0;
    for (let k = 0; k < wallN; k++) {
      const lx = RND(-W2, W2), ly = RND(0.035, h * 0.96);
      const v = ly / h;
      const q = P(lx, ly, D2 + 0.004 + gauss() * 0.006);
      townPush(q[0], q[1], q[2], [0.34 + 0.10 * v, 0.46 + 0.10 * v, 0.76 + 0.08 * v], RND(0.014, 0.024), wOrd + 0.03 + rnd() * 0.08, 0.018);
    }
    for (const sx of [-1, 1]) {
      for (let k = 0; k < Math.round(20 * tier); k++) {
        const ly = RND(0.05, h * 0.95);
        const q = P(sx * (W2 + 0.004), ly, RND(-D2, D2));
        townPush(q[0], q[1], q[2], C_WALL2, 0.017, wOrd + 0.04 + rnd() * 0.07, 0.018);
      }
      for (let k = 0; k < 10; k++) {
        const v = rnd();
        const q = P(sx * (W2 + 0.004), h + v * rh * 0.92, RND(-1, 1) * (1 - v) * D2 * 0.9);
        townPush(q[0], q[1], q[2], C_WALL2, 0.016, wOrd + 0.05 + rnd() * 0.06, 0.016);
      }
      for (const sz of [-1, 1]) L(sx * W2, 0, sz * D2, sx * W2, h, sz * D2, S_EAVE, 0.030, wOrd, 0.036);
      L(sx * W2, 0.012, D2, sx * W2, 0.012, -D2, C_WALL, 0.022, wOrd + 0.02, 0.038);
    }
    L(-W2 * 1.02, 0.014, D2 + 0.01, W2 * 1.02, 0.014, D2 + 0.01, S_EAVE, 0.038, wOrd + 0.015, 0.030);
    L(-W2 * 1.02, 0.050, D2 + 0.004, W2 * 1.02, 0.050, D2 + 0.004, C_WALL, 0.024, wOrd + 0.03, 0.036);
    // ③ 暖黄窗灯：正立面两扇；偶数号加侧窗；屋顶加一扇阁楼小圆窗
    const winOrdBase = 0.56 + hi * 0.026;
    const drawWin = (W3, lxC, lyC, ww, wh, ord, col) => {
      const wx0 = lxC - ww / 2, wx1 = lxC + ww / 2, wy0 = lyC - wh / 2, wy1 = lyC + wh / 2;
      const S3 = (lx0, ly0, lx1, ly1, sz, o2) => {
        const a = W3(lx0, ly0), b = W3(lx1, ly1);
        townLine(a[0], a[1], a[2], b[0], b[1], b[2], col, sz, ord + o2, 0.026);
      };
      S3(wx0, wy0, wx1, wy0, 0.042, 0); S3(wx0, wy1, wx1, wy1, 0.042, 0);
      S3(wx0, wy0, wx0, wy1, 0.042, 0); S3(wx1, wy0, wx1, wy1, 0.042, 0);
      S3(lxC, wy0, lxC, wy1, 0.028, 0.02); S3(wx0, lyC, wx1, lyC, 0.028, 0.02);
      for (let k = 0; k < 20; k++) {
        const a = W3(RND(wx0 + 0.012, wx1 - 0.012), RND(wy0 + 0.012, wy1 - 0.012));
        townPush(a[0], a[1], a[2], k < 5 ? C_WIN2 : C_WIN, k < 5 ? 0.062 : 0.048, ord + 0.03 + rnd() * 0.04, 0.008);
      }
    };
    const FA = (lx, ly) => P(lx, ly, D2 + 0.014);
    drawWin(FA, -W2 * 0.55, h * 0.56, T.w * 0.21, h * 0.38, winOrdBase, C_WIN);
    drawWin(FA, W2 * 0.55, h * 0.56, T.w * 0.21, h * 0.38, winOrdBase + 0.10, C_WIN);
    if (hi % 2 === 0) {
      const SB = (lx, ly) => P(W2 + 0.014, ly, lx);
      drawWin(SB, 0.0, h * 0.56, D2 * 1.15, h * 0.34, winOrdBase + 0.17, C_WIN2);
    }
    {
      const ay = ridgeY - rh * 0.42, az = D2 * 1.12 * 0.58 + 0.014;
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * PI2;
        const q = P(Math.cos(a) * 0.058, ay + Math.sin(a) * 0.058 + 0.01, az);
        townPush(q[0], q[1], q[2], C_WIN, 0.038, winOrdBase + 0.21 + (k % 2) * 0.02, 0.004);
      }
      for (let k = 0; k < 4; k++) {
        const q = P(RND(-0.03, 0.03), ay + 0.01 + RND(-0.03, 0.03), az);
        townPush(q[0], q[1], q[2], C_WIN2, 0.056, winOrdBase + 0.23, 0.004);
      }
    }
    // ④ 暖光小门 + 门灯
    const dW = T.w * 0.17, dH = h * 0.52, zD = D2 + 0.014;
    const dm0 = P(-dW / 2, 0.02, zD), dm1 = P(dW / 2, 0.02, zD);
    const dm2 = P(dW / 2, dH, zD), dm3 = P(-dW / 2, dH, zD);
    townLine(dm0[0], dm0[1], dm0[2], dm1[0], dm1[1], dm1[2], C_DOOR, 0.026, wOrd + 0.04, 0.03);
    townLine(dm1[0], dm1[1], dm1[2], dm2[0], dm2[1], dm2[2], C_DOOR, 0.026, wOrd + 0.04, 0.03);
    townLine(dm2[0], dm2[1], dm2[2], dm3[0], dm3[1], dm3[2], C_DOOR, 0.026, wOrd + 0.04, 0.03);
    townLine(dm3[0], dm3[1], dm3[2], dm0[0], dm0[1], dm0[2], C_DOOR, 0.026, wOrd + 0.04, 0.03);
    for (let k = 0; k < 6; k++) {
      const q = P(RND(-dW * 0.32, dW * 0.32), RND(0.04, dH * 0.9), D2 + 0.012);
      townPush(q[0], q[1], q[2], C_WIN2, 0.036, wOrd + 0.05 + rnd() * 0.03, 0.006);
    }
    const lamp = P(0, dH + 0.085, D2 + 0.055);
    townPush(lamp[0], lamp[1], lamp[2], C_LAMP, 0.085, winOrdBase + 0.05, 0.004);
    townPush(lamp[0] - 0.045, lamp[1] + 0.035, lamp[2], C_LAMP, 0.050, winOrdBase + 0.05, 0.004);
    townPush(lamp[0] + 0.045, lamp[1] + 0.035, lamp[2], C_LAMP, 0.050, winOrdBase + 0.05, 0.004);
    // ⑤ 烟囱 + 炊烟（炊烟 aKind=1，在 shader 里循环上升）
    const cxL = W2 * 0.44, czL = -D2 * 0.28;
    const cY0 = ridgeY - rh * (Math.abs(czL) / (D2 * 1.12));
    const cTop = ridgeY + 0.20;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const a = P(cxL + sx * 0.052, cY0, czL + sz * 0.048);
      const b = P(cxL + sx * 0.052, cTop, czL + sz * 0.048);
      townLine(a[0], a[1], a[2], b[0], b[1], b[2], S_EAVE, 0.026, 0.20 + o0, 0.034);
    }
    L(cxL - 0.052, cTop, czL - 0.048, cxL + 0.052, cTop, czL - 0.048, S_RIDGE, 0.030, 0.22 + o0, 0.030);
    L(cxL - 0.052, cTop, czL + 0.048, cxL + 0.052, cTop, czL + 0.048, S_RIDGE, 0.030, 0.22 + o0, 0.030);
    L(cxL - 0.052, cTop, czL - 0.048, cxL - 0.052, cTop, czL + 0.048, S_RIDGE, 0.030, 0.22 + o0, 0.030);
    L(cxL + 0.052, cTop, czL - 0.048, cxL + 0.052, cTop, czL + 0.048, S_RIDGE, 0.030, 0.22 + o0, 0.030);
    const ember = P(cxL, cTop + 0.015, czL);
    townPush(ember[0], ember[1], ember[2], C_LAMP, 0.046, winOrdBase + 0.06, 0.003);
    const sm = P(cxL, cTop + 0.06, czL);
    for (let k = 0; k < Math.round(16 * tier); k++) {
      push(sm[0] + gauss() * 0.02, sm[1] + rnd() * 0.05, sm[2] + gauss() * 0.02,
        [0.85, 0.86, 0.92], RND(0.050, 0.085), rnd(), 1);
    }
  });

  // 3 棵迷你松树
  curHouse = 5;
  TOWN_PINES.forEach((p, pi) => {
    const s = p.s, ord0 = 0.27 + pi * 0.035;
    townLine(p.x, TOWN_FLOOR, p.z, p.x, TOWN_FLOOR + s * 0.32, p.z, [0.42, 0.40, 0.54], 0.02, ord0);
    for (let ti = 0; ti < 3; ti++) {
      const y0 = TOWN_FLOOR + s * (0.24 + ti * 0.26), y1 = y0 + s * 0.46;
      const rr = s * (0.52 - ti * 0.13);
      const n = 60;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * PI2 * 2.2 + ti * 1.3;
        const u = k / n;
        const rad = rr * (1 - u) * (0.92 + 0.12 * Math.sin(a * 3));
        townPush(p.x + Math.cos(a) * rad, y0 + (y1 - y0) * u, p.z + Math.sin(a) * rad,
          C_PINE, 0.024, ord0 + 0.02 + ti * 0.05, 0.012);
      }
      for (let k = 0; k < 8; k++) {
        const u = rnd(), a = rnd() * PI2;
        const rad = rr * (1 - u) * 0.70 * Math.sqrt(rnd());
        townPush(p.x + Math.cos(a) * rad, y0 + (y1 - y0) * u, p.z + Math.sin(a) * rad,
          C_PINE, 0.018, ord0 + 0.03 + ti * 0.05, 0.010);
      }
      townPush(p.x, y1 + 0.015, p.z, C_LAMP, 0.05, ord0 + 0.12, 0.004);
    }
  });

  // S 形发光小路（从近到远亮起）
  const pathPt = (s) => {
    const z = 1.92 - s * 1.18;
    const x = 0.62 * Math.sin(s * Math.PI * 1.62) * (1 - s * 0.72) + 0.10 * s;
    return [x, z];
  };
  const pathN = Math.round(720 * tier);
  curHouse = 6;
  for (let i = 0; i < pathN; i++) {
    const s = Math.pow(rnd(), 0.92);
    const pt = pathPt(s);
    const wdt = 0.13 * (1 - s * 0.35);
    townPush(pt[0] + gauss() * wdt * 0.45, TOWN_FLOOR + 0.012 + rnd() * 0.012, pt[1] + gauss() * wdt * 0.45,
      C_PATH, RND(0.024, 0.040) * (1 - 0.25 * s), 0.42 + s * 0.56);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute("aSize", new THREE.Float32BufferAttribute(size, 1));
  geo.setAttribute("aOrd", new THREE.Float32BufferAttribute(ord, 1));
  geo.setAttribute("aKind", new THREE.Float32BufferAttribute(kind, 1));
  geo.setAttribute("aHouse", new THREE.Float32BufferAttribute(house, 1));
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: 700 },
      uReveal: { value: 0 },
      uBright: { value: 1.85 },
      uHit: { value: -1 },
      uHitTime: { value: -1e3 },
      uPx: { value: pixelRatio },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,   // VERT 里引用内建 color 属性
  });
  const points = new THREE.Points(geo, mat);
  points.renderOrder = -5;         // 树后远景：背景(-10)之上、主体之下
  points.frustumCulled = false;
  const group = new THREE.Group();
  group.add(points);
  // 生成坐标取自上游的树周尺度：整组放大后环抱树脚两侧（原版小镇是画面主角之一）
  const SCALE = 2.2, DIST = -6.2;
  group.scale.setScalar(SCALE);
  group.position.z = DIST;

  let lastT = 0;
  function update(T) {
    lastT = T;
    const reveal = T < 14.5 ? 0 : T > 16.2 ? 1 : (T - 14.5) / 1.7;
    mat.uniforms.uReveal.value = reveal;
    mat.uniforms.uTime.value = T;
    points.visible = reveal > 0.001;
  }
  update(0);

  // 小屋的世界坐标（点击拾取用）：整组缩放 + 退后都已固定，直接换算
  const centers = TOWNS.map(T => new THREE.Vector3(T.x * SCALE, (T.h + T.rh) * .5 * SCALE, T.z * SCALE + DIST));
  const pv = new THREE.Vector3();
  function hit(nx, ny, cam) {
    const c = cam || camera;
    if (!c) return -1;
    let best = -1, bestD = .13;   // NDC 距离阈值（约屏幕高度的 6.5%）
    for (let i = 0; i < centers.length; i++) {
      pv.copy(centers[i]).project(c);
      if (pv.z > 1) continue;
      const dx = (pv.x * .5 + .5) - (nx * .5 + .5), dy = (pv.y * .5 + .5) - (ny * .5 + .5);
      const d = Math.hypot(dx * 1.6, dy);   // x 按 16:10 视口粗略加权
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best >= 0) {
      mat.uniforms.uHit.value = best;
      mat.uniforms.uHitTime.value = lastT;
    }
    return best;
  }

  return { group, update, hit, count: pos.length / 3 };
}
