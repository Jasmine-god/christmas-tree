// 建模公共件：缓动、可复现随机、程序化贴图与几何生成器。全部零外部资源，
// 供 gift / tree / ribbon / heart / snow 各模块复用。

import * as THREE from "three";
import { TH } from "./theme.js";

/* ————— 数学 ————— */

export const clamp01 = x => Math.max(0, Math.min(1, x));
export const phaseT = (p, T) => clamp01((T - p.start) / (p.end - p.start));
export const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
export const easeInOutCubic = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeInOutSine = t => -(Math.cos(Math.PI * t) - 1) / 2;
export const easeOutQuint = t => 1 - Math.pow(1 - t, 5);
export const easeOutBack = t => { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
export const smoothstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// 可复现随机（mulberry32）：每次刷新得到同一棵树，既方便调参，也让低端机的减量采样保持同形
export function createRng(seed) {
  let a = seed >>> 0;
  const rnd = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  rnd.range = (lo, hi) => lo + rnd() * (hi - lo);
  rnd.gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;
  return rnd;
}

/* ————— 贴图 ————— */

// 柔光圆斑：逐像素计算的高斯衰减（中心白、边缘泛主色），带微量抖动避免放大后出现色带
export function glowTexture() {
  const N = 256, c = document.createElement("canvas"); c.width = c.height = N;
  const g = c.getContext("2d"), img = g.createImageData(N, N), d = img.data, edge = TH.glowEdge.srgb;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const r = Math.hypot(x + .5 - N / 2, y + .5 - N / 2) / (N / 2), i = (y * N + x) * 4;
    const a = Math.exp(-r * r * 4.5) * (1 - smoothstep(.9, 1, r)), e = 1 - a;   // 高斯衰减：边缘没有可见的“圆盘边”
    const dither = (((x * 73 + y * 151) % 17) / 16 - .5) / 255;
    d[i] = 255; d[i + 1] = 255 - (255 - edge[1]) * e; d[i + 2] = 255 - (255 - edge[2]) * e;
    d[i + 3] = Math.round(Math.min(1, Math.max(0, a + dither)) * 255);
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 十字星芒：四道长短不一的光针 + 亮核，给彗星头与主闪光用
export function flareTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d");
  g.globalCompositeOperation = "lighter";
  const core = g.createRadialGradient(64, 64, 0, 64, 64, 20);
  core.addColorStop(0, "rgba(255,255,255,1)"); core.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = core; g.fillRect(0, 0, 128, 128);
  g.lineCap = "round";
  for (const [ang, len, wid] of [[0, 62, 2.4], [Math.PI / 2, 62, 2.4], [Math.PI / 4, 34, 1.3], [-Math.PI / 4, 34, 1.3]]) {
    for (const s of [1, -1]) {
      const ex = 64 + Math.cos(ang) * len * s, ey = 64 + Math.sin(ang) * len * s;
      const grd = g.createLinearGradient(64, 64, ex, ey);
      grd.addColorStop(0, "rgba(255,255,255,.95)"); grd.addColorStop(1, "rgba(255,255,255,0)");
      g.strokeStyle = grd; g.lineWidth = wid;
      g.beginPath(); g.moveTo(64, 64); g.lineTo(ex, ey); g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 程序化“影棚”环境：暗主色基底 + 几块柔光箱，供漆面 / 缎面 / 金属反射
export function studioEnv(renderer) {
  const W = 1024, H = 512, c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  const base = g.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, TH.envTop.css); base.addColorStop(.46, TH.envMid.css);
  base.addColorStop(.54, TH.envHorizon.css); base.addColorStop(1, TH.envFloor.css);
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  // [x, y, 半径, 压扁比, 柔光箱颜色, 强度]
  const boxes = [
    [190, 120, 190, .55, TH.envBox[0].rgb, .95], [640, 95, 150, .5, TH.envBox[1].rgb, .8],
    [880, 210, 130, .7, TH.envBox[2].rgb, .6], [420, 300, 260, .5, TH.envBox[3].rgb, .35],
  ];
  for (const [x, y, r, sy, rgb, a] of boxes) {
    g.save(); g.translate(x, y); g.scale(1, sy);
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, r);
    grd.addColorStop(0, `rgba(${rgb},${a})`); grd.addColorStop(.35, `rgba(${rgb},${a * .55})`); grd.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = grd; g.fillRect(-r, -r, r * 2, r * 2); g.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping; tex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(tex).texture;
  pmrem.dispose(); tex.dispose();
  return env;
}

/* ————— 几何 ————— */

// 合并重合顶点并重算法线：ExtrudeGeometry 出厂是分面法线，倒角处会显得有棱
function weld(geo) {
  const p = geo.attributes.position, uv = geo.attributes.uv, first = new Map(), index = new Uint32Array(p.count), keep = [];
  for (let i = 0; i < p.count; i++) {
    const key = p.getX(i).toFixed(4) + "|" + p.getY(i).toFixed(4) + "|" + p.getZ(i).toFixed(4);
    if (!first.has(key)) { first.set(key, keep.length); keep.push(i); }
    index[i] = first.get(key);
  }
  const flat = new Float32Array(keep.length * 3), flatUv = new Float32Array(keep.length * 2);
  keep.forEach((src, j) => {
    flat[j * 3] = p.getX(src); flat[j * 3 + 1] = p.getY(src); flat[j * 3 + 2] = p.getZ(src);
    flatUv[j * 2] = uv.getX(src); flatUv[j * 2 + 1] = uv.getY(src);
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(flat, 3));
  out.setAttribute("uv", new THREE.BufferAttribute(flatUv, 2));
  out.setIndex(new THREE.BufferAttribute(index, 1));
  out.computeVertexNormals();
  return out;
}

function roundedRectShape(hw, hh, rc) {
  const s = new THREE.Shape();
  s.moveTo(-hw + rc, -hh);
  s.absarc(hw - rc, -hh + rc, rc, -Math.PI / 2, 0, false);      // absarc 会自动用直线接到弧起点
  s.absarc(hw - rc, hh - rc, rc, 0, Math.PI / 2, false);
  s.absarc(-hw + rc, hh - rc, rc, Math.PI / 2, Math.PI, false);
  s.absarc(-hw + rc, -hh + rc, rc, Math.PI, Math.PI * 1.5, false);
  s.closePath();
  return s;
}

// 圆角盒（中心在原点，y 向上）：r 为上下棱的圆角，rc 为四条竖棱的圆角；
// wall > 0 时挖成开顶的空盒（盒壁厚 wall），其余保持封闭
export function roundedBox(w, h, d, r = .04, { rc = .05, wall = 0, seg = 5 } = {}) {
  const shape = roundedRectShape(w / 2 - r, d / 2 - r, rc);
  if (wall > 0) shape.holes.push(roundedRectShape(w / 2 - r - wall, d / 2 - r - wall, Math.max(rc - wall, .004)));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: h - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: seg, curveSegments: 5, steps: 1,
  });
  geo.translate(0, 0, -(h / 2 - r));
  geo.rotateX(-Math.PI / 2);
  return weld(geo);
}

// 沿稠密折线扫出的缎带面片，两种定姿方式二选一：
//   sideAt(t, i)  给出“宽度方向”（如绕盒身的缎带：宽度沿另一条水平轴，面朝外）；
//   faceAt(t, i)  给出“朝向面”（如蝴蝶结的环与飘带：缎带平摊在环路平面内，面朝观众）。
// 产出 position / normal / uv；extra=true 时另附 aTan（长度向）aSide（宽度向）aU（弧长参数）供自定义着色器使用。
// cols 为宽度方向分段数，curl 为截面鼓起程度，notch 为末端燕尾切口深度（需要 cols 为奇数）。
export function stripGeo(pts, halfW, sideAt, { cols = 2, notch = 0, extra = false, faceAt = null, curl = 0 } = {}) {
  const n = pts.length, pos = [], nor = [], uv = [], tan = [], side = [], u = [], idx = [];
  const T = new THREE.Vector3(), S = new THREE.Vector3(), N = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    T.subVectors(pts[Math.min(i + 1, n - 1)], pts[Math.max(i - 1, 0)]).normalize();
    A.copy(faceAt ? faceAt(t, i) : sideAt(t, i));
    if (faceAt) { S.crossVectors(A, T); N.copy(A); } else { S.copy(A); }
    S.addScaledVector(T, -S.dot(T));
    if (S.lengthSq() < 1e-10) S.copy(B.set(T.y, T.z, T.x)).addScaledVector(T, -T.dot(B)); // 定向向量与切线重合时的兜底
    S.normalize();
    if (faceAt) N.addScaledVector(T, -N.dot(T)); else N.crossVectors(T, S);
    if (N.lengthSq() < 1e-10) N.crossVectors(T, S); // 朝向面与切线重合时退回侧向
    N.normalize();
    const w = typeof halfW === "function" ? halfW(t) : halfW;
    for (let c = 0; c < cols; c++) {
      const v = cols > 1 ? c / (cols - 1) * 2 - 1 : 0;
      const cut = notch > 0 && i === n - 1 ? notch * (1 - Math.abs(v)) : 0, bump = curl * w * (1 - v * v);
      pos.push(
        pts[i].x + S.x * w * v + N.x * bump - T.x * cut,
        pts[i].y + S.y * w * v + N.y * bump - T.y * cut,
        pts[i].z + S.z * w * v + N.z * bump - T.z * cut,
      );
      B.copy(N).addScaledVector(S, 2 * curl * v).normalize();
      nor.push(B.x, B.y, B.z); uv.push(t, v * .5 + .5);
      if (extra) { tan.push(T.x, T.y, T.z); side.push(S.x, S.y, S.z); u.push(t); }
    }
  }
  for (let i = 0; i < n - 1; i++) for (let c = 0; c < cols - 1; c++) {
    const a = i * cols + c, b = a + cols;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  if (extra) {
    geo.setAttribute("aTan", new THREE.Float32BufferAttribute(tan, 3));
    geo.setAttribute("aSide", new THREE.Float32BufferAttribute(side, 3));
    geo.setAttribute("aU", new THREE.Float32BufferAttribute(u, 1));
  }
  geo.setIndex(idx);
  return geo;
}

// 面向镜头的光带（彗尾用）：沿折线每点放左右两个顶点，实际宽度在顶点着色器里
// 按“切线 × 视线”实时求出，所以任何角度看都是一条完整的带子
export function trailStrip(pts) {
  const n = pts.length, pos = [], u = [], side = [], tan = [], idx = [];
  const T = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    T.subVectors(pts[Math.min(i + 1, n - 1)], pts[Math.max(i - 1, 0)]).normalize();
    for (const s of [-1, 1]) {
      pos.push(pts[i].x, pts[i].y, pts[i].z);
      u.push(i / (n - 1)); side.push(s); tan.push(T.x, T.y, T.z);
    }
    if (i) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("aU", new THREE.Float32BufferAttribute(u, 1));
  geo.setAttribute("aSide", new THREE.Float32BufferAttribute(side, 1));
  geo.setAttribute("aTan", new THREE.Float32BufferAttribute(tan, 3));
  geo.setIndex(idx);
  return geo;
}

// 合并属性布局一致的索引几何体（减少绘制调用）
export function mergeGeos(list) {
  const names = Object.keys(list[0].attributes), attrs = {}, index = [];
  for (const name of names) {
    const itemSize = list[0].attributes[name].itemSize, array = [];
    for (const g of list) for (const x of g.attributes[name].array) array.push(x);
    attrs[name] = new THREE.Float32BufferAttribute(array, itemSize);
  }
  let offset = 0;
  for (const g of list) {
    for (const i of g.index.array) index.push(i + offset);
    offset += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  for (const name of names) out.setAttribute(name, attrs[name]);
  out.setIndex(index);
  return out;
}

// 在三角网格表面上按面积加权采样：对第 i 个样本回调 pick(i, 点, 法线, 所属三角的重心)
export function sampleSurface(geo, count, rng, pick, weight = null) {
  const p = geo.attributes.position, idx = geo.index, tri = (idx ? idx.count : p.count) / 3;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3();
  const nrm = new THREE.Vector3(), cen = new THREE.Vector3(), cum = new Float64Array(tri);
  let total = 0;
  const at = (out, k) => out.fromBufferAttribute(p, idx ? idx.getX(k) : k);
  for (let t = 0; t < tri; t++) {
    at(a, t * 3); at(b, t * 3 + 1); at(c, t * 3 + 2);
    ab.subVectors(b, a); ac.subVectors(c, a); nrm.crossVectors(ab, ac);
    const w = nrm.length() * .5 * (weight ? weight(cen.copy(a).add(b).add(c).multiplyScalar(1 / 3), nrm.normalize()) : 1);
    total += w; cum[t] = total;
  }
  for (let i = 0; i < count; i++) {
    const x = rng() * total;
    let lo = 0, hi = tri - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < x) lo = mid + 1; else hi = mid; }
    at(a, lo * 3); at(b, lo * 3 + 1); at(c, lo * 3 + 2);
    let u = rng(), v = rng();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    cen.copy(a).multiplyScalar(1 - u - v).addScaledVector(b, u).addScaledVector(c, v);
    nrm.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a)).normalize();
    pick(i, cen, nrm);
  }
}

/* ————— 着色器公共片段 ————— */

// 四角星芒：约 3px 的亮核 + 四道随尺寸变细的光针。p ∈ [-1,1]²，px = 1 / 精灵宽度（设备像素）
export const GLSL_STAR = `
  float starShape(vec2 p, float rot, float px) {
    px = max(px, 1. / 7.);                                    // 太小的精灵保持最小线宽，避免闪烁
    float c = cos(rot), s = sin(rot);
    p = mat2(c, s, -s, c) * p;
    float d = length(p);
    float core = exp(-d * d / (5. * px * px));
    float k = 1.1 / px;
    return core + (exp(-abs(p.y) * k) * exp(-abs(p.x) * 4.5) + exp(-abs(p.x) * k) * exp(-abs(p.y) * 4.5)) * .8 * exp(-d * 1.2);
  }`;

// 运动拉伸的面向镜头四边形：头尾两个裁剪空间位置 → 沿运动方向的长条，静止时是以头为中心的方形。
// 调用方需声明 varying vec2 vUv（x 沿运动方向 -1 尾 → 1 头，y 横向）与 varying float vStretch（0 星芒 → 1 拉丝）
export const GLSL_BILLBOARD = `
  vec4 stretchQuad(vec4 head, vec4 tail, vec2 corner, float widPx, float stretch, vec2 viewport) {
    vec2 ar = vec2(viewport.x / viewport.y, 1.);
    vec2 hs = head.xy / head.w, d = (hs - tail.xy / tail.w) * ar;
    float speedPx = length(d) * viewport.y * .5;
    d = length(d) > 1e-6 ? normalize(d) : vec2(1., 0.);
    float ext = min(speedPx * stretch, widPx * 14.);           // 拉丝最多 14 倍宽
    vec2 n = vec2(-d.y, d.x);
    vStretch = clamp(ext / widPx * .8, 0., 1.);
    vUv = corner;
    vec2 off = (-d * ext * .5 + d * corner.x * (widPx + ext * .5) + n * corner.y * widPx) / ar;
    return vec4(hs + off * 2. / viewport, head.z / head.w, 1.);
  }`;

// 拉丝的截面亮度：静止时是旋转星芒，运动时沿 vUv.y 变成细线、朝头部渐亮
export const GLSL_STREAK_FRAG = `
  float streakShape(vec2 uv, float stretch, float rot, float px) {
    float along = smoothstep(-1., -.3, uv.x) * (1. - smoothstep(.5, 1., uv.x));   // 两端都收到 0，四边形边缘不留硬边
    float line = exp(-abs(uv.y) * 2.6) * (1. - uv.y * uv.y) * (.18 + .82 * along);
    return mix(starShape(uv, rot, px), line, stretch);
  }`;

// 三维值噪声（礼物显形用）
export const GLSL_NOISE = `
  float hash31(vec3 p){ p = fract(p * .1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
  float vnoise(vec3 p){
    vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(mix(hash31(i), hash31(i + vec3(1, 0, 0)), f.x), mix(hash31(i + vec3(0, 1, 0)), hash31(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hash31(i + vec3(0, 0, 1)), hash31(i + vec3(1, 0, 1)), f.x), mix(hash31(i + vec3(0, 1, 1)), hash31(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }`;

// 给每个粒子铺一个四边形（4 顶点 / 6 索引），aCorner ∈ [-1,1]²；attrs = { 名称: [分量数, 每粒子的数组] }，
// 按粒子重复四份。配合 GLSL_BILLBOARD 做出星芒 / 拉丝等点精灵画不了的形状。position 必须包含在 attrs 里
export function quadGeometry(count, attrs = {}) {
  const geo = new THREE.BufferGeometry(), corner = new Float32Array(count * 8), idx = new Uint32Array(count * 6);
  for (let i = 0; i < count; i++) {
    corner.set([-1, -1, 1, -1, 1, 1, -1, 1], i * 8);
    idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  }
  geo.setAttribute("aCorner", new THREE.BufferAttribute(corner, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  for (const [name, [itemSize, arr]] of Object.entries(attrs)) {
    const out = new Float32Array(count * itemSize * 4);
    for (let i = 0; i < count * 4; i++) for (let k = 0; k < itemSize; k++) out[i * itemSize + k] = arr[Math.floor(i / 4) * itemSize + k];
    geo.setAttribute(name, new THREE.BufferAttribute(out, itemSize));
  }
  return geo;
}

/* ————— 更多程序化贴图 ————— */

function canvasTexture(size, draw) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  draw(c.getContext("2d"), size);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 放射状光束：长短不一的细楔形从中心射出，用作主体背后的“圣光”
export function raysTexture() {
  return canvasTexture(512, (g, N) => {
    g.globalCompositeOperation = "lighter";
    const rng = createRng(404);
    for (let i = 0; i < 44; i++) {
      const a = i / 44 * Math.PI * 2 + rng.range(-.04, .04), len = N * rng.range(.3, .5), w = rng.range(.006, .022);
      g.save(); g.translate(N / 2, N / 2); g.rotate(a);
      const grd = g.createLinearGradient(0, 0, len, 0);
      grd.addColorStop(0, "rgba(255,255,255,.55)"); grd.addColorStop(.35, "rgba(255,255,255,.16)"); grd.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grd; g.beginPath(); g.moveTo(0, -w * len * .25); g.lineTo(len, -w * len); g.lineTo(len, w * len); g.lineTo(0, w * len * .25); g.fill();
      g.restore();
    }
  });
}

// 爆发星芒：八长八短十六道光针 + 亮核，用作开盒 / 爆散瞬间的冲击闪光
export function burstTexture() {
  return canvasTexture(256, (g, N) => {
    g.globalCompositeOperation = "lighter";
    const core = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N * .16);
    core.addColorStop(0, "rgba(255,255,255,1)"); core.addColorStop(.5, "rgba(255,255,255,.35)"); core.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = core; g.fillRect(0, 0, N, N);
    g.lineCap = "round";
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2 + (i % 2) * .12, len = i % 2 ? N * .48 : N * .3, wid = i % 2 ? 2.6 : 1.4;
      for (const sgn of [1, -1]) {
        const ex = N / 2 + Math.cos(a) * len * sgn, ey = N / 2 + Math.sin(a) * len * sgn;
        const grd = g.createLinearGradient(N / 2, N / 2, ex, ey);
        grd.addColorStop(0, "rgba(255,255,255,.95)"); grd.addColorStop(.4, "rgba(255,255,255,.3)"); grd.addColorStop(1, "rgba(255,255,255,0)");
        g.strokeStyle = grd; g.lineWidth = wid;
        g.beginPath(); g.moveTo(N / 2, N / 2); g.lineTo(ex, ey); g.stroke();
      }
    }
  });
}

// 细长的横向光条：变形镜头光斑（anamorphic flare）用
export function streakTexture() {
  return canvasTexture(256, (g, N) => {
    const img = g.createImageData(N, N), d = img.data;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = (x + .5) / N * 2 - 1, v = (y + .5) / N * 2 - 1;
      const a = Math.exp(-u * u * 3.2) * Math.exp(-v * v * 220.) + Math.exp(-u * u * 14.) * Math.exp(-v * v * 60.) * .8;
      const i = (y * N + x) * 4;
      d[i] = 255; d[i + 1] = 255 - 40 * (1 - Math.exp(-u * u * 14.)); d[i + 2] = 255; d[i + 3] = Math.round(Math.min(1, a) * 255);
    }
    g.putImageData(img, 0, 0);
  });
}

// 柔边圆环：冲击波用
export function ringTexture() {
  return canvasTexture(256, (g, N) => {
    const grd = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
    grd.addColorStop(0, "rgba(255,255,255,0)"); grd.addColorStop(.87, "rgba(255,255,255,0)");
    grd.addColorStop(.945, "rgba(255,255,255,1)"); grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd; g.fillRect(0, 0, N, N);
  });
}

/* ————— 实体材质的“星尘凝形” ————— */

// 给不透明材质加显形：uDissolve 0 → 1 时，表面自下而上、带噪声地浮现，前沿发出 uGlowColor 的光。
// 用 discard 实现，材质仍是不透明的（倒影的镜像判定依赖这一点）。u 需含
// { uDissolve, uSweep（掠过的光泽位置，≥ 10 关闭）, uGlowColor, uDissolveY0（底）, uDissolveH（总高） }；
// 镜像克隆共用同一组 uniform
export function addDissolve(mat, u) {
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vDissP; varying float vDissY;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvDissP = position; vDissY = abs((modelMatrix * vec4(position, 1.)).y);");   // abs：倒影（scale.y = -1）同步显形
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vDissP; varying float vDissY;\nuniform float uDissolve, uDissolveY0, uDissolveH, uSweep;\nuniform vec3 uGlowColor;\n${GLSL_NOISE}`)
      .replace("#include <alphatest_fragment>", `
        float dGrad = clamp((vDissY - uDissolveY0) / uDissolveH, 0., 1.);
        float dN = vnoise(vDissP * 14.) * .7 + vnoise(vDissP * 38.) * .3;
        float dTh = mix(1.1 + dGrad * 1.2, -.2, uDissolve);     // 阈值面自下而上扫过：底部先显形，顶部最后
        if (dN < dTh) discard;
        float dEdge = 1. - smoothstep(0., .22, dN - dTh);       // 紧贴前沿的一圈发亮
        // 显形完成后一道斜向掠过的光泽（uSweep 超出范围时为 0）
        float dQ = (vDissP.y * .8 + vDissP.x * .55 + vDissP.z * .3 - uSweep) * 4.5;
        float dSweep = exp(-dQ * dQ) * (1. - smoothstep(2.2, 3., uSweep));
        #include <alphatest_fragment>`)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += uGlowColor * (dEdge * dEdge + dSweep * .45);");
  };
  mat.customProgramCacheKey = () => "noel-dissolve";
  return mat;
}
