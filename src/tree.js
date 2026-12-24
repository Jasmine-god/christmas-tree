// 圣诞树：先生长“骨架”（轮生主枝 + 两侧交替的小枝 + 顶尖），再把粒子按枝长均匀撒成针叶。
// 骨架与采样都由固定种子驱动，低端机减量采样时树形不变。
//
// 成树（“建模特效”）：星尘先聚成绕树轴的树形漏斗，再自下而上落位 —— 发光的生长环扫过哪里，哪里的
// 枝条先亮起光线骨架、随后被针叶填满。另含树干、彩球、内透光与针叶着色器。

import * as THREE from "three";
import { createRng, clamp01, easeOutBack, smoothstep, ringTexture, GLSL_STAR } from "./lib.js";
import { PHASE } from "./timeline.js";
import { TH } from "./theme.js";

const TAU = Math.PI * 2;
const NEEDLE = { deep: TH.needleDeep.lin, pale: TH.needlePale.lin, star: TH.starPoint.lin, frost: TH.frostPoint.lin };   // 针叶各色的端点

// 树冠半径随高度（f：0 树冠底部 → 1 树尖）。指数 < 1 让轮廓略微外鼓，更像冷杉
export const envelope = (TREE, f) => TREE.r * Math.pow(Math.max(0, 1 - f), .9);

// 骨架：每段枝 = [r0,y0,v0, r1,y1,v1, 采样权重, 针叶长度系数, cos, sin, dx,dy,dz]
//（枝的局部坐标：r 径向 / y 高度 / v 切向；cos、sin 把局部系转回世界系，d 为枝条单位方向）
// anchors 是适合挂彩球的枝点（世界坐标）
export function buildSkeleton(TREE, rng) {
  const segs = [], anchors = [], WHORLS = 27, { y0, h, z: cz } = TREE;
  // 一根主枝：轴线（根部微翘、末端下垂，且不低于地面）+ 两侧交替的小枝
  const branch = (y, f, az, L) => {
    const ca = Math.cos(az), sa = Math.sin(az);
    const rise = L * .07, drop = Math.min(L * (.08 + .22 * (1 - f)) * rng.range(.85, 1.15), y - .16);
    const at = t => { const u = 1 - t; return [u * u * .07 + 2 * u * t * L * .5 + t * t * L, y + 2 * u * t * rise - t * t * drop, 0]; };
    const push = (p, q, w, nk) => {
      const dr = q[0] - p[0], dy = q[1] - p[1], dv = q[2] - p[2], len = Math.hypot(dr, dy, dv) || 1;
      segs.push([p[0], p[1], p[2], q[0], q[1], q[2], w, nk, ca, sa, dr / len, dy / len, dv / len]);
    };
    let prev = at(0);
    for (let i = 1; i <= 5; i++) { const cur = at(i / 5); push(prev, cur, .5, .8); prev = cur; }
    const M = Math.max(4, Math.round(3 + L * 4.5));
    for (let j = 0; j < M; j++) {   // 两侧交替伸出的小枝，越靠枝尖越短；多数略下垂，少数上翘
      const s = .14 + (j + rng.range(.1, .9)) / M * .82, base = at(s);
      const l = L * .4 * Math.pow(1 - s, .55) * rng.range(.72, 1.15);
      if (l < .045) continue;
      const th = (.62 + .3 * s) * (j % 2 ? 1 : -1) + rng.range(-.12, .12);
      const sag = Math.min(l * (rng() < .22 ? rng.range(-.18, -.04) : (.2 + .12 * (1 - f)) * rng.range(.7, 1.3)), base[1] - .1);
      const tip = [base[0] + Math.cos(th) * l, base[1] - sag, base[2] + Math.sin(th) * l];
      push(base, tip, 1, Math.pow(1 - s, .35));
      if (rng() < .1) {   // 挂点：小枝中段略靠下
        const m = .55, hx = base[0] + (tip[0] - base[0]) * m, hv = base[2] + (tip[2] - base[2]) * m;
        anchors.push([ca * hx - sa * hv, base[1] - sag * m - .03, cz + sa * hx + ca * hv]);
      }
    }
    if (rng() < .2) { const p = at(.72); anchors.push([ca * p[0], p[1] - .03, cz + sa * p[0]]); }
  };
  for (let k = 0; k < WHORLS; k++) {
    const f = (k + .6 + rng.range(-.22, .22)) / WHORLS, y = y0 + f * h, R = envelope(TREE, f);
    const n = Math.max(4, Math.round(8 - 3.2 * f)), a0 = k * 2.39996 + rng() * .7;   // 层间用黄金角错开
    for (let b = 0; b < n; b++) branch(y, f, a0 + b / n * Math.PI * 2 + rng.range(-.14, .14), R * rng.range(.74, 1.05));
    if (k && rng() < .55) {   // 层间随机补一两根短枝，打破“千层蛋糕”的规整感
      const g = f - rng.range(.3, .7) / WHORLS;
      for (let e = 0, ne = 1 + (rng() < .35 ? 1 : 0); e < ne; e++) branch(y0 + g * h, g, rng() * Math.PI * 2, envelope(TREE, g) * rng.range(.5, .78));
    }
  }
  const top = y0 + h * (WHORLS - .4) / WHORLS;
  segs.push([0, top, 0, 0, y0 + h + .07, 0, .9, .45, 1, 0, 0, 1, 0]);   // 顶尖的 leader
  return { segs, anchors };
}

// 撒粒子：返回主池需要的全部目标属性（世界坐标）。末尾约 2.8% 是树底一圈光尘——
// 放在末尾是为了让枝叶部分成为随机流的前缀，低端机减量采样时树形完全一致。
//   aDelay：归一化高度 + 抖动 —— 成树时生长前沿自下而上经过
//   aFunnel：聚拢阶段的漏斗目标（x 半径 / y 高度 / z 相位），半径按树冠包络，所以漏斗是“树形”的
// avoid：[{ x, z, half, top }] 礼物占位盒，落进去的针叶重新抽样（礼物是实体，不该被枝叶穿过）
export function treeTargets(count, TREE, { seed = 1225, avoid = [] } = {}) {
  const rng = createRng(seed), { segs, anchors } = buildSkeleton(TREE, rng), cz = TREE.z;
  const blocked = (x, y, z) => avoid.some(b => Math.abs(x - b.x) < b.half && Math.abs(z - b.z) < b.half && y < b.top);
  const cum = new Float64Array(segs.length);
  let total = 0;
  segs.forEach((s, i) => { total += Math.hypot(s[3] - s[0], s[4] - s[1], s[5] - s[2]) * s[6]; cum[i] = total; });
  const pos = new Float32Array(count * 3), col = new Float32Array(count * 3), dir = new Float32Array(count * 3);
  const size = new Float32Array(count), kind = new Float32Array(count), seedA = new Float32Array(count), delay = new Float32Array(count);
  const funnel = new Float32Array(count * 3);
  const dust = Math.floor(count * .028), lerp = (a, b, t) => a + (b - a) * t;

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    seedA[i] = rng() * 20;
    if (i >= count - dust) {   // 树底光尘
      const a = rng() * TAU, r = .8 + Math.pow(rng(), 1.6) * 3;
      pos[i3] = Math.cos(a) * r; pos[i3 + 1] = .02 + rng() * .1; pos[i3 + 2] = cz + Math.sin(a) * r * .92;
      if (blocked(pos[i3], pos[i3 + 1], pos[i3 + 2])) { pos[i3 + 1] = -5; }   // 礼物底下不放，沉到地面之下
      col.set(TH.treeDust.lin, i3); dir[i3] = 1;
      size[i] = rng.range(.028, .05); kind[i] = 1; delay[i] = rng() * .08;
      funnel[i3] = r; funnel[i3 + 1] = .05 + rng() * .15; funnel[i3 + 2] = rng() * TAU;
      continue;
    }
    // 按枝长加权挑一段枝，再沿枝随机取点；落进礼物占位的重抽（最多 6 次）
    let s, t, tried = 0;
    do {
      const x = rng() * total;
      let lo = 0, hi = cum.length - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < x) lo = mid + 1; else hi = mid; }
      s = segs[lo]; t = rng();
    } while (tried++ < 6 && blocked(s[8] * (s[0] + (s[3] - s[0]) * t) - s[9] * (s[2] + (s[5] - s[2]) * t), s[1] + (s[4] - s[1]) * t, cz + s[9] * (s[0] + (s[3] - s[0]) * t) + s[8] * (s[2] + (s[5] - s[2]) * t)));
    const r = s[0] + (s[3] - s[0]) * t, y = s[1] + (s[4] - s[1]) * t, v = s[2] + (s[5] - s[2]) * t;
    const bx = s[8] * r - s[9] * v, bz = cz + s[9] * r + s[8] * v;                // 枝上的点
    const dx = s[8] * s[10] - s[9] * s[12], dy = s[11], dz = s[9] * s[10] + s[8] * s[12];   // 枝条方向

    // 针叶：从枝上斜伸出去。方向在垂直于枝的平面内随机，竖向略压扁（针叶更偏向水平展开）
    let ux = rng.gauss(), uy = rng.gauss() * .9, uz = rng.gauss();
    const dot = ux * dx + uy * dy + uz * dz;
    ux -= dot * dx; uy -= dot * dy; uz -= dot * dz;
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul; uy /= ul; uz /= ul;
    const ln = rng.range(.05, .095) * s[7], o = ln * rng.range(.3, 1);
    pos[i3] = bx + ux * o; pos[i3 + 1] = y + uy * o; pos[i3 + 2] = bz + uz * o;
    const nx = ux * .85 + dx * .7, ny = uy * .85 + dy * .7, nz = uz * .85 + dz * .7, nl = Math.hypot(nx, ny, nz);
    dir[i3] = nx / nl; dir[i3 + 1] = ny / nl; dir[i3 + 2] = nz / nl;   // 针叶朝枝尖方向微翘
    size[i] = ln;

    const f = clamp01((y - TREE.y0) / TREE.h);
    delay[i] = f * .88 + rng() * .12;
    funnel[i3] = envelope(TREE, f) * (.3 + .75 * rng()); funnel[i3 + 1] = y + rng.gauss() * .25; funnel[i3 + 2] = rng() * TAU;

    // 配色：内膛是深的主色，只有外层被点亮；外圈针尖结霜泛白。再掺霜点、星芒与金色闪片
    const rho = Math.hypot(bx, bz - cz) / Math.max(envelope(TREE, (y - TREE.y0) / TREE.h), .05);
    const shade = .08 + .92 * Math.pow(smoothstep(.08, 1, rho), 1.4), m = rng();   // 内膛很暗，只有外层被点亮
    const { deep, pale, star, frost: frostPt } = NEEDLE;
    let cr = lerp(deep[0], pale[0], m), cg = lerp(deep[1], pale[1], m), cb = lerp(deep[2], pale[2], m);
    const frost = rho > .7 ? rng() * (rho - .7) * 2.6 : 0;
    cr = lerp(cr, 1, frost); cg = lerp(cg, .97, frost); cb = lerp(cb, .99, frost);
    const roll = rng();
    if (roll < .03) {
      kind[i] = 2; size[i] = rng.range(.1, .17); [cr, cg, cb] = star;
    } else if (roll < .065) {
      kind[i] = 3; size[i] = rng.range(.03, .055); cr = 1; cg = .72; cb = .3;   // 金色闪片
    } else if (roll < .17) {
      kind[i] = 1; size[i] = rng.range(.03, .056); const w = .8 + rng() * .2; cr = frostPt[0]; cg = frostPt[1] * w; cb = frostPt[2] * w;
    }
    col[i3] = cr * shade; col[i3 + 1] = cg * shade; col[i3 + 2] = cb * shade;
  }
  return { pos, col, dir, size, kind, seed: seedA, delay, funnel, anchors, segs };
}

// 星尘 / 针叶共用的点精灵着色器。星尘阶段：爆散成绕树轴旋转的旋臂星盘 → 聚成树形漏斗 → 自下而上落位，
// 生长前沿处的粒子发亮。成树后按种类分形（针叶 / 霜点 / 星芒 / 金粉），并被灯串（uBulb：xyz 位置、w 亮度）逐点照亮。
// uMirror = 1 时作为地面倒影绘制（整体压暗、越高越淡）。
export function needleMaterial({ bulbs, pixelRatio, mirror = false, end, treeZ = 0 }) {
  return new THREE.ShaderMaterial({
    defines: { NB: bulbs.length },
    uniforms: {
      uTime: { value: 0 }, uPx: { value: pixelRatio }, uScale: { value: 700 }, uFade: { value: 1 },
      uForm: { value: 0 }, uS2: { value: 0 }, uG2: { value: 0 }, uSpin: { value: 0 }, uSwirl: { value: 0 },
      uEnd: { value: end }, uTreeZ: { value: treeZ }, uRibbonLit: { value: false },
      uMirror: { value: mirror ? 1 : 0 }, uBulb: { value: bulbs }, uBurstGlow: { value: 0 }, uGalaxy: { value: 0 },
    },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec3 aColor; attribute float aSize; attribute float aSeed; attribute float aDelay;
      attribute vec3 aDir; attribute float aKind; attribute vec3 aDisk, aFunnel;
      uniform float uTime, uPx, uScale, uFade, uForm, uS2, uG2, uSpin, uSwirl, uTreeZ, uMirror, uBurstGlow, uGalaxy;
      uniform vec3 uEnd;
      uniform bool uRibbonLit;
      uniform vec4 uBulb[NB];
      varying vec3 vC; varying float vA; varying vec2 vDir; varying float vKind, vStretch, vK;
      float easeInOutCubic(float t){ return t < .5 ? 4. * t * t * t : 1. - pow(max(-2. * t + 2., 0.), 3.) / 2.; }
      void main(){
        // 星尘位置在顶点着色器里解析求值：与 CPU 端逐粒子计算完全一致，但每帧零 JS 开销、零顶点上传。
        // 落位进度按高度自下而上（aDelay = 归一化高度 + 抖动）：0 还在漏斗里 → 1 已是针叶
        float k = smoothstep(0., .2, uForm - aDelay * .8);
        vec3 p = position;
        if (k < 1.) {
          // 爆散：旋臂星盘，绕树轴差速旋转（外圈慢）
          float da = uSpin * (1.25 - .1 * length(aDisk.xz)), dca = cos(da), dsa = sin(da);
          p = mix(uEnd, vec3(aDisk.x * dca - aDisk.z * dsa, aDisk.y, aDisk.x * dsa + aDisk.z * dca), uS2);
          p += aDir * (1.2 + fract(aSeed * 3.3) * 2.6) * uS2 * (1. - uS2) * 4.;   // 像烟花：先鼓成一团，再摊成星盘（否则是一根横杠）
          if (uG2 > 0.) {
            // 聚拢：星盘收成绕树轴的树形漏斗，越聚转得越快
            float fa = aFunnel.z + uSwirl;
            p = mix(p, vec3(cos(fa) * aFunnel.x, aFunnel.y, uTreeZ + sin(fa) * aFunnel.x), uG2);
          }
          if (k > 0.) {
            // 落位：从漏斗旋到位，带一点残余旋转
            float f = easeInOutCubic(k), ra = (1. - f) * 1.2, cr = cos(ra), sr = sin(ra);
            p = mix(p, vec3(position.x * cr - (position.z - uTreeZ) * sr, position.y, uTreeZ + position.x * sr + (position.z - uTreeZ) * cr), f);
          }
        }
        p.x += sin(uTime * .8 + p.y * .7 + aSeed) * .014 * k;     // 成树后随风轻摆
        p.z += cos(uTime * .6 + p.y * .5 + aSeed * 1.7) * .014 * k;
        if (uGalaxy > 0.) {
          // 星散：整棵树化回旋臂星盘（复用爆散星盘的几何与差速旋转），色彩也退回星尘的暖白亮点
          float ga = uSpin * (1.25 - .1 * length(aDisk.xz)) + uGalaxy * aSeed * .8, gca = cos(ga), gsa = sin(ga);
          vec3 gal = vec3(aDisk.x * gca - aDisk.z * gsa, aDisk.y, aDisk.x * gsa + aDisk.z * gca);
          p = mix(p, gal, uGalaxy);
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        // 针叶在屏幕上的朝向：把枝条方向投到视空间，正对视线时缩成圆点
        vec3 vd = normalMatrix * aDir;
        float sl = length(vd.xy), vl = max(length(vd), 1e-5);
        vDir = sl > 1e-5 ? vd.xy / sl : vec2(1., 0.);
        vStretch = clamp(sl / vl, 0., 1.);
        float tw = .42 + .33 * sin(uTime * (1.2 + fract(aSeed) * 1.8) + aSeed * 13.7);
        float pulse = pow(max(0., sin(uTime * (.7 + fract(aSeed * .37) * .9) + aSeed * 5.1)), 10.);
        // 灯串照明：越靠近灯泡越亮，暖白与主色两种色温交替
        vec3 tint = vec3(0.);
        if (uRibbonLit && aKind < 1.5) {
          for (int i = 0; i < NB; i++) {
            vec3 d = uBulb[i].xyz - p;
            tint += mix(vec3(1., .84, .74), vec3(${TH.bulb.glsl}), step(.5, fract(float(i) * .618))) * (uBulb[i].w / (1. + dot(d, d) * 70.));
          }
        }
        // 星尘形态：暖白 / 浅主色两色的柔圆亮点；绽放的一瞬间（uBurstGlow）整体泛一下金色
        vec3 dustC = (mix(vec3(1., .95, .93), vec3(${TH.dustStar.glsl}), step(.55, fract(aSeed * .37))) * (.5 + .6 * (tw + pulse * 1.3)) + vec3(1., .84, .58) * uBurstGlow * 1.2) * uFade;
        float dustA = (tw + pulse * 1.3) * uFade * .5, dustS = aSize * .7 + .015;   // 星尘别叠成死白：密度靠结构，不靠亮度
        // 树形态：按种类分形
        vec3 c = aColor; float a, sz;
        if (aKind < .5) {          // 针叶：垂直于视线时最长
          c = c * (.75 + .45 * tw) + tint * .5; a = .3; sz = aSize * mix(1.15, 2.0, vStretch);
        } else if (aKind < 1.5) {  // 霜点
          c = c * (.6 + .5 * tw) + tint * .3; a = .34; sz = aSize;
        } else if (aKind < 2.5) {  // 星芒
          c = c * (.9 + pulse * .7); a = tw + pulse * 1.1; sz = aSize * (1. + pulse * .9);   // 峰值别太高：过亮的单点会在粗泛光层里糊成方块
        } else {                   // 金粉：不定时地闪一下
          c = c * (.7 + pulse * 1.8) + vec3(1., .85, .6) * pulse; a = .36 + pulse * .5; sz = aSize * (1. + pulse * 1.3);
        }
        // 生长前沿：正在落位的粒子发亮、变大 —— 一圈上升的光环
        float front = k > 0. && k < 1. ? 1. - abs(k * 2. - 1.) : 0.;
        c += vec3(${TH.front.glsl}) * front * .55; a = mix(a, .62, front * .6); sz *= 1. + front * .5;
        // 贴近镜头的粒子淡出并限制尺寸：镜头钻进树冠时不会糊成一大片白
        float dist = max(-mv.z, .1), pxSize = mix(mix(dustS, sz, k), dustS * 1.2, uGalaxy) * uScale * uPx / dist;
        vC = mix(mix(dustC, c, k), dustC * 1.15, uGalaxy);
        vA = mix(mix(dustA, a, k), dustA * 1.35, uGalaxy) * smoothstep(.9, 2.8, dist) * min(1., 22. * uPx / pxSize);
        vK = k * (1. - uGalaxy); vKind = aKind;
        // 竖屏取景会露出地面以下的区域，隐藏礼物底下被移出场景的光尘。
        if (position.y < 0.) vA *= 1. - smoothstep(0., .5, k);
        if (uMirror > .5) vA *= .25 * exp(-max(0., p.y) * .7);
        gl_PointSize = min(pxSize, 22. * uPx);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vC; varying float vA; varying vec2 vDir; varying float vKind, vStretch, vK;
      void main(){
        vec2 p = gl_PointCoord * 2. - 1.;
        float d = length(p), g = smoothstep(1., 0., d), roundDot = g * g, a = roundDot;
        if (vK > 0.) {
          if (vKind < .5) {       // 针叶：沿投影方向拉长的细条
            float width = mix(1., .3, vStretch);
            float al = dot(p, vDir) / mix(1.6, 1., vStretch), ac = dot(p, vec2(-vDir.y, vDir.x)) / width;
            a = mix(roundDot, (1. - smoothstep(.3, 1., abs(al))) * (1. - smoothstep(.45, 1., abs(ac))), vK);
          } else if (vKind > 1.5) {   // 星芒 / 金粉：四道光针
            float c = (max(0., 1. - abs(p.x) * 7.) + max(0., 1. - abs(p.y) * 7.)) * max(0., 1. - d);
            a += c * .6 * vK;
          }
        }
        a *= vA;
        if (a < .003) discard;
        gl_FragColor = vec4(vC, a);
      }`,
  });
}

/* ————— 光线骨架：成树时先亮起的发光枝条 ————— */

// 每段枝一条面向镜头的细光带；生长前沿（uFront，归一化高度）扫过即点亮，针叶长满后随 uFade 熄灭
function wireMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uFront: { value: 0 }, uFade: { value: 1 }, uTime: { value: 0 }, uWidth: { value: .016 } },
    vertexShader: `
      attribute vec3 aQ, aTan; attribute float aEnd, aSide, aH, aW;
      uniform float uFront, uFade, uTime, uWidth;
      varying float vA;
      void main(){
        vec3 p = mix(position, aQ, aEnd);
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        vec3 c = cross(normalMatrix * aTan, mv.xyz);
        vec3 sd = length(c) > 1e-6 ? normalize(c) : vec3(0., 1., 0.);   // 切线平行于视线时叉积为零，不能直接 normalize
        float lit = smoothstep(aH + .04, aH - .02, uFront);
        mv.xyz += sd * aSide * uWidth * aW * (1. - .45 * aEnd) * lit;
        vA = lit * uFade * (.7 + .3 * sin(uTime * 23. + aH * 90.));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vA;
      void main(){
        if (vA < .003) discard;
        gl_FragColor = vec4(vec3(${TH.wire.glsl}) * 1.8, vA * .6);
      }`,
  });
}
function wireGeometry(segs, TREE) {
  const n = segs.length, attrs = { position: [3, new Float32Array(n * 12)], aQ: [3, new Float32Array(n * 12)], aTan: [3, new Float32Array(n * 12)], aEnd: [1, new Float32Array(n * 4)], aSide: [1, new Float32Array(n * 4)], aH: [1, new Float32Array(n * 4)], aW: [1, new Float32Array(n * 4)] };
  const idx = new Uint32Array(n * 6);
  segs.forEach((s, i) => {
    const a = [s[8] * s[0] - s[9] * s[2], s[1], TREE.z + s[9] * s[0] + s[8] * s[2]];
    const b = [s[8] * s[3] - s[9] * s[5], s[4], TREE.z + s[9] * s[3] + s[8] * s[5]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1;
    const h = clamp01(((a[1] + b[1]) / 2 - TREE.y0) / TREE.h);
    for (let v = 0; v < 4; v++) {
      const e = v >> 1, o = i * 4 + v;
      attrs.position[1].set(a, o * 3); attrs.aQ[1].set(b, o * 3); attrs.aTan[1].set([(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l], o * 3);
      attrs.aEnd[1][o] = e; attrs.aSide[1][o] = v & 1 ? 1 : -1; attrs.aH[1][o] = h; attrs.aW[1][o] = s[6] === .5 ? 1 : .6;
    }
    idx.set([i * 4, i * 4 + 1, i * 4 + 3, i * 4, i * 4 + 3, i * 4 + 2], i * 6);
  });
  const geo = new THREE.BufferGeometry();
  for (const [name, [itemSize, arr]] of Object.entries(attrs)) geo.setAttribute(name, new THREE.BufferAttribute(arr, itemSize));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return geo;
}

/* ————— 树干与彩球 ————— */

const BAUBLE_MATS = [
  { color: TH.baubleMetal.hex, metalness: 1, roughness: .14 },                                   // 主色金属
  { color: TH.baublePearl.hex, metalness: .1, roughness: .1, clearcoat: 1, sheen: 1, sheenColor: TH.baubleSheen.hex }, // 珠光
  { color: TH.baubleJewel.hex, metalness: .25, roughness: .06, clearcoat: 1 },                    // 宝石色
];

// segs：枝条骨架（成树时画成光线骨架）
export function createTree(TREE, anchors, segs, seed = 9) {
  const rng = createRng(seed), group = new THREE.Group();

  // 树干：几何体底面移到原点，方便从地面向上“长”出来
  const trunkGeo = new THREE.CylinderGeometry(.085, .17, 1.5, 14, 1); trunkGeo.translate(0, .75, 0);
  const trunk = new THREE.Mesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x4a2820, roughness: .95 }));
  trunk.position.set(0, 0, TREE.z); group.add(trunk);

  // 光线骨架（世界坐标，不随树干组变换）
  const wireMat = wireMaterial(), wires = new THREE.Mesh(wireGeometry(segs, TREE), wireMat);
  wires.frustumCulled = false; wires.visible = false; wires.renderOrder = 2; group.add(wires);

  // 内透光：树冠里的一层柔光，正对视线处最亮 —— 树像从里面被点亮
  const glowMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uPower: { value: 0 } },
    vertexShader: `varying vec3 vN, vV; varying float vY;
      void main(){ vY = position.y / ${ (TREE.h * .94).toFixed(3) } + .5; vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uPower; varying vec3 vN, vV; varying float vY;
      void main(){
        float facing = abs(dot(normalize(vN), normalize(vV)));
        float a = pow(max(facing, 0.), 1.8) * pow(max(1. - vY, 0.), 1.1) * uPower;
        gl_FragColor = vec4(vec3(${TH.treeGlow.glsl}) * 1.1, a);
      }`,
  });
  const glow = new THREE.Mesh(new THREE.ConeGeometry(TREE.r * .72, TREE.h * .94, 48, 1, true), glowMat);
  glow.position.set(0, TREE.y0 + TREE.h * .47, TREE.z); glow.visible = false; glow.renderOrder = 1; group.add(glow);

  // 生长环：随前沿上升的一圈柔光
  const front = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: ringTexture(), color: TH.growthRing.hex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  front.rotation.x = -Math.PI / 2; front.visible = false; front.renderOrder = 3; group.add(front);

  // 彩球：从挂点里挑一批彼此留有间距的，按材质分组做实例化
  const pool = anchors.filter(a => a[1] > 1.6 && a[1] < TREE.y0 + TREE.h * .82).sort(() => rng() - .5), picks = [];   // 树顶留给爱心，树下让给礼物
  for (const a of pool) {
    if (picks.length >= 30) break;
    if (picks.every(p => Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]) > .66)) picks.push(a);
  }
  // 挂上去的时刻跟着生长环走：低处的彩球先出现
  const balls = picks.map((a, i) => ({ pos: a, r: rng.range(.105, .15), mat: [0, 1, 2, 1, 0, 1][i % 6], t: 12.75 + clamp01((a[1] - TREE.y0) / TREE.h) * 2.3 + rng() * .25 }));
  // 彩球 = 单位球 + 顶部挂帽（同一套实例矩阵）；挂帽几何体预先挪到球顶
  const sphere = new THREE.SphereGeometry(1, 28, 20), capGeo = new THREE.CylinderGeometry(.03, .042, .06, 12);
  capGeo.translate(0, 1.01, 0);
  const cap = new THREE.InstancedMesh(capGeo, new THREE.MeshStandardMaterial({ color: 0xf3cf9b, metalness: 1, roughness: .28 }), balls.length);
  group.add(cap);
  const m4 = new THREE.Matrix4();
  const groups = [0, 1, 2].map(mi => {
    const list = balls.filter(b => b.mat === mi), mesh = new THREE.InstancedMesh(sphere, Object.assign(new THREE.MeshPhysicalMaterial(BAUBLE_MATS[mi]), { envMapIntensity: 2.2 }), list.length);
    list.forEach((b, slot) => { b.group = mesh; b.slot = slot; });
    group.add(mesh);
    return mesh;
  });
  // 彩球挂上时的一下星芒（一个 Points，出生时刻各不相同）
  const gPos = new Float32Array(balls.length * 3), gBirth = new Float32Array(balls.length);
  balls.forEach((b, i) => { gPos.set([b.pos[0], b.pos[1] + b.r * .6, b.pos[2] + b.r * .5], i * 3); gBirth[i] = b.t + .2; });
  const glintGeo = new THREE.BufferGeometry();
  glintGeo.setAttribute("position", new THREE.BufferAttribute(gPos, 3));
  glintGeo.setAttribute("aBirth", new THREE.BufferAttribute(gBirth, 1));
  const glintMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPx: { value: 1 }, uScale: { value: 700 } },
    vertexShader: `
      attribute float aBirth; uniform float uTime, uPx, uScale; varying float vA, vPx;
      void main(){
        float age = (uTime - aBirth) / .8;
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        float on = age > 0. && age < 1. ? 1. : 0.;
        gl_PointSize = on * (.22 + .5 * (1. - pow(max(1. - age, 0.), 3.))) * uScale * uPx / max(-mv.z, .1);
        vA = on * pow(max(1. - age, 0.), 1.5); vPx = 1. / max(gl_PointSize, 1.);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: GLSL_STAR + `
      varying float vA, vPx;
      void main(){
        float a = starShape(gl_PointCoord * 2. - 1., .78, vPx) * vA;
        if (a < .003) discard;
        gl_FragColor = vec4(vec3(${TH.glint.glsl}) * 1.6, a);
      }`,
  });
  const glints = new THREE.Points(glintGeo, glintMat);
  glints.frustumCulled = false; glints.renderOrder = 3; group.add(glints);
  const T1 = balls.length ? balls[balls.length - 1].t + .6 : 0;
  let settled = false;
  function update(T) {
    const formT = clamp01((T - PHASE.form.start) / (PHASE.form.end - PHASE.form.start));
    const frontH = clamp01(formT / .7);   // 生长前沿的归一化高度（与针叶着色器的落位进度对应）
    // 树干跟着生长环长出来
    const ty = clamp01(frontH * TREE.h / 1.5);
    trunk.scale.set(Math.max(Math.min(1, ty * 1.8), .001), Math.max(ty, .001), Math.max(Math.min(1, ty * 1.8), .001));
    // 光线骨架：前沿扫过即点亮，针叶长满后熄灭
    wires.visible = T > PHASE.form.start && T < PHASE.form.end + 1.2;
    if (wires.visible) { wireMat.uniforms.uFront.value = frontH; wireMat.uniforms.uFade.value = 1 - smoothstep(PHASE.form.end - .6, PHASE.form.end + .9, T); wireMat.uniforms.uTime.value = T; }
    // 生长环
    front.visible = formT > 0 && formT < 1;
    if (front.visible) {
      const f = frontH, e = envelope(TREE, f) * 1.06;
      front.position.set(0, TREE.y0 + f * TREE.h, TREE.z); front.scale.setScalar(Math.max(e, .05) / .945);
      front.material.opacity = Math.pow(Math.sin(Math.PI * formT), .6) * .28;
    }
    // 内透光：针叶长到哪儿亮到哪儿
    glow.visible = T > PHASE.form.start + .3;
    if (glow.visible) {
      glow.scale.set(Math.max(frontH, .001), Math.max(frontH, .001), Math.max(frontH, .001));
      glow.position.y = TREE.y0 + TREE.h * .47 * Math.max(frontH, .001);
      glowMat.uniforms.uPower.value = .16 * smoothstep(.1, .8, frontH) * (1 + .12 * Math.sin(T * 1.3));
    }
    glints.visible = T > PHASE.form.start && T < T1 + 1;
    glintMat.uniforms.uTime.value = T;
    if (settled && T >= T1) return;
    balls.forEach((b, i) => {
      const s = Math.max(easeOutBack(clamp01((T - b.t) / .55)), .001) * b.r;   // 逐个“挂”上去，带一点回弹
      m4.makeScale(s, s, s).setPosition(b.pos[0], b.pos[1] - b.r, b.pos[2]);
      cap.setMatrixAt(i, m4); b.group.setMatrixAt(b.slot, m4);
    });
    cap.instanceMatrix.needsUpdate = true;
    for (const g of groups) g.instanceMatrix.needsUpdate = true;
    settled = T >= T1;
  }
  update(0);
  return { group, update, wires, glow };
}
