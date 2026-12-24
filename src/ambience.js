// 终场氛围：树下一圈轻轻摇曳的烛光、树底的一汪暖光、缓缓上浮的暖色光点。
// 都是主时钟 T 的纯函数（在着色器里按时间求值），定格 / 跳过 / 重播完全一致。

import * as THREE from "three";
import { createRng, smoothstep } from "./lib.js";
import { PHASE } from "./timeline.js";
import { TH } from "./theme.js";

const TAU = Math.PI * 2;

// 烛光：贴着地面的一圈柔光点，大小疏密都不整齐，像随手在树边摆了一圈茶蜡
function candleRing({ axis, radius, count, pixelRatio }) {
  const rng = createRng(616), pos = new Float32Array(count * 3), seed = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const a = (i + rng() * .7) / count * TAU, r = radius * (.84 + rng() * .38);
    pos.set([(axis.x ?? 0) + Math.cos(a) * r, .04 + rng() * .04, axis.z + Math.sin(a) * r], i * 3);
    seed.set([rng(), rng(), rng(), rng()], i * 4);   // x 相位 / y 摇曳速率 / z 尺寸 / w 色相
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 4));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPx: { value: pixelRatio }, uScale: { value: 700 }, uPower: { value: 0 } },
    vertexShader: `
      attribute vec4 aSeed; uniform float uTime, uPx, uScale, uPower;
      varying float vA, vCore; varying vec3 vC;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        float f = .78 + .12 * sin(uTime * (1.1 + aSeed.y * 1.6) + aSeed.x * 6.28) + .1 * sin(uTime * (4.2 + aSeed.y * 3.) + aSeed.x * 23.);
        float size = (.14 + aSeed.z * .16) * uScale * uPx / max(-mv.z, .1);
        vA = uPower * f * (.5 + .5 * aSeed.z);
        vC = mix(vec3(1., .74, .46), vec3(${TH.candleRose.glsl}), step(.74, fract(aSeed.w * 3.1)));   // 以暖白烛光为主，掺一点主色
        vCore = smoothstep(.55, 1., fract(aSeed.w * 7.7));
        gl_PointSize = min(size, 46. * uPx);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vA, vCore; varying vec3 vC;
      void main(){
        float d = length(gl_PointCoord * 2. - 1.);
        float halo = pow(max(1. - d, 0.), 2.6);
        float core = exp(-d * d * 60.) * vCore;
        float a = (halo * .55 + core * 1.6) * vA;
        if (a < .004) discard;
        gl_FragColor = vec4(vC * (1. + core * 1.5), a);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false; points.renderOrder = 2;
  return { points, mat };
}

// 上浮的光点：树周围与镜头前的大颗焦外光斑，缓慢上升、轻轻明灭
function orbs({ count, pixelRatio }) {
  const rng = createRng(717), pos = new Float32Array(count * 3), seed = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const near = rng() < .3;   // 三成在镜头前（前景光斑），其余散在树周围
    pos.set([rng.range(-5, 5), rng.range(0, 9), near ? rng.range(6, 11) : rng.range(-4, 4)], i * 3);
    seed.set([rng(), rng(), rng(), near ? 1 : 0], i * 4);   // x 相位 / y 升速 / z 尺寸 / w 是否前景
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 4));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPx: { value: pixelRatio }, uScale: { value: 700 }, uPower: { value: 0 } },
    vertexShader: `
      attribute vec4 aSeed; uniform float uTime, uPx, uScale, uPower;
      varying float vA; varying vec3 vC;
      void main(){
        vec3 p = position;
        p.y = mod(p.y + uTime * (.05 + aSeed.y * .1), 9.);                  // 缓缓上浮，到顶回到树下
        p.x += sin(uTime * .21 + aSeed.x * 6.28) * .5;
        p.z += cos(uTime * (.17 + aSeed.y * .1) + aSeed.x * 9.) * .35;
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        float size = (.1 + aSeed.z * .22) * uScale * uPx / max(-mv.z, .1);
        float twinkle = .5 + .5 * sin(uTime * (.4 + aSeed.y * .5) + aSeed.x * 11.);
        vA = uPower * (.05 + .07 * twinkle) * (1. - aSeed.w * .45);       // 前景的更淡，免得糊住画面
        vC = mix(vec3(1., .8, .52), vec3(${TH.orbRose.glsl}), step(.6, fract(aSeed.x * 5.3)));
        gl_PointSize = min(size, 90. * uPx);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vA; varying vec3 vC;
      void main(){
        float d = length(gl_PointCoord * 2. - 1.);
        float a = smoothstep(1., .35, d) * smoothstep(1., .6, d) * vA;     // 很软的圆盘：焦外光斑
        if (a < .003) discard;
        gl_FragColor = vec4(vC, a);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false; points.renderOrder = 3;
  return { points, mat };
}

// axis：树轴（x/z）；tier：粒量档位（1 全量 / 低端约 .45）
export function createAmbience({ axis, tier = 1, pixelRatio = 1, softTex = null }) {
  const group = new THREE.Group();
  const candles = candleRing({ axis, radius: 3.2, count: Math.round(84 * tier), pixelRatio });
  const lights = orbs({ count: Math.round(70 * tier), pixelRatio });
  // 树底的暖光：铺在地面的一汪琥珀色柔光
  const poolMat = new THREE.MeshBasicMaterial({ map: softTex, color: 0xffa878, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), poolMat);
  pool.rotation.x = -Math.PI / 2; pool.position.set(axis.x ?? 0, .011, axis.z); pool.renderOrder = 1;
  group.add(candles.points, lights.points, pool);

  function update(T) {
    // 丝带牵到一半时亮起，爱心成形时到满；烛光之后一直轻轻摇曳
    const on = smoothstep(PHASE.ribbon.start + 1.2, PHASE.heart.start + 2.2, T);
    candles.points.visible = lights.points.visible = pool.visible = on > 0;
    if (!candles.points.visible) return;
    candles.mat.uniforms.uTime.value = T; candles.mat.uniforms.uPower.value = on * .5;
    lights.mat.uniforms.uTime.value = T; lights.mat.uniforms.uPower.value = on;
    poolMat.opacity = on * .2;
  }
  update(0);
  return { group, update };
}
