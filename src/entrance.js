// 入场（0 → 2.4s）：星芒从四面八方沿弧线汇聚到礼物表面 → 撞击闪光 + 冲击波 → 礼物“由星尘凝形”自下而上
// 显形 → 一道掠过的光泽、背后的圣光与地面荡开的一圈涟漪。全部是主时钟 T 的纯函数（定格 / 跳过 / 重播一致）。

import * as THREE from "three";
import {
  createRng, sampleSurface, quadGeometry, clamp01, smoothstep, easeInOutCubic, easeOutCubic, easeOutQuint,
  burstTexture, ringTexture, raysTexture, GLSL_BILLBOARD, GLSL_STAR, GLSL_STREAK_FRAG,
} from "./lib.js";
import { PHASE } from "./timeline.js";
import { TH } from "./theme.js";

export const ARRIVE = .98;   // 星尘撞盒（闪光）的时刻
const TAU = Math.PI * 2;

// 合盖状态下的礼物表面采样点（hero.group 局部坐标）：盒身外壁、盒盖、缎带、蝴蝶结按面积加权。
// 盒底与盒身内壁（合盖后看不见）不取，星尘不会白白飞进看不见的地方
export function giftSurfacePoints(hero, count, seed = 501) {
  const rng = createRng(seed), parts = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3(), n = new THREE.Vector3(), cen = new THREE.Vector3();
  // 外壁判定：圆角盒（w = 1，壁厚 .045）只取最外圈与顶沿
  const outer = (p, nrm) => nrm.y > -.9 && (Math.abs(p.x) > .478 || Math.abs(p.z) > .478 || p.y > .3);
  const plain = (p, nrm) => nrm.y > -.9;
  const areaOf = (geo, keep) => {
    const p = geo.attributes.position, idx = geo.index; let total = 0;
    for (let t = 0; t < idx.count; t += 3) {
      a.fromBufferAttribute(p, idx.getX(t)); b.fromBufferAttribute(p, idx.getX(t + 1)); c.fromBufferAttribute(p, idx.getX(t + 2));
      n.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a));
      const area = n.length() * .5;   // 先量面积再归一化：normalize 会原地改写 n，之后 length 恒为 1
      if (keep(cen.copy(a).add(b).add(c).multiplyScalar(1 / 3), n.normalize())) total += area;
    }
    return total;
  };
  const collect = (root, lift, keep) => {
    root.updateMatrix();
    root.children.forEach(o => {   // 只取直接子级（盒盖组另算）
      if (!o.isMesh || !o.userData.skin) return;   // 只认盒身表面（createGift 打的标记），光柱等效果件不算
      o.updateMatrix();   // 此刻还没渲染过：子网格的 matrix 尚未由 position 合成（仍是单位阵），必须手动更新
      const area = areaOf(o.geometry, keep);
      if (area > 0) parts.push({ geo: o.geometry, keep, area, toGroup: new THREE.Matrix4().makeTranslation(0, lift, 0).multiply(root.matrix).multiply(o.matrix) });
    });
  };
  // 盒盖组合盖时位于 y = h（createGift 设定），matrix 已含这段位移，这里不再抬升
  collect(hero.group, 0, outer); collect(hero.lid, 0, plain);
  const total = parts.reduce((s, p) => s + p.area, 0), out = new Float32Array(count * 3);
  let cursor = 0;
  parts.forEach((part, k) => {
    const n = k === parts.length - 1 ? count - cursor : Math.round(part.area / total * count);
    sampleSurface(part.geo, n, rng, (i, p) => { p.applyMatrix4(part.toGroup); out.set([p.x, p.y, p.z], (cursor + i) * 3); }, part.keep);
    cursor += n;
  });
  return out;
}

const ASSEMBLE_DECL = `
  attribute vec2 aCorner; attribute vec3 aStart, aTarget, aSwirl, aColor;
  attribute vec4 aSeed;   // x 出生 / y 飞行时长 / z 旋转与闪烁种子 / w 尺寸
  uniform float uTime, uPx, uScale, uPower; uniform vec2 uViewport;
  varying vec2 vUv; varying float vStretch, vA, vPx, vSeed; varying vec3 vColor;
`;
const ASSEMBLE_MAIN = `
  // 飞行轨迹：起点 → 表面目标点的缓入缓出直线，再叠加一段弧线（先绕、后落）
  vec3 path(float t) {
    float e = clamp((t - aSeed.x) / aSeed.y, 0., 1.);
    e = e * e * (3. - 2. * e);
    return mix(aStart, aTarget, e) + aSwirl * sin(e * 3.14159265);
  }
  void main(){
    vColor = aColor; vSeed = aSeed.z;
    float age = uTime - aSeed.x, e = clamp(age / aSeed.y, 0., 1.);
    vec4 mv = modelViewMatrix * vec4(path(uTime), 1.);
    vec4 ch = projectionMatrix * mv, ct = projectionMatrix * modelViewMatrix * vec4(path(uTime - .05), 1.);
    vUv = vec2(0.); vStretch = 0.; vA = 0.; vPx = 1.;
    if (ch.w <= .001 || ct.w <= .001 || age < 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }   // 头或尾越过镜头就整条隐藏
    float size = min(aSeed.w * uScale * uPx / max(-mv.z, .1) * mix(1., .6, e), 46. * uPx);
    float tw = .55 + .45 * sin(uTime * 11. + aSeed.z * 50.);
    // 飞行途中满亮，临近表面时沉下去变暗；到达后留在表面轻轻闪烁，随后熄灭
    vA = (e < 1. ? mix(1., .3, smoothstep(.7, 1., e)) : exp(-(age - aSeed.y) * 3.) * tw * .8) * uPower;
    vPx = 1. / size;
    gl_Position = stretchQuad(ch, ct, aCorner, size * .5, 1.5, uViewport);
  }`;
const ASSEMBLE_FRAG = `
  varying vec2 vUv; varying float vStretch, vA, vPx, vSeed; varying vec3 vColor;
  void main(){
    float a = streakShape(vUv, vStretch, vSeed * 6.283, vPx) * vA;
    if (a < .003) discard;
    gl_FragColor = vec4(vColor * 1.35, a);
  }`;

const sprite = (tex, color) => new THREE.Sprite(new THREE.SpriteMaterial({
  map: tex, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false,
}));

// hero：主礼物；dissolve：gifts.dissolve（显形 uniform）；tier：粒量档位（1 全量 / 低端约 .35）
export function createEntrance({ hero, dissolve, tier = 1 }) {
  const group = new THREE.Group(), origin = new THREE.Vector3(0, .6, hero.group.position.z);

  /* 星芒汇聚 */
  const N = Math.round(2600 * tier), rng = createRng(64);
  const target = giftSurfacePoints(hero, N);
  const start = new Float32Array(N * 3), swirl = new Float32Array(N * 3), color = new Float32Array(N * 3), seed = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    const i3 = i * 3;
    // 起点：以礼物为中心的大球壳，偏向上方与两侧（不从地面下钻出来）
    // 起点不进镜头附近（z ≤ 4.2）：擦着镜头飞过的拉丝会横贯整幅画面
    let sx, sz, sy;
    do {
      const az = rng() * TAU, el = rng.range(-.08, 1.02), R = rng.range(7, 11.5);   // 仰角均匀分布且不超过 58°：不在正上方堆出一根“光柱”
      sx = Math.cos(el) * Math.cos(az) * R; sz = Math.cos(el) * Math.sin(az) * R; sy = Math.max(origin.y + Math.sin(el) * R, .25);
    } while (origin.z + sz > 4.2);
    start[i3] = sx; start[i3 + 1] = sy; start[i3 + 2] = origin.z + sz;
    // 弧线：绕竖轴的切向（所有星芒朝同一个方向盘旋而入），带一点起伏
    const sw = new THREE.Vector3(-sz, rng.range(-.2, .5), sx).normalize().multiplyScalar(rng.range(.15, 1.5));
    swirl[i3] = sw.x; swirl[i3 + 1] = sw.y; swirl[i3 + 2] = sw.z;
    // 到达时刻越靠近闪光越密；飞行时长随到得早晚而定，出生不早于 0
    const arrive = 1.04 - .46 * Math.pow(rng(), 1.6), flight = Math.min(rng.range(.42, .8), arrive - .02);
    const big = rng() < .06;
    seed.set([arrive - flight, flight, rng(), big ? rng.range(.1, .16) : rng.range(.028, .075)], i * 4);
    const roll = rng(), col = roll < .12 ? [1, .72, .38] : roll < .45 ? [1, .95, .97] : TH.streak.lin;   // 金 / 白 / 主色
    color.set(col, i3);
  }
  const assembleMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPx: { value: 1 }, uScale: { value: 700 }, uPower: { value: 0 }, uViewport: { value: new THREE.Vector2(1, 1) } },
    vertexShader: ASSEMBLE_DECL + GLSL_BILLBOARD + ASSEMBLE_MAIN, fragmentShader: GLSL_STAR + GLSL_STREAK_FRAG + ASSEMBLE_FRAG,
  });
  const assemble = new THREE.Mesh(quadGeometry(N, { position: [3, target], aStart: [3, start], aTarget: [3, target], aSwirl: [3, swirl], aColor: [3, color], aSeed: [4, seed] }), assembleMat);
  assemble.frustumCulled = false; assemble.visible = false; assemble.renderOrder = 3;
  group.add(assemble);

  /* 星光绽放、涟漪、圣光 */
  const burst = sprite(burstTexture(), 0xfff1e2); burst.position.copy(origin); group.add(burst);
  const wave = sprite(ringTexture(), TH.wave.hex); wave.position.copy(origin); group.add(wave);
  const floorWave = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: ringTexture(), color: 0xffb9aa, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  floorWave.rotation.x = -Math.PI / 2; floorWave.position.set(origin.x, .02, origin.z); floorWave.visible = false; group.add(floorWave);
  const rays = sprite(raysTexture(), TH.rays.hex); rays.material.depthTest = true;   // 圣光在礼物背后，被盒身遮挡
  rays.position.set(origin.x, .75, origin.z); rays.scale.setScalar(6.4); rays.visible = false; group.add(rays);

  function update(T) {
    const on = T < 2.2;
    assemble.visible = on;
    if (on) {
      assembleMat.uniforms.uTime.value = T;
      assembleMat.uniforms.uPower.value = 1 - smoothstep(1.15, 2.05, T);   // 实体显形后，表面残留的星芒逐渐熄灭
    }
    // 礼物由星尘凝形
    dissolve.uDissolve.value = easeInOutCubic(clamp01((T - .95) / .72));
    dissolve.uSweep.value = T > 1.78 && T < 2.2 ? -1.6 + (T - 1.78) / .42 * 4.2 : 10;   // 显形完成后一道光泽掠过

    const t1 = clamp01((T - ARRIVE) / .5), t2 = clamp01((T - ARRIVE) / .9), t3 = clamp01((T - ARRIVE) / 1.15);
    burst.visible = T >= ARRIVE && t1 < 1;
    if (burst.visible) { burst.scale.setScalar(.6 + easeOutCubic(t1) * 3.4); burst.material.opacity = Math.pow(1 - t1, 2) * .6; burst.material.rotation = -.3 + T * .25; }
    wave.visible = T >= ARRIVE && t2 < 1;
    if (wave.visible) { wave.scale.setScalar(.3 + easeOutQuint(t2) * 6.5); wave.material.opacity = Math.pow(1 - t2, 1.6) * .35; }
    floorWave.visible = T >= ARRIVE && t3 < 1;
    if (floorWave.visible) { floorWave.scale.setScalar(.4 + easeOutQuint(t3) * 8); floorWave.material.opacity = Math.pow(1 - t3, 1.5) * .4; }

    // 圣光：闪光后亮起，开盒时再涌动一次，螺旋升空后淡出
    const raysOn = smoothstep(ARRIVE, ARRIVE + .6, T) * (1 - smoothstep(3.1, 4.2, T));
    const tB = T - PHASE.open.start - .35;
    const surge = Math.exp(-tB * tB * 9) * .12;   // 开盒瞬间的涌动
    rays.visible = raysOn > 0;
    if (rays.visible) { rays.material.opacity = raysOn * (.075 + .02 * Math.sin(T * 1.7)) + surge; rays.material.rotation = T * .04 + Math.sin(T * .3) * .05; }
  }
  update(0);
  return { group, update, assembleMat, origin, count: N };
}
