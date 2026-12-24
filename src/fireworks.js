// 烟花：夜空里陆续绽放的烟花 —— 金色垂柳、玫瑰牡丹、暖白光环；树尖爱心成形时升起第一发，绽成一颗爱心。
// 每一发都是主时钟 T 的解析函数：升空 → 绽放（带空气阻力的径向飞行 + 重力下坠 + 闪烁熄灭），定格 / 跳过 / 重播一致。
// 绽放点按版面定位：在取景框的空白天空里选点（避开代码面板、祝福文字与树冠），再投影到树后的景深上。

import * as THREE from "three";
import { createRng, quadGeometry, GLSL_BILLBOARD, GLSL_STAR, GLSL_STREAK_FRAG } from "./lib.js";
import { PHASE } from "./timeline.js";
import { TH } from "./theme.js";

const TAU = Math.PI * 2;
const RISE = 1.05;   // 升空时长（秒）
const GAP = 1.75;    // 终章里相邻两发的间隔
const DEPTH = 24;    // 绽放点离镜头的距离（树在 14–15，烟花开在树后）

// 花型：n 星火数 / drag 空气阻力 / gravity 重力 / life 寿命 / speed 初速 / twinkle 熄灭前的爆闪程度
const PATTERNS = {
  heart:  { n: 360, drag: 2.6, gravity: .7,  life: 2.4, speed: 2.5, twinkle: .25 },
  willow: { n: 640, drag: 1.1, gravity: 2.3, life: 3.4, speed: 4.6, twinkle: .9 },
  peony:  { n: 500, drag: 2.5, gravity: 1.8, life: 2.7, speed: 4.3, twinkle: .45 },
  ring:   { n: 420, drag: 2.4, gravity: 1.4, life: 2.5, speed: 4.0, twinkle: .35 },
};
// 八个槽位轮转：主色爱心 / 金柳 / 主色牡丹，再配冰蓝牡丹、暖白光环、薄荷垂柳、琥珀牡丹、紫藤垂柳
//（鲜活的多色烟花轮换，思路与上游 FIRE_COLS 一致；爱心牡丹两槽保留主题角色色，与树色呼应）
const SLOTS = [
  { pattern: "heart",  a: TH.fwHeartA.lin, b: TH.fwHeartB.lin },   // 主色爱心
  { pattern: "willow", a: [1, .74, .34], b: [1, .92, .66] },   // 金色垂柳
  { pattern: "peony",  a: TH.fwRoseA.lin, b: TH.fwRoseB.lin },    // 主色牡丹
  { pattern: "peony",  a: [.55, .86, 1.00], b: [.80, .95, 1.00] },   // 冰蓝牡丹
  { pattern: "ring",   a: [1, .95, .86], b: [1, .80, .70] },   // 暖白光环
  { pattern: "willow", a: [.62, 1.00, .82], b: [.90, 1.00, .94] },   // 薄荷垂柳
  { pattern: "peony",  a: [1, .70, .44], b: [1, .88, .70] },   // 琥珀牡丹
  { pattern: "willow", a: [.86, .70, 1.00], b: [.95, .85, 1.00] },   // 紫藤垂柳
];

// 版面锚点与相对大小。横屏：两侧的天空（爱心烟花在树尖左侧、礼花避开树冠背后），左侧代码面板与右侧祝福文字处不放；
// 竖屏 / 方形取景框：树的两侧与树尖旁。
// u / v 是取景框内的归一化坐标（左上为原点）；带 world 的锚点先把这个世界坐标投到屏幕上、再沿这条视线推到树后，
// 所以“爱心旁”“树冠背后”在任何版面下都对得上
function anchorTables(refs) {
  // 爱心烟花贴着树尖反而被树冠的亮度吞掉：横屏挪到树尖左上的天空里，竖屏小幅左移
  const heartSide = d => new THREE.Vector3(refs.heart.x + d, refs.heart.y + .55, refs.heart.z);
  return {
    WIDE: [{ world: heartSide(-3.6), s: .7 }, { u: .85, v: .10, s: .9 }, { u: .945, v: .10, s: .55 }, { world: refs.crown, s: .88 }, { u: .78, v: .08, s: .5 }],
    TALL: [{ world: heartSide(-1.3), s: .58 }, { u: .16, v: .44, s: 1.0 }, { u: .84, v: .41, s: 1.0 }, { world: refs.crown, s: .88 }, { u: .79, v: .12, s: .55 }],
  };
}

// 螺旋阶段的几发远景小烟花：给中段添一点浪漫，不抢戏（burst 绽放时刻，anchor 锚点序号）
const DISTANT = [{ slot: 4, burst: 5.4, anchor: 1 }, { slot: 5, burst: 7.1, anchor: 3 }, { slot: 4, burst: 8.6, anchor: 4 }];

// 各花型允许的锚点：树尖旁（0）只留给爱心烟花，别的花型开在那里会把树尖的爱心盖住；
// 垂柳的光雨会往下落一大片，横屏只开在树冠背后（右上角下方就是祝福文字），竖屏开在树两侧和背后
const ALLOWED = {
  WIDE: { heart: [0], willow: [3], peony: [1, 2, 4], ring: [1, 2, 4, 0] },
  TALL: { heart: [0, 4], willow: [1, 2, 3], peony: [1, 2, 3, 4], ring: [1, 2, 3, 0] },
};

const VERT = `
  attribute vec2 aCorner; attribute vec3 aDir; attribute vec4 aSeed; attribute float aKind;
  uniform float uTime, uPx, uScale, uPower, uRise, uBurst, uSpeed, uDrag, uGravity, uLife, uTwinkle;
  uniform vec3 uOrigin, uBase, uColorA, uColorB; uniform mat3 uBasis; uniform vec2 uViewport;
  varying vec2 vUv; varying float vStretch, vA, vPx, vSeed; varying vec3 vColor;
`;
const VERT_BODY = `
  // 升空：减速上升，带一点摇摆
  vec3 rocket(float tau) {
    float u = clamp(tau / ${RISE.toFixed(2)}, 0., 1.);
    vec3 p = mix(uBase, uOrigin, 1. - pow(1. - u, 1.8));
    p.x += sin(u * 7. + aSeed.x * 6.28) * .14 * u;
    return p;
  }
  // 绽放：带空气阻力的径向飞行 + 重力下坠。闭式解，任意时刻可直接求值。
  // 时间带 .09s 的“提前量”：火花从一个小圆盘起爆而不是聚在一个点上 —— 起爆瞬间不会
  // 在 1/4 分辨率的泛光缓冲里缩成几个像素、再被放大成方块
  vec3 travel(float age) {
    float s = (1. - exp(-uDrag * (age + .09))) / uDrag;
    vec3 p = uOrigin + (uBasis * aDir) * (uSpeed * aSeed.z * s);
    p.y -= uGravity / uDrag * max(age - s, 0.);
    return p;
  }
  void main(){
    float age = uTime - uBurst;
    float head = step(1.5, aKind);   // 亮蕊头：每条花瓣最外端的白色亮珠
    vec3 p, pTail; float on = 1.;
    if (aKind > .5 && aKind < 1.5) {          // 升空尾焰：跟着烟花弹往上窜、依次熄灭的小星火
      float tau = uTime - uRise - aSeed.x * .12;
      p = rocket(tau); pTail = rocket(max(tau - .1, 0.));
      on = tau > 0. && tau < ${RISE.toFixed(2)} ? 1. : 0.;
    } else {
      p = travel(max(age, 0.)); pTail = travel(max(age - .07, 0.));
      on = age >= 0. && age <= uLife ? 1. : 0.;
    }
    vec4 mv = modelViewMatrix * vec4(p, 1.);
    vec4 ch = projectionMatrix * mv, ct = projectionMatrix * modelViewMatrix * vec4(pTail, 1.);
    vUv = vec2(0.); vStretch = 0.; vA = 0.; vPx = 1.; vSeed = fract(aSeed.x * 7.31);
    if (on < .5 || ch.w <= .001 || ct.w <= .001) { gl_Position = vec4(2., 2., 2., 1.); return; }
    float size = min(aSeed.y * uScale * uPx / max(-mv.z, .1), 30. * uPx);
    size *= 1. + head * .45;
    float tw = .6 + .4 * sin(age * (14. + aSeed.x * 18.) + aSeed.x * 40.);
    float strobe = mix(1., step(.3, fract(age * 6. + aSeed.x * 9.)), uTwinkle * smoothstep(.25, .8, age / uLife));
    vA = uPower * (aKind > .5 && aKind < 1.5 ? (.5 + .5 * tw) : smoothstep(0., .04, age) * (1. - smoothstep(.5 * uLife, uLife, age)) * (tw + head * .5) * strobe);
    vColor = mix(mix(uColorA, uColorB, fract(aSeed.w * 3.7)), vec3(1., .98, .92), .62 * head);
    vPx = 1. / size;
    gl_Position = stretchQuad(ch, ct, aCorner, size * .5, .85, uViewport);
  }`;

const FRAG = GLSL_STAR + GLSL_STREAK_FRAG + `
  varying vec2 vUv; varying float vStretch, vA, vPx, vSeed; varying vec3 vColor;
  void main(){
    float a = streakShape(vUv, vStretch, vSeed * 6.28, vPx) * vA;
    if (a < .003) discard;
    gl_FragColor = vec4(vColor * 2.0, a);
  }`;

// 星火发射结构（移植自上游 burstFirework 的「金角菊花串珠」）：
// 球面按黄金角均布 ~n/7 条放射「花瓣」，每条 6 颗不同初速的串珠拉出虚线光轨 + 一颗白色亮蕊头，
// 余量做内层随机填充；爱心保持双圈轮廓（外圈清晰、内圈呼应），光环用同径串珠点成虚线圆。
// 返回 { dir, seed, kind }：kind 0 星火 / 2 亮蕊头（升空尾焰另算）
function emitStars(pattern, n, rng) {
  const dir = new Float32Array(n * 3), seed = new Float32Array(n * 4), kind = new Float32Array(n);
  const GOLDEN = 2.39996323, BEADS = 6;
  let i = 0;
  const put = (x, y, z, spd, size, k) => {
    if (i >= n) return;
    const l = Math.hypot(x, y, z) || 1;
    dir.set([x / l, y / l, z / l], i * 3);
    seed.set([rng(), size, spd, rng()], i * 4);
    kind[i] = k;
    i++;
  };
  if (pattern === "heart") {
    const heartAt = t => [16 * Math.pow(Math.sin(t), 3) / 17,
      (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17];
    const nc = Math.max(24, Math.round(n * .55));
    for (let r = 0; r < nc; r++) {   // 外圈轮廓（清晰）+ 内圈（呼应）
      const t = r / nc * TAU, [hx, hy] = heartAt(t);
      put(hx, hy, rng.gauss() * .03, rng.range(.94, 1.04), rng.range(.085, .12), 0);
      if (i >= n) break;
      put(hx * .62, hy * .62, rng.gauss() * .03, rng.range(.56, .64), rng.range(.06, .095), 0);
    }
    while (i < n) {   // 余量向内填实
      const t = rng() * TAU, fill = .3 + Math.sqrt(rng()) * .68, [hx, hy] = heartAt(t);
      put(hx * fill, hy * fill, rng.gauss() * .04, rng.range(.4, .8), rng.range(.055, .09), 0);
    }
  } else {
    const rays = Math.max(14, Math.min(42, Math.round(n / 7)));
    const per = rays * (BEADS + 1);
    const flatY = pattern === "willow" ? .75 : .96, flatZ = pattern === "willow" ? .62 : .62;
    for (let r = 0; r < rays; r++) {
      const u = 1 - 2 * (r + .5) / rays, s = Math.sqrt(Math.max(1 - u * u, 0));
      const th = r * GOLDEN;
      const dx = Math.cos(th) * s * 1.08, dy = u * .96 * (pattern === "ring" ? 1 : flatY), dz = Math.sin(th) * s * flatZ;
      const base = rng.range(.9, 1.1);
      for (let j = 0; j < BEADS; j++) {   // 串珠：同一条花瓣上初速从内到外，拉出虚线光轨
        const f = .34 + .66 * (j / (BEADS - 1));
        put(dx, dy, dz, f * base, rng.range(.07, .125) * (.8 + .3 * j / BEADS), 0);
        if (i >= n) break;
      }
      put(dx, dy, dz, 1.02, rng.range(.13, .17), 2);   // 白色亮蕊头
    }
    while (i < n) {   // 内层填充：慢速随机球，撑出花的体积
      const zc = rng() * 2 - 1, ph = rng() * TAU, rc = Math.sqrt(Math.max(1 - zc * zc, 0));
      const sp = .42 * (.6 + .6 * rng());
      put(rc * Math.cos(ph), rc * Math.sin(ph) * flatY, zc * flatZ, sp, rng.range(.06, .1), 0);
    }
  }
  return { dir, seed, kind };
}

// tier：粒量档位；refs：树尖爱心与树冠中段的世界坐标（定位用）；place：(锚点, 景深, 时刻, 位置出参, 基向量出参) → 世界坐标
//（见 main.js 的 frameToWorld）；layout：() => { aspect 取景框宽高比, key 版面版本号 }，版面变化时重新定位；
// camera + interactive：终章解锁后点屏幕放烟花的互动槽位（见 spawn）
export function createFireworks({ tier = 1, pixelRatio = 1, softTex = null, refs, place, layout, camera = null, interactive = 0, sfx = {} }) {
  const group = new THREE.Group(), rng = createRng(1204), tables = anchorTables(refs);
  // 每个槽位一种花型、一套固定几何；排片烟花与点击烟花共用同一套构建
  const buildShell = def => {
    const pat = PATTERNS[def.pattern], n = Math.round(pat.n * tier), tail = Math.round(26 * Math.max(tier, .5)), total = n + tail;
    const stars = emitStars(def.pattern, n, rng);
    const dir = new Float32Array(total * 3); dir.set(stars.dir);
    const seed = new Float32Array(total * 4); seed.set(stars.seed);
    const kind = new Float32Array(total); kind.set(stars.kind);
    // aSeed：x 相位 / y 尺寸 / z 初速系数（串珠占比）/ w 色相；尾部是升空尾焰的小星火
    for (let i = n; i < total; i++) { seed.set([rng(), rng.range(.05, .09), 1, rng()], i * 4); kind[i] = 1; }
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 }, uPx: { value: pixelRatio }, uScale: { value: 700 }, uPower: { value: 0 }, uViewport: { value: new THREE.Vector2(1, 1) },
        uRise: { value: -1e3 }, uBurst: { value: -1e3 }, uSpeed: { value: pat.speed }, uDrag: { value: pat.drag }, uGravity: { value: pat.gravity },
        uLife: { value: pat.life }, uTwinkle: { value: pat.twinkle },
        uOrigin: { value: new THREE.Vector3() }, uBase: { value: new THREE.Vector3() }, uBasis: { value: new THREE.Matrix3() },
        uColorA: { value: new THREE.Color(...def.a) }, uColorB: { value: new THREE.Color(...def.b) },
      },
      vertexShader: VERT + GLSL_BILLBOARD + VERT_BODY, fragmentShader: FRAG,
    });
    const mesh = new THREE.Mesh(quadGeometry(total, { position: [3, new Float32Array(total * 3)], aDir: [3, dir], aSeed: [4, seed], aKind: [1, kind] }), mat);
    mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 1;
    group.add(mesh);
    // 绽放瞬间的一团柔光
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softTex, color: new THREE.Color(...def.a).lerp(new THREE.Color(1, 1, 1), .55), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    flash.visible = false; group.add(flash);
    return { pattern: def.pattern, pat, mat, mesh, flash, resolved: new Map(), layoutKey: "", ev: null };
  };
  const slots = SLOTS.map(buildShell);

  /* —— 互动烟花：点屏幕，在那里升空并炸开（终章解锁后可用，指针接线在 main.js）—— */
  const TAP_DEFS = [SLOTS[2], SLOTS[1], SLOTS[3]];   // 牡丹 / 垂柳 / 光环轮换（爱心留给树尖的第一发）
  const TAP_DEPTH = 26;                              // 爆点沿视线离镜头的距离（烟花与树之间的景深）
  const TAP_RISE = .8;                               // 点击烟花升空更快：等 .8s 就炸
  const tapSlots = interactive > 0 ? TAP_DEFS.map(buildShell) : [];
  let tapCursor = 0, tapTotal = 0, lastTap = null, now = 0;   // now：update 写回的主时钟，供 spawn 记时刻
  const raycaster = new THREE.Raycaster(), tapPoint = new THREE.Vector3();
  const tapAxis = q => ({ right: new THREE.Vector3(1, 0, 0).applyQuaternion(q), up: new THREE.Vector3(0, 1, 0).applyQuaternion(q), fwd: new THREE.Vector3(0, 0, -1).applyQuaternion(q) });
  function spawn(nx, ny) {
    if (!tapSlots.length || !camera) return null;
    const s = tapSlots[tapCursor++ % tapSlots.length];
    raycaster.setFromCamera({ x: nx, y: ny }, camera);
    raycaster.ray.at(TAP_DEPTH, tapPoint);
    tapPoint.y = Math.min(Math.max(tapPoint.y, 4.6), 15.5);   // 留在天空里：不没进树冠，也不飘出画面
    const { right, up, fwd } = tapAxis(camera.quaternion);
    s.ev = {
      launch: now, burst: now + TAP_RISE, origin: tapPoint.clone(), scale: 1.12,
      base: new THREE.Vector3(tapPoint.x, Math.max(tapPoint.y - 4.4, .3), tapPoint.z),
      basis: new THREE.Matrix3().set(right.x, up.x, fwd.x, right.y, up.y, fwd.y, right.z, up.z, fwd.z),
    };
    tapTotal++;
    lastTap = s.ev.origin.clone();
    return lastTap;
  }
  function updateTaps(T) {
    for (const s of tapSlots) {
      const ev = s.ev;
      s.mesh.visible = s.flash.visible = !!ev;
      if (!ev) continue;
      if (T < ev.launch || T > ev.burst + s.pat.life + .3) { s.ev = null; continue; }   // 重播回退：旧的一泼直接作废
      const u = s.mat.uniforms, age = T - ev.burst;
      u.uTime.value = T; u.uPower.value = 1; u.uRise.value = ev.launch; u.uBurst.value = ev.burst;
      u.uSpeed.value = s.pat.speed * ev.scale;
      u.uOrigin.value.copy(ev.origin); u.uBase.value.copy(ev.base); u.uBasis.value.copy(ev.basis);
      if (s.fired !== ev.launch && T >= ev.launch) { s.fired = ev.launch; if (T < ev.burst + .1) sfx.whistle && sfx.whistle(); }   // 升空哨声
      if (s.boomed !== ev.burst && T >= ev.burst) { s.boomed = ev.burst; if (T < ev.burst + .2) sfx.boom && sfx.boom(); }   // 绽放闷响
      if (age >= 0 && age < .5) {
        s.flash.position.copy(ev.origin);
        s.flash.scale.setScalar(3.4 * ev.scale + age * 8);
        s.flash.material.opacity = Math.pow(1 - age / .5, 2) * .32;
      } else s.flash.visible = false;
    }
  }

  const pos = new THREE.Vector3(), basis = { right: new THREE.Vector3(), up: new THREE.Vector3(), fwd: new THREE.Vector3() };

  function update(T) {
    now = T;
    const lay = layout(), wide = lay.aspect >= 1.2, table = wide ? tables.WIDE : tables.TALL, allowed = wide ? ALLOWED.WIDE : ALLOWED.TALL;
    for (let j = 0; j < slots.length; j++) {
      const s = slots[j]; let ev = null;
      if (s.layoutKey !== lay.key) { s.resolved.clear(); s.layoutKey = lay.key; }
      for (const d of DISTANT) {
        if (d.slot === j && T >= d.burst - RISE - .05 && T <= d.burst + s.pat.life + .1) ev = { launch: d.burst - RISE, burst: d.burst, anchor: d.anchor, depth: DEPTH + 11, scale: .5 };
      }
      // 终章：爱心成形时升起第一发，之后每个槽位每「槽数 × 间隔」秒一发
      const t0 = PHASE.heart.start + .75 + j * GAP, period = SLOTS.length * GAP, m = Math.floor((T - t0) / period);
      if (m >= 0 && T <= t0 + m * period + RISE + s.pat.life + .1) {
        const list = allowed[s.pattern];
        let k = list[(j * 2 + m * 3 + (j * 7 + m * 13) % 5) % list.length];
        if (j === 0 && m === 0) k = 0;                                   // 第一发固定在树尖旁
        ev = { launch: t0 + m * period, burst: t0 + m * period + RISE, anchor: k, depth: DEPTH, scale: 1 };
      }
      s.mesh.visible = s.flash.visible = !!ev;
      if (!ev) continue;
      // 绽放点只算一次并缓存：用编排镜头在绽放时刻的位姿定位，之后镜头怎么走（包括观众解锁后的环绕）都不变
      const an = table[ev.anchor], key = ev.launch + "|" + ev.anchor;
      let r = s.resolved.get(key);
      if (!r) {
        if (s.resolved.size > 16) s.resolved.clear();
        place(an, ev.depth, ev.burst, pos, basis);
        r = {
          origin: pos.clone(), base: new THREE.Vector3(pos.x, .25, pos.z), scale: an.s * ev.scale,
          basis: new THREE.Matrix3().set(basis.right.x, basis.up.x, basis.fwd.x, basis.right.y, basis.up.y, basis.fwd.y, basis.right.z, basis.up.z, basis.fwd.z),
        };
        s.resolved.set(key, r);
      }
      const u = s.mat.uniforms, age = T - ev.burst;
      u.uTime.value = T; u.uPower.value = 1; u.uRise.value = ev.launch; u.uBurst.value = ev.burst;
      u.uSpeed.value = s.pat.speed * r.scale;
      u.uOrigin.value.copy(r.origin); u.uBase.value.copy(r.base); u.uBasis.value.copy(r.basis);
      if (s.fired !== ev.launch && T >= ev.launch) { s.fired = ev.launch; if (T < ev.burst + .1) sfx.whistle && sfx.whistle(); }
      if (s.boomed !== ev.burst && T >= ev.burst) { s.boomed = ev.burst; if (T < ev.burst + .2) sfx.boom && sfx.boom(); }
      // 绽放柔光：起爆就足够大（小而亮的闪光会在 1/4 分辨率的泛光里缩成一个方块），半秒内散开、熄灭
      if (age >= 0 && age < .5) {
        s.flash.position.copy(r.origin);
        s.flash.scale.setScalar(3.4 * r.scale + age * 8);
        s.flash.material.opacity = Math.pow(1 - age / .5, 2) * .32;
      } else s.flash.visible = false;
    }
    updateTaps(T);
  }
  update(0);
  return {
    group, update, spawn: tapSlots.length ? spawn : null,
    tapsInfo: tapSlots.length ? () => ({ active: tapSlots.filter(s => s.ev).length, total: tapTotal, last: lastTap && lastTap.clone() }) : null,
    count: slots.concat(tapSlots).reduce((sum, s) => sum + s.mesh.geometry.attributes.aKind.count / 4, 0),
  };
}
