// 礼物盒：圆角镂空盒身 + 可悬浮开合的盒盖 + 绕满整盒的十字缎带 + 立体蝴蝶结。
// 全部程序化几何；所有姿态都是主时钟 T 的纯函数（跳过 / 重播只需改写 T）。

import * as THREE from "three";
import { roundedBox, stripGeo, mergeGeos, clamp01, phaseT, easeInOutCubic, easeInOutSine, easeOutBack, smoothstep, createRng, addDissolve } from "./lib.js";
import { PHASE } from "./timeline.js";
import { ARRIVE } from "./entrance.js";
import { TH } from "./theme.js";

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);

// 盒身与缎带的配色：主色取自 theme.js，香槟金缎带是暖色点缀、不随主题变
export const PALETTES = {
  rose:  { box: TH.heroBox.hex, ribbon: TH.heroRibbon.hex, metal: 0 },      // 珍珠白盒 + 主色缎带
  blush: { box: TH.blushBox.hex, ribbon: TH.blushRibbon.hex, metal: 0 },     // 浅主色盒 + 珍珠白缎带
  noir:  { box: TH.wineBox.hex, ribbon: 0xf4c79a, metal: .55 },              // 深色盒 + 香槟金缎带
};

export function giftMaterials({ box, ribbon, metal = 0 }) {
  return {
    // 珠光漆面：清漆高光 + 掠射角的彩虹薄膜（iridescence），盒身像陶瓷 / 贝母
    box: new THREE.MeshPhysicalMaterial({
      color: box, roughness: .24, metalness: 0, clearcoat: 1, clearcoatRoughness: .1, envMapIntensity: 1.3,
      sheen: .5, sheenColor: TH.boxSheen.hex, sheenRoughness: .7, iridescence: .38, iridescenceIOR: 1.3, iridescenceThicknessRange: [120, 400],
    }),
    ribbon: new THREE.MeshPhysicalMaterial({
      color: ribbon, roughness: .42, metalness: metal, sheen: 1, sheenColor: TH.ribbonSheen.hex, sheenRoughness: .32,
      clearcoat: .3, clearcoatRoughness: .35, side: THREE.DoubleSide,
    }),
  };
}

// 圆角矩形竖直截面的外轮廓（已向外偏移 off = 缎带厚度），各段首尾相接
function section(hw, y0, y1, r, off, seg = 10) {
  const rr = r + off;
  const arc = (cx, cy, a0, a1) => {
    const o = [];
    for (let i = 0; i <= seg; i++) { const a = a0 + (a1 - a0) * i / seg; o.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
    return o;
  };
  return {
    tr: arc(hw - r, y1 - r, Math.PI / 2, 0),    // 右上圆角：顶边 → 右侧
    right: [[hw + off, y0 + r]],
    br: arc(hw - r, y0 + r, 0, -Math.PI / 2),
    bottom: [[0, y0 - off]],
    bl: arc(-(hw - r), y0 + r, -Math.PI / 2, -Math.PI),
    left: [[-(hw + off), y1 - r]],
    tl: arc(-(hw - r), y1 - r, Math.PI, Math.PI / 2),
    top: [[0, y1 + off]],
  };
}

// 把 [s, y] 截面点放进 x-y（axis="x"）或 z-y（axis="z"）竖直平面；缎带宽度方向即另一条水平轴
const wrap = (prof, axis, band) => stripGeo(
  prof.map(([s, y]) => (axis === "x" ? V(s, y, 0) : V(0, y, s))), band / 2, () => (axis === "x" ? Z : X),
);

// 一片缎带环（蝴蝶结的“耳”）：水滴形环路上带一点鼓起，缎带平摊在环平面内，再放大、抬升、转向、后仰
function earGeometry(band, { az, scale, up, tilt }) {
  const P = [[.035, .03, 0], [.13, .2, .035], [.3, .27, .03], [.43, .15, 0], [.36, .03, -.025], [.18, -.01, -.02], [.035, 0, 0]];
  const pts = new THREE.CatmullRomCurve3(P.map(p => V(...p))).getSpacedPoints(64);
  const geo = stripGeo(pts, band * .5, null, { faceAt: () => Z, cols: 5, curl: .35 });
  geo.applyMatrix4(new THREE.Matrix4().makeRotationX(tilt)
    .multiply(new THREE.Matrix4().makeRotationY(az))
    .multiply(new THREE.Matrix4().makeRotationZ(up))
    .multiply(new THREE.Matrix4().makeScale(scale, scale, scale)));
  return geo;
}

// 一条垂落的飘带：平摊在盒盖顶面滑出、翻过前缘垂下（面由朝上转为朝前），末端燕尾。s = ±1 为左右
function tailGeometry(band, s, lidHalf, lidH) {
  const L = lidHalf, H = lidH;
  const P = [[.06, .02, .09], [.2, .045, .3], [.43, .035, .68], [.61, .012, .9], [.73, -.05, 1.05], [.79, -.15, 1.08], [.835, -.27, 1.06]]
    .map(([x, y, z]) => V(x * L * s, y * H / .21, z * L));
  const pts = new THREE.CatmullRomCurve3(P).getSpacedPoints(70);
  return stripGeo(pts, band * .46, null, { faceAt: t => Y.clone().lerp(Z, smoothstep(.46, .62, t)), cols: 5, curl: .14, notch: band * .3 });
}

// 一只礼物盒（底面中心为原点）。返回 { group, lid }：lid 是可单独驱动的盒盖组（合盖时位于 y = h）
export function createGift({ w = 1, h = .72, lidH = .21, over = .055, band = .13, mats }) {
  const group = new THREE.Group(), lid = new THREE.Group();
  const half = w / 2, lidHalf = half + over, r = .035, off = .012;

  const body = new THREE.Mesh(roundedBox(w, h, w, r, { rc: .06, wall: .045 }), mats.box);
  body.position.y = h / 2; group.add(body);
  const floor = new THREE.Mesh(roundedBox(w - .088, .05, w - .088, .012, { rc: .012 }), mats.box);
  floor.position.y = .025; group.add(floor);

  // 缎带：盒身沿两侧绕到底（顶部停在沿口）+ 盒盖整圈，合起来是绕满整盒的十字
  const bodySec = section(half, 0, h, r, off), lidSec = section(lidHalf, 0, lidH, r, off);
  const bodyLoop = [...bodySec.tr, ...bodySec.right, ...bodySec.br, ...bodySec.bottom, ...bodySec.bl, ...bodySec.left, ...bodySec.tl];
  const lidLoop = [...lidSec.tl, ...lidSec.top, ...lidSec.tr, ...lidSec.right, ...lidSec.br, ...lidSec.bottom, ...lidSec.bl, ...lidSec.left];
  const planes = ["x", "z"];
  const bodyRibbon = new THREE.Mesh(mergeGeos(planes.map(a => wrap(bodyLoop, a, band))), mats.ribbon);
  group.add(bodyRibbon);

  const lidMesh = new THREE.Mesh(roundedBox(w + over * 2, lidH, w + over * 2, r, { rc: .06 }), mats.box);
  lidMesh.position.y = lidH / 2; lid.add(lidMesh);

  // 蝴蝶结：左右两片主环 + 靠前两片小环 + 中央结 + 两条飘带，全部合并成一次绘制
  const k = w, bowY = lidH;
  const knot = roundedBox(.13 * k, .11 * k, .15 * k, .035 * k, { rc: .04 * k });
  knot.applyMatrix4(new THREE.Matrix4().makeTranslation(0, bowY + .05 * k, 0));
  const bow = [
    earGeometry(band, { az: 0, scale: k, up: .5, tilt: -.22 }),
    earGeometry(band, { az: Math.PI, scale: k, up: .5, tilt: -.22 }),
    earGeometry(band, { az: .62, scale: k * .74, up: .95, tilt: -.5 }),
    earGeometry(band, { az: Math.PI - .62, scale: k * .74, up: .95, tilt: -.5 }),
    tailGeometry(band, 1, lidHalf, lidH), tailGeometry(band, -1, lidHalf, lidH),
  ].map(g => { g.translate(0, bowY, 0); return g; });
  const lidRibbon = new THREE.Mesh(mergeGeos([...planes.map(a => wrap(lidLoop, a, band)), ...bow, knot]), mats.ribbon);
  lid.add(lidRibbon);

  lid.position.y = h; group.add(lid);
  // 盒身表面标记：入场星芒只往这些面上落（见 entrance.js），光柱、精灵等效果件不算
  for (const m of [body, floor, bodyRibbon, lidMesh, lidRibbon]) m.userData.skin = true;
  return { group, lid, h, lidH };
}

/* ————— 礼物组：主礼物（开场、悬浮开盖、再落回）+ 树下两只小礼物 ————— */

// 礼物布局（世界坐标 xz、盒宽、朝向）。树冠最下几层的枝叶会避开这些占位，见 treeTargets
export const GIFT_LAYOUT = [
  { x: 0, z: .5, size: 1, rot: 0 },
  { x: -1.5, z: .6, size: .62, rot: .42 },
  { x: 1.42, z: .35, size: .5, rot: -.5 },
];

const HOVER = { x: .7, y: 1.08, rz: -.55, rx: .12 };   // 盒盖悬浮姿态（相对合盖位置）
const BACK = [10.3, 12.5];                             // 盒盖落回的时间窗（星尘聚拢、成树之前）

export function createGifts(softTex, pixelRatio = 1) {
  const root = new THREE.Group();
  // 星尘凝形：主礼物的两种材质带“显形”注入，uniform 由入场特效按 T 写入（倒影克隆共用同一组）
  const dissolve = {
    uDissolve: { value: 1 }, uSweep: { value: 10 }, uDissolveY0: { value: 0 }, uDissolveH: { value: 1.25 },
    uGlowColor: { value: new THREE.Color(...TH.dissolveGlow.lin).multiplyScalar(1.6) },
  };
  const heroMats = giftMaterials(PALETTES.rose);
  addDissolve(heroMats.box, dissolve); addDissolve(heroMats.ribbon, dissolve);
  const hero = createGift({ mats: heroMats });
  hero.group.position.set(GIFT_LAYOUT[0].x, 0, GIFT_LAYOUT[0].z);
  root.add(hero.group);

  // 盒内：一汪光 + 点光。盖子一开，光从这里涌出去
  const innerGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: TH.innerGlow.hex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  innerGlow.position.y = .42; innerGlow.scale.set(1.5, 1, 1); hero.group.add(innerGlow);
  const light = new THREE.PointLight(TH.giftLight.hex, 0, 7); light.position.y = .55; hero.group.add(light);
  const bowLight = new THREE.PointLight(TH.bowLight.hex, 0, 5); bowLight.position.set(-.5, 2.1, 1.2); hero.group.add(bowLight);

  // 开盖后的光柱：正对视线处最亮、越往上越淡
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uOp: { value: 0 } },
    vertexShader: `varying vec2 vUv; varying vec3 vN, vV;
      void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uOp; varying vec2 vUv; varying vec3 vN, vV;
      void main(){
        float facing = pow(abs(dot(normalize(vN), normalize(vV))), 1.8);
        float fade = pow(max(1. - vUv.y, 0.), 1.5) * smoothstep(0., .08, vUv.y);   // 底数夹紧：棱上的子像素插值可能略越界，pow 负数会得到 NaN
        gl_FragColor = vec4(vec3(${TH.beam.glsl}) * 1.5, facing * fade * uOp);
      }`,
  });
  const BEAM_H = 3.8;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.25, .2, BEAM_H, 40, 1, true), beamMat);
  beam.position.y = hero.h + BEAM_H / 2; hero.group.add(beam);

  // 光柱里的星尘：从盒口缓缓升起、越往上越散。位置是时间的纯函数（定格 / 跳过后依然正确）
  const SPARKS = 220, sparkSeed = new Float32Array(SPARKS * 4);
  { const rng = createRng(314); for (let i = 0; i < sparkSeed.length; i++) sparkSeed[i] = rng(); }
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
  sparkGeo.setAttribute("aSeed", new THREE.BufferAttribute(sparkSeed, 4));
  const sparkMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uOn: { value: 0 }, uPx: { value: pixelRatio }, uScale: { value: 700 } },
    vertexShader: `
      attribute vec4 aSeed;   // x 方位, y 半径, z 相位, w 升速
      uniform float uTime, uOn, uPx, uScale;
      varying float vA;
      void main(){
        float life = fract(aSeed.z + uTime * (.3 + aSeed.w * .22));
        float ang = aSeed.x * 6.2832 + uTime * (aSeed.w - .5) * .6;
        float rad = (.12 + life * .12) * sqrt(aSeed.y);
        vec4 mv = modelViewMatrix * vec4(cos(ang) * rad, life * ${BEAM_H}, sin(ang) * rad, 1.);
        vA = smoothstep(0., .08, life) * (1. - smoothstep(.5, 1., life)) * (.4 + .6 * aSeed.y) * uOn;
        gl_PointSize = (.035 + aSeed.w * .03) * uScale * uPx / max(-mv.z, .1);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vA;
      void main(){
        float d = length(gl_PointCoord * 2. - 1.);
        float a = pow(max(0., 1. - d), 2.2) * vA;
        if (a < .003) discard;
        gl_FragColor = vec4(vec3(${TH.spark.glsl}) * 1.5, a);
      }`,
  });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.position.y = hero.h; sparks.frustumCulled = false; sparks.renderOrder = 3; hero.group.add(sparks);

  // 盒后柔光 + 地面光晕 + 开盖冲击环
  const sprite = (color, scale) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.scale.set(scale, scale, 1); return s;
  };
  const halo = sprite(TH.halo.hex, 4.8); halo.position.y = .5; hero.group.add(halo);
  const haloCore = sprite(TH.pearl.hex, 2.1); haloCore.position.y = .55; hero.group.add(haloCore);
  // 地面光晕与冲击环以礼物为中心（礼物不在世界原点：光柱必须穿过圆环的圆心）
  const groundGlow = new THREE.Mesh(new THREE.PlaneGeometry(13, 13), new THREE.MeshBasicMaterial({ map: softTex, color: TH.groundGlow.hex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  groundGlow.rotation.x = -Math.PI / 2; groundGlow.position.set(GIFT_LAYOUT[0].x, .012, GIFT_LAYOUT[0].z); root.add(groundGlow);
  const ringWave = new THREE.Mesh(new THREE.RingGeometry(.94, 1, 96), new THREE.MeshBasicMaterial({ color: TH.ringWave.hex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  ringWave.rotation.x = -Math.PI / 2; ringWave.position.set(GIFT_LAYOUT[0].x, .02, GIFT_LAYOUT[0].z); root.add(ringWave);

  // 树下的两只小礼物
  const friends = [
    { ...GIFT_LAYOUT[1], t: 14.5, pal: PALETTES.blush },
    { ...GIFT_LAYOUT[2], t: 14.95, pal: PALETTES.noir },
  ].map(f => {
    const g = createGift({ w: f.size, h: f.size * .7, lidH: f.size * .24, over: f.size * .055, band: f.size * .15, mats: giftMaterials(f.pal) });
    g.group.position.set(f.x, 0, f.z); g.group.rotation.y = f.rot; g.group.scale.setScalar(.001);
    root.add(g.group);
    return { ...f, ...g };
  });

  function update(T) {
    /* 主礼物：星尘凝形入场（见 entrance.js）→ 开盖悬浮 → 落回 */
    // 光效随“凝形”点亮：星尘汇聚途中先透出一点微光（蓄势），撞击闪光后满亮
    const tIn = .16 * smoothstep(.35, ARRIVE, T) + .84 * smoothstep(ARRIVE, ARRIVE + .3, T), tOpen = phaseT(PHASE.open, T);
    // 撞击瞬间被星尘“压”了一下再弹回（阻尼很快，2.2s 前已归零）
    const imp = T - ARRIVE, squash = imp > 0 ? Math.sin(imp * 16) * Math.exp(-imp * 7) * .075 : 0;
    hero.group.scale.set(1 - squash * .5, 1 + squash, 1 - squash * .5);

    // 开盖量：开盖进度 × (1 - 落盖进度)。开、落都用同一条 S 形曲线，
    // 所以盒盖的位置、旋转、灯光和透明度在 2.4s 起步与 12.5s 收尾处都是连续的。
    // 垂直位移和水平/旋转共用 openP（不再用 easeOutBack），盒盖不会先冲过头再弹回。
    const openP = easeInOutCubic(tOpen) * (1 - easeInOutCubic(clamp01((T - BACK[0]) / (BACK[1] - BACK[0]))));
    const k = openP;
    hero.lid.position.set(HOVER.x * k, hero.h + HOVER.y * k + Math.sin(T * 1.9) * .05 * k, 0);
    hero.lid.rotation.set(HOVER.rx * k + Math.sin(T * 1.3) * .03 * k, 0, HOVER.rz * k + Math.sin(T * 1.1) * .04 * k);
    const settle = T - BACK[1];   // 落回后余震一下（12.5s 处从 0 起振，不产生跳变）
    if (settle > 0) hero.lid.rotation.z += Math.sin(settle * 16) * .04 * Math.exp(-settle * 5);

    // 所有光效都在“合盖值”和“开盖值”之间按 openP 连续插值，不再按阶段布尔切换。
    const lightClosed = 1.1 + Math.sin(T * 2.6) * .25;
    const lightOpen = 3.2 + Math.sin(T * 3.1) * .8;
    light.intensity = tIn * (lightClosed + (lightOpen - lightClosed) * openP);
    bowLight.intensity = 1.3 * tIn * (1 - .55 * openP);
    innerGlow.material.opacity = .42 * openP;
    innerGlow.scale.set(1.5 + Math.sin(T * 5) * .06, 1, 1);

    // 光柱：开盖时升起，星尘爆散后收束（clamp01 让 2.4s 之前严格为 0，避免负值）
    const beamOn = clamp01((T - PHASE.open.start) / .9) * (1 - clamp01((T - PHASE.scatter.start + .3) / 1));
    beamMat.uniforms.uOp.value = beamOn * (.1 + Math.sin(T * 4) * .02);
    sparks.visible = beamOn > 0;
    sparkMat.uniforms.uTime.value = T; sparkMat.uniforms.uOn.value = beamOn;

    const nearFade = T < PHASE.spiral.start ? 1 : 1 - .82 * easeInOutSine(phaseT(PHASE.spiral, T));
    const breathe = Math.sin(T * 2.6);
    const haloPre = .2 + breathe * .04, haloPost = .26 + Math.sin(T * 2.4) * .04;
    const corePre = .26 + breathe * .05, corePost = .3;
    const groundPre = .2 + breathe * .035, groundPost = .27 + Math.sin(T * 2.2) * .035;
    halo.material.opacity = tIn * (haloPre + (haloPost - haloPre) * openP) * nearFade;
    haloCore.material.opacity = tIn * (corePre + (corePost - corePre) * openP) * nearFade;
    groundGlow.material.opacity = tIn * (groundPre + (groundPost - groundPre) * openP) * (1 + .2 * openP) * (T < PHASE.spiral.start ? 1 : nearFade);
    ringWave.scale.setScalar(.4 + easeInOutCubic(tOpen) * 4.2);
    ringWave.material.opacity = smoothstep(0, .06, tOpen) * Math.pow(1 - tOpen, 1.6) * .3;

    for (const f of friends) f.group.scale.setScalar(Math.max(easeOutBack(clamp01((T - f.t) / .7)), .001));
  }

  // 供自动化测试逐帧检查时间线连续性：只读当前场景数值，不改变状态。
  function probe() {
    return {
      h: hero.h,
      lidX: hero.lid.position.x, lidY: hero.lid.position.y, lidZ: hero.lid.position.z,
      lidRX: hero.lid.rotation.x, lidRY: hero.lid.rotation.y, lidRZ: hero.lid.rotation.z,
      light: light.intensity, bowLight: bowLight.intensity,
      innerGlow: innerGlow.material.opacity,
      halo: halo.material.opacity, haloCore: haloCore.material.opacity,
      groundGlow: groundGlow.material.opacity,
      ring: ringWave.material.opacity, ringScale: ringWave.scale.x,
      beam: beamMat.uniforms.uOp.value, sparks: sparkMat.uniforms.uOn.value,
      giftScale: hero.group.scale.x,
    };
  }
  return { group: root, hero, dissolve, update, probe };
}
