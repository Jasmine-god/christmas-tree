// 星光漩涡（2.4 → 9.7s）：开盒后地面铺开一座旋转的星河，盒口长出一道缓缓盘升的星轨 —— 成千上万颗星沿旋臂
// 绕树轴螺旋上升，越靠近收尾转得越快、收得越紧，9.7s 像一发烟花那样绽开：星火向外飞出、被重力拽着下坠、闪烁着熄灭。
// 另有开盒瞬间喷出的星芒喷泉。所有位置都是主时钟 T 的解析函数（在顶点着色器里求值），定格 / 跳过 / 重播完全一致。

import * as THREE from "three";
import {
  createRng, quadGeometry, clamp01, smoothstep, easeOutCubic, GLSL_BILLBOARD, GLSL_STAR, GLSL_STREAK_FRAG,
} from "./lib.js";
import { PHASE } from "./timeline.js";
import { TH } from "./theme.js";

const TAU = Math.PI * 2;

// 星芒四边形的公共声明（配合 GLSL_BILLBOARD）
const DECL = `
  attribute vec2 aCorner; attribute vec3 aColor; attribute vec4 aSeed;
  uniform float uTime, uPx, uScale, uPower; uniform vec2 uViewport;
  varying vec2 vUv; varying float vStretch, vA, vPx, vSeed; varying vec3 vColor;
`;
const QUAD_FRAG = GLSL_STAR + GLSL_STREAK_FRAG + `
  varying vec2 vUv; varying float vStretch, vA, vPx, vSeed; varying vec3 vColor;
  void main(){
    float a = streakShape(vUv, vStretch, vSeed * 6.283 + vSeed * vSeed * 23., vPx) * vA;
    if (a < .003) discard;
    gl_FragColor = vec4(vColor * .95, a);
  }`;

const mat = (vertexShader, uniforms, extra = {}) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: {
    uTime: { value: 0 }, uPx: { value: 1 }, uScale: { value: 700 }, uPower: { value: 0 }, uViewport: { value: new THREE.Vector2(1, 1) },
    ...uniforms,
  },
  vertexShader: DECL + GLSL_BILLBOARD + vertexShader, fragmentShader: QUAD_FRAG, ...extra,
});

// 主色 / 暖白 / 金三色星芒
function starColors(rng, n, gold = .3) {
  const color = new Float32Array(n * 3), rose = TH.star.lin;
  for (let i = 0; i < n; i++) {
    const roll = rng();
    color.set(roll < gold ? [1, .78, .46] : roll < gold + .35 ? [1, .95, .9] : rose, i * 3);
  }
  return color;
}

/* ————— 星轨螺旋 ————— */

// 绕树轴盘旋上升的漏斗：包络与彗星螺旋一致（见 main.js 的 cometPos），彗星是它的“带头星”。
// 顶部留成一圈细环（六条螺旋收拢），彗星头则在最后一段滑进环的圆心 —— 两边有意分道，见 cometPos 的收拢
const T_B = (PHASE.scatter.start - PHASE.spiral.start).toFixed(2);   // 绽放时刻（相对螺旋起点）
const TORNADO_VERT = `
  uniform float uGrow, uRush, uA0, uTurns; uniform vec3 uAxis;
  // aSeed：x 螺旋序号（臂内带角向散布）/ y 径向系数（0 贴轴 → 1 贴包络）/ z 高度相位 / w 尺寸
  // 六条多头螺旋与彗星同形（同一条螺旋的形状，只是相差 60° 的相位），整体随时间旋转，星沿螺旋向上流动
  vec3 at(float t) {
    float tt = min(t, ${T_B}), age = max(t - ${T_B}, 0.);            // 绽放后螺旋定格，星火各自飞出
    float u = fract(aSeed.z + tt * .05 * (1. + uRush * 3.));
    float y = 1.15 + 6.8 * smoothstep(.1, .95, u);
    float env = mix(4.3, .8, smoothstep(.16, .7, u));
    float e = u < .5 ? 4. * u * u * u : 1. - pow(max(-2. * u + 2., 0.), 3.) / 2.;
    float ang = uA0 + e * uTurns * 6.2831853 + aSeed.x + tt * (.5 + uRush * 3.4);
    float r = env * (.62 + .34 * aSeed.y);                          // 星贴着螺旋线，层与层之间留出空隙
    r = mix(r, .25, uRush * .55);                                  // 收束：向轴心收拢
    vec3 p = vec3(cos(ang) * r, y, uAxis.z + sin(ang) * r * .82);
    p.y = mix(1.15, p.y, uGrow);                                   // 从盒口长出来
    if (age > 0.) {
      // 绽放：像一发烟花 —— 星火向外飞出、被空气拖慢、被重力拽着下坠（闭式解，同 fireworks.js）
      vec3 away = normalize(vec3(cos(ang + aSeed.y * 2.), (aSeed.y - .5) * 1.5, sin(ang + aSeed.y * 2.) * .82));   // out 是 GLSL 保留字
      float k = 2.6, s = (1. - exp(-k * age)) / k, v = 4. + fract(aSeed.x * 3.7) * 3.2;
      p += away * v * s;
      p.y -= 2.2 / k * max(age - s, 0.);
    }
    return p;
  }
  void main(){
    vColor = aColor; vSeed = aSeed.x;
    float t = uTime - ${PHASE.spiral.start.toFixed(2)}, tt = min(t, ${T_B}), age = max(t - ${T_B}, 0.);
    vec4 mv = modelViewMatrix * vec4(at(t), 1.);
    vec4 ch = projectionMatrix * mv, ct = projectionMatrix * modelViewMatrix * vec4(at(t - .13), 1.);   // 长曝光星轨
    vUv = vec2(0.); vStretch = 0.; vA = 0.; vPx = 1.;
    if (ch.w <= .001 || ct.w <= .001) { gl_Position = vec4(2., 2., 2., 1.); return; }
    float size = min(aSeed.w * uScale * uPx / max(-mv.z, .1) * (1. + uRush * .4), 40. * uPx);
    float u = fract(aSeed.z + tt * .05 * (1. + uRush * 3.));
    float edge = smoothstep(0., .08, u) * (1. - smoothstep(.86, 1., u));   // 循环的首尾淡入淡出
    float tw = .5 + .5 * sin(uTime * (7. + aSeed.y * 9.) + aSeed.x * 13.);
    // 绽放后改成烟花式的爆闪：星火熄灭前忽明忽暗
    tw = mix(tw, .35 + .65 * step(.35, fract(uTime * 9. + aSeed.x * 40.)), smoothstep(0., .3, age));
    vA = uPower * edge * (.28 + .62 * tw) * mix(.4, 1., aSeed.y);       // 贴轴的内圈更暗，有纵深
    vPx = 1. / size;
    gl_Position = stretchQuad(ch, ct, aCorner, size * .42, 1.15, uViewport);
  }`;

/* ————— 地面星河 ————— */

// 铺在地面的双臂星河：差速旋转（内圈快），亮度沿臂有行进的密度波；从小盒口“涌出”并向外展开
const GALAXY_VERT = `
  attribute vec4 aSeed;   // x 相位 / y 半径系数 / z 尺寸与高度种子 / w 臂序号
  uniform float uTime, uPx, uScale, uPower;
  uniform float uSpread; uniform vec3 uAxis;
  varying float vA, vPx, vSeed; varying vec3 vC;
  void main(){
    float t = uTime - 2.55;
    float r = (1.2 + aSeed.y * 5.6) * uSpread;
    float ang = aSeed.x + t * (.6 - aSeed.y * .3);
    vec3 p = vec3(cos(ang) * r, .06 + fract(aSeed.z * 7.31) * .55, uAxis.z + sin(ang) * r);
    p.xz = mix(uAxis.xz, p.xz, uSpread);                        // 从盒口涌出
    vec4 mv = modelViewMatrix * vec4(p, 1.);
    float size = aSeed.z * uScale * uPx / max(-mv.z, .1);
    float wave = .5 + .5 * sin(ang * 2. - t * 1.4);             // 沿臂行进的密度波
    float tw = .6 + .4 * sin(uTime * (3. + fract(aSeed.z * 3.7) * 5.) + aSeed.x * 9.);
    vC = mix(vec3(${TH.star.glsl}), vec3(1., .95, .9), step(.72, fract(aSeed.z * 5.3)));
    vA = uPower * (.25 + .75 * wave) * tw;
    vPx = 1. / max(size, 1.); vSeed = aSeed.x;
    gl_PointSize = min(size, 26. * uPx);
    gl_Position = projectionMatrix * mv;
  }`;
const GALAXY_FRAG = GLSL_STAR + `
  varying float vA, vPx, vSeed; varying vec3 vC;
  void main(){
    float a = starShape(gl_PointCoord * 2. - 1., vSeed * 6.283, vPx) * vA;
    if (a < .003) discard;
    gl_FragColor = vec4(vC * 1.4, a);
  }`;

/* ————— 开盒星芒喷泉 ————— */

const FOUNTAIN_VERT = `
  attribute vec3 aDir; attribute vec2 aMisc;   // aMisc：x 出生时刻 / y 初速
  uniform vec3 uOrigin;
  vec3 at(float t) {
    float tau = max(t, 0.);
    return uOrigin + aDir * aMisc.y * tau + vec3(0., -1.9, 0.) * tau * tau;   // 重力抛物线
  }
  void main(){
    vColor = aColor; vSeed = aSeed.x;
    float tau = uTime - aMisc.x;
    vec4 mv = modelViewMatrix * vec4(at(tau), 1.);
    vec4 ch = projectionMatrix * mv, ct = projectionMatrix * modelViewMatrix * vec4(at(tau - .05), 1.);
    vUv = vec2(0.); vStretch = 0.; vA = 0.; vPx = 1.;
    if (ch.w <= .001 || ct.w <= .001 || tau < 0. || tau > 1.5) { gl_Position = vec4(2., 2., 2., 1.); return; }
    float size = min(aSeed.w * uScale * uPx / max(-mv.z, .1), 34. * uPx);
    float tw = .55 + .45 * sin(uTime * 13. + aSeed.y * 60.);
    vA = uPower * smoothstep(0., .03, tau) * pow(max(1. - tau / 1.5, 0.), 1.3) * (.5 + .5 * tw);
    vPx = 1. / size;
    gl_Position = stretchQuad(ch, ct, aCorner, size * .5, 1.1, uViewport);
  }`;

// tier：粒量档位（1 全量 / 低端约 .35）
export function createVortex({ axis, origin, tier = 1 }) {
  const group = new THREE.Group(), axisV = new THREE.Vector3(axis.x ?? 0, 0, axis.z);
  const rng = createRng(912);

  /* 星轨螺旋：80% 的星贴着六条螺旋，其余散开填空 */
  const N = Math.round(3200 * tier), seed = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    const arm = rng() < .8 ? Math.floor(rng() * 6) / 6 * TAU + rng.gauss() * .3 : rng() * TAU;
    const big = rng() < .04;
    seed.set([arm, rng(), rng(), big ? rng.range(.15, .22) : rng.range(.045, .1)], i * 4);
  }
  const tornadoMat = mat(TORNADO_VERT, {
    uGrow: { value: 0 }, uRush: { value: 0 }, uAxis: { value: axisV },
    uA0: { value: Math.PI * 1.5 }, uTurns: { value: 3.1 },   // 与 main.js 的 SPIRAL 保持一致
  });
  const tornado = new THREE.Mesh(quadGeometry(N, { position: [3, new Float32Array(N * 3)], aColor: [3, starColors(rng, N)], aSeed: [4, seed] }), tornadoMat);
  tornado.frustumCulled = false; tornado.visible = false; tornado.renderOrder = 3;
  group.add(tornado);

  /* 地面星河：双臂对数螺旋 + 星际散星 */
  const M = Math.round(3600 * tier), gSeed = new Float32Array(M * 4), gPos = new Float32Array(M * 3);
  for (let i = 0; i < M; i++) {
    const ry = rng(), arm = rng() < .72 ? (i % 2) * Math.PI + Math.log(1 + ry * 4.6) * 1.9 + rng.gauss() * .14 : rng() * TAU;
    gSeed.set([arm, ry, rng.range(.035, .085) * (rng() < .06 ? 2.4 : 1), 0], i * 4);
  }
  const galaxyMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 }, uPx: { value: 1 }, uScale: { value: 700 }, uPower: { value: 0 }, uSpread: { value: 0 }, uAxis: { value: axisV },
    },
    vertexShader: GALAXY_VERT, fragmentShader: GALAXY_FRAG,
  });
  const galaxy = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(gPos, 3)).setAttribute("aSeed", new THREE.BufferAttribute(gSeed, 4)), galaxyMat);
  galaxy.frustumCulled = false; galaxy.visible = false; galaxy.renderOrder = 3;
  group.add(galaxy);

  /* 开盒星芒喷泉 */
  const K = Math.round(460 * tier), dir = new Float32Array(K * 3), misc = new Float32Array(K * 2), fSeed = new Float32Array(K * 4);
  for (let i = 0; i < K; i++) {
    const az = rng() * TAU, up = rng.range(.35, 1), side = Math.sqrt(1 - up * up);
    dir.set([Math.cos(az) * side, up, Math.sin(az) * side], i * 3);
    misc.set([PHASE.open.start + .04 + Math.pow(rng(), 1.6) * .75, rng.range(1.2, 3.6)], i * 2);
    fSeed.set([rng(), rng(), 0, rng() < .06 ? rng.range(.15, .22) : rng.range(.04, .1)], i * 4);
  }
  const fountainMat = mat(FOUNTAIN_VERT, { uOrigin: { value: origin.clone() } });
  const fountain = new THREE.Mesh(quadGeometry(K, { position: [3, new Float32Array(K * 3)], aDir: [3, dir], aMisc: [2, misc], aColor: [3, starColors(rng, K, .25)], aSeed: [4, fSeed] }), fountainMat);
  fountain.frustumCulled = false; fountain.visible = false; fountain.renderOrder = 3;
  group.add(fountain);

  function update(T) {
    const tS = clamp01((T - PHASE.spiral.start) / (PHASE.spiral.end - PHASE.spiral.start));
    tornado.visible = T >= PHASE.spiral.start && T < PHASE.scatter.start + 1.45;
    if (tornado.visible) {
      tornadoMat.uniforms.uTime.value = T;
      tornadoMat.uniforms.uGrow.value = easeOutCubic(clamp01((T - PHASE.spiral.start) / .85));
      tornadoMat.uniforms.uRush.value = smoothstep(8.8, PHASE.scatter.start, T);
      // 绽放后星火飞散、闪烁，一秒半内熄灭
      tornadoMat.uniforms.uPower.value = smoothstep(PHASE.spiral.start, PHASE.spiral.start + .5, T) * (1 - smoothstep(PHASE.scatter.start + .5, PHASE.scatter.start + 1.4, T)) * (1 + tornadoMat.uniforms.uRush.value * .15);
    }
    galaxy.visible = T >= 2.55 && T < 9.85;
    if (galaxy.visible) {
      galaxyMat.uniforms.uTime.value = T;
      galaxyMat.uniforms.uSpread.value = easeOutCubic(clamp01((T - 2.55) / 1.4));
      galaxyMat.uniforms.uPower.value = smoothstep(2.55, 3.4, T) * (1 - smoothstep(9.2, 9.85, T));
    }
    fountain.visible = T >= PHASE.open.start && T < PHASE.open.start + 1.6;
    if (fountain.visible) { fountainMat.uniforms.uTime.value = T; fountainMat.uniforms.uPower.value = 1; }
  }
  update(0);
  return { group, update, materials: [tornadoMat, galaxyMat, fountainMat], count: N + M + K };
}
