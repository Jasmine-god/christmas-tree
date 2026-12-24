// 雪：整场在顶点着色器里按时间推进（CPU 零开销，跳过 / 重播天然正确）。
// 离镜头很近的雪花会放大、虚化成焦外光斑，远处是清晰的小雪花 —— 用两种清晰度制造景深。
// 另含一层远景星尘（缓慢漂移、各自闪烁）。

import * as THREE from "three";
import { createRng } from "./lib.js";
import { TH } from "./theme.js";

const SNOW_VERT = `
  attribute vec3 aSeed;      // x 速度种子 / y 相位 / z 尺寸种子
  uniform float uTime, uPx, uScale, uPower, uH;
  varying float vA, vBlur;
  void main(){
    vec3 p = position;
    p.y = uH - mod(uTime * (.32 + fract(aSeed.x * 7.31) * .75) + position.y, uH);
    p.x += sin(uTime * .55 + aSeed.y * 6.28 + p.y * .35) * .55;     // 飘摆
    p.z += cos(uTime * .43 + aSeed.y * 9.1) * .35;
    vec4 mv = modelViewMatrix * vec4(p, 1.);
    float dist = max(-mv.z, .001);
    float near = smoothstep(5.5, 1.2, dist);                        // 贴近镜头 → 虚化
    float big = step(.95, fract(aSeed.z * 5.3));                    // 极少量天生的大光斑
    float size = mix(.04 + fract(aSeed.z * 3.7) * .07, .11 + fract(aSeed.z * 3.7) * .09, big);
    size *= 1. + near * (1. - big) * 2.6;
    vBlur = max(big, near);
    float px = size * uScale * uPx / dist;
    float capped = min(px, 38.);
    vA = uPower * mix(.8, .06, big) / (1. + near * 14.) * (px > 38. ? 38. / px : 1.);   // 光斑限尺寸，超出部分按面积补淡
    gl_PointSize = capped;
    gl_Position = projectionMatrix * mv;
  }`;
const SNOW_FRAG = `
  varying float vA, vBlur;
  void main(){
    float d = length(gl_PointCoord * 2. - 1.);
    float sharp = pow(smoothstep(1., 0., d), 2.2);
    float bokeh = smoothstep(1., .55, d) * smoothstep(1., .3, d);                  // 很软的圆盘
    float a = mix(sharp, bokeh, vBlur) * vA;
    if (a < .004) discard;
    gl_FragColor = vec4(vec3(${TH.snow.glsl}), a);
  }`;

export function createSnow({ count = 1800, pixelRatio = 1 }) {
  const rng = createRng(311), pos = new Float32Array(count * 3), seed = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos.set([rng.range(-13, 13), rng.range(0, 13), rng.range(-9, 21)], i * 3);
    seed.set([rng(), rng(), rng()], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPx: { value: pixelRatio }, uScale: { value: 700 }, uPower: { value: 0 }, uH: { value: 13 } },
    vertexShader: SNOW_VERT, fragmentShader: SNOW_FRAG,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false; points.visible = false;
  return {
    points,
    update(T, power) {
      points.visible = power > 0;
      if (!points.visible) return;
      mat.uniforms.uTime.value = T; mat.uniforms.uPower.value = power;
    },
  };
}

// 远景星尘：一圈远离主体的大颗粒柔光，缓慢漂移
export function createDust({ count = 420, pixelRatio = 1 }) {
  const rng = createRng(77), pos = new Float32Array(count * 3), seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const a = rng.range(0, Math.PI * 2), r = rng.range(15, 27);
    pos.set([Math.cos(a) * r, rng.range(1.5, 17), Math.sin(a) * r], i * 3);
    seed[i] = rng() * 20;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPx: { value: pixelRatio }, uScale: { value: 700 } },
    vertexShader: `
      attribute float aSeed; uniform float uTime, uPx, uScale; varying float vA;
      void main(){
        vec3 p = position;
        p.y += sin(uTime * .18 + aSeed) * .6; p.x += cos(uTime * .13 + aSeed * 1.3) * .5;
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        vA = .1 + .14 * pow(.5 + .5 * sin(uTime * (.5 + fract(aSeed)) + aSeed * 7.), 3.);
        gl_PointSize = (.09 + fract(aSeed * .37) * .16) * uScale * uPx / max(-mv.z, .1);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vA;
      void main(){
        float a = pow(smoothstep(1., 0., length(gl_PointCoord * 2. - 1.)), 2.4) * vA;
        if (a < .003) discard;
        gl_FragColor = vec4(vec3(.98, .9, .9), a);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { points, update(T) { mat.uniforms.uTime.value = T; } };
}
