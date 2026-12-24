// 树尖爱心：由星尘聚成的 3D 立体爱心（心形曲线挤出 + 倒角）。粒子从树尖喷涌而上、
// 带着旋涡飞入各自的位置；亮边、表面、内芯三层密度不同，缓慢摇转让体积感读得出来。

import * as THREE from "three";
import { createRng, sampleSurface, clamp01, phaseT, easeOutBack, smoothstep, raysTexture, GLSL_STAR } from "./lib.js";
import { PHASE } from "./timeline.js";
import { TH } from "./theme.js";

const TAU = Math.PI * 2;
// 经典心形参数曲线（x ±16，y -11 → 11），坐标单位在最后统一缩放
const heartXY = u => [16 * Math.pow(Math.sin(u), 3), 13 * Math.cos(u) - 5 * Math.cos(2 * u) - 2 * Math.cos(3 * u) - Math.cos(4 * u) + 6];
const K = .044;   // 形状单位 → 世界单位

function heartGeometry() {
  const shape = new THREE.Shape();
  for (let i = 0; i <= 180; i++) { const [x, y] = heartXY(i / 180 * TAU); i ? shape.lineTo(x, y) : shape.moveTo(x, y); }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 5.2, bevelEnabled: true, bevelThickness: 2.6, bevelSize: 2, bevelSegments: 7 });
  geo.translate(0, 0, -2.6);   // 前后居中
  geo.scale(K, K, K);
  return geo;
}

// 目标点：57% 表面（侧面与倒角加密，形成亮边）、30% 轮廓线、13% 内部
export function heartTargets(count, seed = 214) {
  const rng = createRng(seed), geo = heartGeometry(), outline = Array.from({ length: 181 }, (_, i) => heartXY(i / 180 * TAU));
  const pos = new Float32Array(count * 3), col = new Float32Array(count * 3), from = new Float32Array(count * 3);
  const size = new Float32Array(count), seedA = new Float32Array(count), star = new Float32Array(count), delay = new Float32Array(count);
  const nVol = Math.floor(count * .13), nLine = Math.floor(count * .3), nSurf = count - nVol - nLine;
  const lerp = (a, b, t) => a + (b - a) * t;
  // 配色：底尖深主色 → 中段艳 → 顶部浅（三段取自 theme.js）
  const stops = [TH.heartDeep.lin, TH.heartMid.lin, TH.heartPale.lin];
  const tint = (ys, glow) => {
    const v = clamp01((ys + 11) / 22), i = v < .5 ? 0 : 1, t = v < .5 ? v * 2 : (v - .5) * 2;
    return stops[i].map((c, k) => lerp(c, stops[i + 1][k], t) * glow);
  };
  const put = (i, x, y, z, glow) => {
    const i3 = i * 3;
    pos[i3] = x * K; pos[i3 + 1] = y * K; pos[i3 + 2] = z * K;
    [col[i3], col[i3 + 1], col[i3 + 2]] = tint(y, glow);
    from[i3] = rng.gauss() * .2; from[i3 + 1] = -.62 + rng() * .3; from[i3 + 2] = rng.gauss() * .2;   // 从树尖出发
    size[i] = rng.range(.034, .068); seedA[i] = rng() * 20; delay[i] = rng();
    if (rng() < .04) { star[i] = 1; size[i] = rng.range(.1, .15); }
  };
  sampleSurface(geo, nSurf, rng, (i, p) => put(i, p.x / K, p.y / K, p.z / K, .95), (c, n) => Math.abs(n.z) < .85 ? 2.2 : .6);
  for (let i = nSurf; i < nSurf + nLine; i++) {   // 轮廓：沿外缘整圈，前后方向铺开
    const [x, y] = outline[Math.floor(rng() * 181)];
    put(i, x + rng.gauss() * .1, y + rng.gauss() * .1, rng.range(-2.5, 2.5), 1.25);
  }
  for (let i = nSurf + nLine; i < count; i++) {   // 内部： rejection 采样
    let x, y, tries = 0;
    do { x = rng.range(-16, 16); y = rng.range(-11, 11); } while (!inside(outline, x, y) && ++tries < 40);
    put(i, x, y, rng.range(-2.2, 2.2), .5);
  }
  return { pos, col, from, size, seed: seedA, star, delay };
}

// 射线法判断点是否在多边形内
function inside(poly, x, y) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

function heartMaterial(pixelRatio, mirror = false) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uGrow: { value: 0 }, uPx: { value: pixelRatio }, uScale: { value: 700 }, uMirror: { value: mirror ? 1 : 0 } },
    vertexShader: `
      attribute vec3 aColor; attribute vec3 aFrom; attribute float aSize, aSeed, aStar, aDelay;
      uniform float uTime, uGrow, uPx, uScale, uMirror;
      varying vec3 vC; varying float vA, vStar, vTw;
      void main(){
        float w = clamp((uGrow - aDelay * .45) / .55, 0., 1.); w = 1. - pow(1. - w, 3.);
        vec3 p = mix(aFrom, position, w);
        float ang = (1. - w) * 2.4, c = cos(ang), s = sin(ang);
        p.xz = mat2(c, -s, s, c) * p.xz;                       // 飞行途中绕竖轴旋入
        p *= 1. + .012 * sin(uTime * 3.1 + aSeed);             // 微微呼吸
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        float tw = .45 + .35 * sin(uTime * (1.4 + fract(aSeed) * 2.) + aSeed * 9.1);
        float pulse = pow(max(0., sin(uTime * (.8 + fract(aSeed * .37)) + aSeed * 3.1)), 10.);
        vTw = tw + pulse * aStar * 1.6;
        vC = aColor * (.7 + .5 * tw) + vec3(${TH.starPoint.glsl}) * pulse * aStar * 1.2;
        vA = w * (.5 + .5 * tw);
        vStar = aStar;
        if (uMirror > .5) vA *= .22;
        gl_PointSize = aSize * (1. + pulse * aStar * .9) * uScale * uPx / max(-mv.z, .1);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vC; varying float vA, vStar, vTw;
      void main(){
        vec2 p = gl_PointCoord * 2. - 1.;
        float d = length(p), a = pow(smoothstep(1., 0., d), 2.);
        if (vStar > .5) a += (max(0., 1. - abs(p.x) * 7.) + max(0., 1. - abs(p.y) * 7.)) * max(0., 1. - d) * .6 * vTw;
        a *= vA;
        if (a < .003) discard;
        gl_FragColor = vec4(vC, a);
      }`,
  });
}

export function createHeart({ count = 3200, pixelRatio = 1, softTex = null }) {
  const t = heartTargets(count), group = new THREE.Group(), geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(t.pos, 3));
  geo.setAttribute("aColor", new THREE.BufferAttribute(t.col, 3));
  geo.setAttribute("aFrom", new THREE.BufferAttribute(t.from, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(t.size, 1));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(t.seed, 1));
  geo.setAttribute("aStar", new THREE.BufferAttribute(t.star, 1));
  geo.setAttribute("aDelay", new THREE.BufferAttribute(t.delay, 1));
  const mat = heartMaterial(pixelRatio), mirrorMat = heartMaterial(pixelRatio, true);
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false; points.renderOrder = 3; group.add(points);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: TH.heartGlow.hex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.scale.set(2.4, 2.4, 1); group.add(glow);
  // 背后的光芒：爱心成型后亮起，随心跳涌动
  const rays = new THREE.Sprite(new THREE.SpriteMaterial({ map: raysTexture(), color: TH.heartRays.hex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  rays.scale.set(5.6, 5.6, 1); rays.position.z = -.25; group.add(rays);
  // 环绕的小星：倾斜环带上绕爱心公转
  const ON = 150, oSeed = new Float32Array(ON * 3), oPos = new Float32Array(ON * 3), oRng = createRng(515);
  for (let i = 0; i < ON; i++) oSeed.set([oRng() * TAU, oRng.range(.85, 1.25), oRng()], i * 3);
  const orbMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPx: { value: pixelRatio }, uScale: { value: 700 }, uOn: { value: 0 } },
    vertexShader: `
      attribute vec3 aSeed;   // x 相位 / y 半径 / z 尺寸
      uniform float uTime, uPx, uScale, uOn; varying float vA, vPx, vSeed;
      void main(){
        float a = aSeed.x + uTime * (.45 + aSeed.y * .45);
        vec3 p = vec3(cos(a) * aSeed.y, sin(a + aSeed.x * 3.) * .1 + .04, sin(a) * aSeed.y * .5);
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        float tw = .5 + .5 * sin(uTime * 5. + aSeed.x * 20.);
        gl_PointSize = (.028 + aSeed.z * .04) * uScale * uPx / max(-mv.z, .1);
        vA = uOn * (.3 + .7 * tw); vPx = 1. / max(gl_PointSize, 1.); vSeed = aSeed.x;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: GLSL_STAR + `
      varying float vA, vPx, vSeed;
      void main(){
        float a = starShape(gl_PointCoord * 2. - 1., vSeed * 6.283, vPx) * vA;
        if (a < .003) discard;
        gl_FragColor = vec4(vec3(${TH.starPoint.glsl}) * 1.5, a);
      }`,
  });
  const orbiters = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(oPos, 3)).setAttribute("aSeed", new THREE.BufferAttribute(oSeed, 3)), orbMat);
  orbiters.frustumCulled = false; orbiters.renderOrder = 3; group.add(orbiters);
  const twin = new THREE.Points(geo, mirrorMat), mirror = new THREE.Group();   // 地面倒影用的孪生体，跟随爱心整体运动
  twin.frustumCulled = false; twin.renderOrder = 3; mirror.add(twin);

  function update(T) {
    const tH = phaseT(PHASE.heart, T), on = tH > 0;
    group.visible = on; glow.visible = on; mirror.visible = on;
    if (!on) return;
    const pulse = Math.pow(Math.max(0, Math.sin((T - PHASE.heart.end) * 2.6 - 1.4)), 8);   // 心跳
    group.scale.setScalar(Math.max(.7 + .3 * easeOutBack(clamp01(tH * 1.2)), .001) * (1 + pulse * .05));
    group.rotation.y = Math.sin(T * .55) * .38;                                             // 缓慢摇转，露出立体感
    mirror.position.copy(group.position); mirror.rotation.copy(group.rotation); mirror.scale.copy(group.scale);
    for (const m of [mat, mirrorMat]) { m.uniforms.uTime.value = T; m.uniforms.uGrow.value = tH; }
    glow.material.opacity = Math.min(tH * 3, 1) * (.13 + pulse * .14 + Math.sin(T * 2.4) * .03);
    rays.material.opacity = Math.min(tH * 2, 1) * (.1 + pulse * .2); rays.material.rotation = T * .06;
    orbMat.uniforms.uTime.value = T; orbMat.uniforms.uOn.value = smoothstep(0, .5, tH);
  }
  update(0);
  return { group, mirror, update };
}
