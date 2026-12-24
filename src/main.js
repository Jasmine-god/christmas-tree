import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createPost } from "./post.js";
import {
  clamp01, phaseT, easeOutCubic, easeOutQuint, easeInOutCubic, easeInOutSine, smoothstep,
  createRng, glowTexture, flareTexture, studioEnv, trailStrip, streakTexture, GLSL_STAR,
} from "./lib.js";
import { PHASE, SHOW_END, UNLOCK_AT, REPLAY_AT } from "./timeline.js";
import { createEditor, createMessage, createPalette, createIntro, createDateChip } from "./ui.js";
import { createLetter } from "./letter.js";
import { createClip } from "./clip.js";
import { personal } from "./personal.js";
import { recommendTheme } from "./calendar.js";
import { theme, TH, THEMES, createTheme, applyCssTheme, themeUrl } from "./theme.js";
import { createMusic } from "./music.js";
import { createGifts, GIFT_LAYOUT } from "./gift.js";
import { createEntrance, ARRIVE } from "./entrance.js";
import { createVortex } from "./vortex.js";
import { createAmbience } from "./ambience.js";
import { createFireworks } from "./fireworks.js";
import { treeTargets, needleMaterial, createTree } from "./tree.js";
import { createRibbon } from "./ribbon.js";
import { createHeart } from "./heart.js";
import { createSnow, createDust } from "./snow.js";
import { createTown } from "./town.js";
import { createBackdrop, createMirror } from "./stage.js";
import { createPhotoOrbit } from "./orbit.js";
import { PHOTOS } from "./photos.js";

/* ————— 基础 ————— */

const canvas = document.querySelector("#scene");
const loading = document.querySelector("#loading");
const skipBtn = document.querySelector("#skipButton");
const replayBtn = document.querySelector("#replayButton");
const musicBtn = document.querySelector("#musicButton");
const letterBtn = document.querySelector("#letterButton");
const shareBtn = document.querySelector("#shareButton");
const clipBtn = document.querySelector("#clipButton");
const scatterBtn = document.querySelector("#scatterButton");
const menuBtn = document.querySelector("#menuButton");
const actionsEl = document.querySelector(".actions");

const TREE = { y0: 0.55, h: 7.1, r: 2.45, z: -0.25 };   // 树冠底部高度、树高、底半径、树轴
const GIFT_TOP = new THREE.Vector3(GIFT_LAYOUT[0].x, 1.1, GIFT_LAYOUT[0].z);   // 主礼物盒口（树干前方）
const HEART_Y = TREE.y0 + TREE.h + 0.72;

const qs = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
const glInfo = renderer.getContext().getExtension("WEBGL_debug_renderer_info");
const gpuName = glInfo ? String(renderer.getContext().getParameter(glInfo.UNMASKED_RENDERER_WEBGL)) : "";
const softwareGPU = /swiftshader|llvmpipe|software|basic render/i.test(gpuName);
// 规模档位：桌面 GPU 全量；软件渲染 / 小屏（手机）减量。树形由固定种子决定，减量后不变。
// 调试参数 ?hq / ?lq 可强制档位（?hq 同时按 1 倍像素比出图，便于在软件渲染下看全量画面）
const lowEnd = qs.has("hq") ? false : qs.has("lq") ? true : softwareGPU || Math.min(innerWidth, innerHeight) < 700;
const COUNT = lowEnd ? 15000 : 54000, BULBS = lowEnd ? 28 : 84;
// 软件渲染没有 GPU 可用：降低内部分辨率换帧率（画面略糊，但不会卡成幻灯片）
renderer.setPixelRatio(softwareGPU && !qs.has("hq") ? .5 : Math.min(devicePixelRatio, 1.75));
const px = renderer.getPixelRatio();
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x010103);
scene.environment = studioEnv(renderer); // 程序化影棚环境：漆面 / 缎面 / 金属的高光来源
scene.environmentIntensity = .6;

const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 200);
camera.position.set(0, 1.35, 7.8);
scene.add(camera);

// 后期管线：HDR 场景 → 双层泛光 → 镜头光斑 / 光束 → ACES + 调色输出（见 post.js）
const post = createPost(renderer, scene, camera, { lowEnd, msaa: !lowEnd && !qs.has("nomsaa") });
const { bloom } = post;

const controls = new OrbitControls(camera, renderer.domElement);
controls.enabled = false;
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.minDistance = 6;
controls.maxDistance = 30;
controls.maxPolarAngle = 1.62;
controls.minPolarAngle = 0.15;
controls.autoRotateSpeed = 0.45;

/* 三点光：暖主光（左前上）+ 主色轮廓光（右后）+ 低强度环境，负责礼物盒 / 彩球 / 树干等实体 */
const keyLight = new THREE.DirectionalLight(TH.keyLight.hex, 1.5); keyLight.position.set(-3, 6, 8); scene.add(keyLight);
const rimLight = new THREE.DirectionalLight(TH.rimLight.hex, .9); rimLight.position.set(4, 5, -6); scene.add(rimLight);
scene.add(new THREE.HemisphereLight(TH.hemiSky.hex, TH.hemiGround.hex, .3));

/* ————— 舞台：背景与地面倒影 ————— */

const backdrop = createBackdrop(camera);
const frame = document.querySelector(".scene-frame");
const frameSize = new THREE.Vector2();
let layoutKey = 0;   // 取景框每变一次加一：按版面定位的烟花据此重新定位
function frameScene() {
  // 布局为主体留出左侧或上方的取景区域，雪花和背景仍覆盖整个视口。
  // 只调整投影，旋转屏幕时保留用户已操作的轨道相机姿态。
  const { width, height } = frame.getBoundingClientRect();
  if (!width || !height) return;
  camera.zoom = Math.min(1, width / height / .85);
  camera.setViewOffset(width, height, 0, 0, innerWidth, innerHeight);
  frameSize.set(width, height); layoutKey++;
  backdrop.resize(innerWidth / innerHeight);
  // gl_PointSize 不受投影矩阵缩放，小视口需同步缩小粒子，避免叠加过曝。
  const scale = Math.min(700, height * camera.zoom);
  scene.traverse(obj => {
    if (obj.material?.uniforms?.uScale) obj.material.uniforms.uScale.value = scale;
  });
}
// 面向镜头的拉丝四边形按画布的设备像素尺寸换算方向与长度
const bufferSize = new THREE.Vector2();
function syncViewport() {
  renderer.getDrawingBufferSize(bufferSize);
  scene.traverse(obj => { if (obj.material?.uniforms?.uViewport) obj.material.uniforms.uViewport.value.copy(bufferSize); });
}
const mirror = createMirror(), useMirror = !lowEnd;   // scale.y = -1 的镜像组：实体被“倒”进地面之下
if (useMirror) scene.add(mirror.group);   // 低端档位（软件渲染 / 小屏）省掉这一倍的绘制

/* ————— 通用贴图与闪光 ————— */

const softTex = glowTexture(), flareTex = flareTexture();

function makeFlash(color) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: softTex, color, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  s.visible = false; scene.add(s); return s;
}
const flashGift = makeFlash(TH.flashGift.hex);
const flashBurst = makeFlash(TH.flashBurst.hex);
const flashHeart = makeFlash(TH.flashHeart.hex);
function flashAt(sprite, t, peak, pos, alpha = 0.9) {
  sprite.visible = t > 0 && t < 1;
  if (!sprite.visible) return;
  sprite.position.copy(pos);
  const s = 0.4 + easeOutCubic(t) * peak;
  sprite.scale.set(s, s, 1);
  // 保留原来的节奏（前 15% 起亮、之后衰减），但两端用 smoothstep 过渡，
  // 去掉 15% 处的折角和首尾的硬切，也避免几个高光在同一帧叠到峰值。
  sprite.material.opacity = smoothstep(0, .15, t) * (1 - smoothstep(.15, 1, t)) * alpha;
}

/* ————— 礼物盒（含树下的小礼物）————— */

const gifts = createGifts(softTex, px);
scene.add(gifts.group);
mirror.add(gifts.group);

/* ————— 入场：星芒汇聚成礼物（0 → 2.4s，见 entrance.js）————— */

const entrance = createEntrance({ hero: gifts.hero, dissolve: gifts.dissolve, tier: lowEnd ? .35 : 1 });
entrance.assembleMat.uniforms.uPx.value = px;
scene.add(entrance.group);

/* ————— 星光漩涡：地面星河 + 星芒龙卷 + 开盒喷泉（见 vortex.js）————— */

const vortex = createVortex({ axis: TREE, origin: GIFT_TOP, tier: lowEnd ? .35 : 1 });
for (const m of vortex.materials) m.uniforms.uPx.value = px;
scene.add(vortex.group);

/* ————— 终场氛围：树下的烛光、暖光与上浮的光点（见 ambience.js）————— */

const ambience = createAmbience({ axis: TREE, tier: lowEnd ? .45 : 1, pixelRatio: px, softTex });
scene.add(ambience.group);

/* ————— 光之精灵（螺旋飞行的彗星头）————— */

// 彗星组常驻场景：组里的 PointLight 如果随 visible 切换，会在 3.7s 改变灯光数量，
// 迫使所有受光材质重新编译 shader（实测约 1.3s 的卡顿）。常驻 + intensity 0 即可避免。
const comet = new THREE.Group(); scene.add(comet);
const cometCore = new THREE.Sprite(new THREE.SpriteMaterial({ map: flareTex, color: 0xfff4ea, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
const cometHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: TH.cometHalo.hex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
// 横向光条：变形镜头光斑 —— 彗星头是全画面最亮的一点，带出一条细长的水平拉丝（淡淡的，别太“科幻”）
const cometStreak = new THREE.Sprite(new THREE.SpriteMaterial({ map: streakTexture(), color: 0xffd8c6, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
cometStreak.scale.set(4.6, .34, 1);
comet.add(cometCore, cometHalo, cometStreak);
const cometLight = new THREE.PointLight(TH.cometLight.hex, 0, 10);
comet.add(cometLight);
// 全程一条连续螺旋（解析公式，绝无断点）：起步一圈又大又平，随后逐圈收紧、
// 快速爬升 —— 正是“回旋后螺旋上升”的观感；镜头跟随抬头，螺旋清晰可读。
// 最后 14% 半径再收进圆心：彗星头滑到顶部圆环的圆心，而不是停在环上
const SPIRAL = { a0: Math.PI * 1.5, turns: 3.1, r0: 4.3, r1: .8, y0: 1.15, y1: 7.95 };
const COMET_START = PHASE.spiral.start - .05;
function cometPos(s, out) {
  const t = clamp01(s);
  const a = SPIRAL.a0 + easeInOutCubic(t) * SPIRAL.turns * Math.PI * 2;
  const r = (SPIRAL.r0 + (SPIRAL.r1 - SPIRAL.r0) * smoothstep(.16, .7, t)) * (1 - .94 * smoothstep(.86, 1, t));
  const y = SPIRAL.y0 + (SPIRAL.y1 - SPIRAL.y0) * smoothstep(.1, .95, t);
  out.set(Math.cos(a) * r, y, TREE.z + Math.sin(a) * r * .82);
  out.lerp(GIFT_TOP, 1 - smoothstep(0, .09, t)); // 起飞瞬间从礼物口自然拉出
  return out;
}
const END = cometPos(1, new THREE.Vector3()).clone();

// 彗尾光带：白热细芯 / 粉色辉光 / 宽幅柔雾三层共用一条几何，始终朝向镜头，只取决于彗星当前位置
//（纯函数，定格截图也完整）。宽度方向 = 切线 × 视线；两者平行时叉积为零，要退回视空间竖直方向 ——
// 否则 normalize(0) 会产出 NaN，经多重采样缓冲与泛光扩散后污染整幅画面。
const bandGeo = trailStrip(Array.from({ length: 481 }, (_, i) => cometPos(i / 480, new THREE.Vector3())));
const TRAIL_VERT = `
  attribute float aU, aSide; attribute vec3 aTan;
  uniform float uHead, uWidth;
  varying float vA, vSide, vU, vLife;
  void main(){
    float behind = uHead - aU, on = step(0., behind);
    float life = clamp(behind / min(max(uHead, .001), .62), 0., 1.);   // 尾巴朝路径起点渐隐：起点处恰好完全透明，不会露出平头
    vec4 mv = modelViewMatrix * vec4(position, 1.);
    vec3 c = cross(normalMatrix * aTan, mv.xyz);
    vec3 sd = length(c) > 1e-6 ? normalize(c) : vec3(0., 1., 0.);
    float depth = max(-mv.z, .1);
    mv.xyz += sd * aSide * uWidth * (1. + .18 * depth) * pow(1. - life, .55) * on;
    vA = pow(1. - life, 1.3) * on; vSide = aSide; vU = aU; vLife = life;
    gl_Position = projectionMatrix * mv;
  }`;
const TRAIL_FRAG = `
  uniform vec3 uColor; uniform float uAlpha, uTime, uFade, uSharp;
  varying float vA, vSide, vU, vLife;
  void main(){
    float e = max(1. - abs(vSide), 0.);   // 多重采样的子像素点可能落在棱上，插值略越界；pow 的底数必须非负
    float pulse = pow(max(.5 + .5 * sin(vU * 110. - uTime * 16.), 0.), 8.);   // 沿光带流向彗头的能量脉冲
    vec3 col = mix(uColor, vec3(${TH.trailCore.glsl}), (1. - vLife) * .5 + pulse * .5);
    gl_FragColor = vec4(col, (pow(e, uSharp) + pulse * e * .6) * vA * uAlpha * uFade);
  }`;
const trailBandMat = (width, color, alpha, sharp) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  uniforms: {
    uHead: { value: 0 }, uWidth: { value: width }, uColor: { value: new THREE.Color(color) }, uAlpha: { value: alpha },
    uTime: { value: 0 }, uFade: { value: 1 }, uSharp: { value: sharp },
  },
  vertexShader: TRAIL_VERT, fragmentShader: TRAIL_FRAG,
});
const trailMats = [
  trailBandMat(.016, 0xfff6ea, 1, 1.2),   // 暖白细芯（HDR）
  trailBandMat(.05, TH.trailGlow.hex, .45, 2.6),  // 主色辉光
  trailBandMat(.14, TH.trailMist.hex, .1, 3.5),   // 宽幅柔雾
];
trailMats[0].uniforms.uColor.value.multiplyScalar(1.9);
const trailBand = new THREE.Group();
for (const m of trailMats) { const mesh = new THREE.Mesh(bandGeo, m); mesh.frustumCulled = false; trailBand.add(mesh); }
trailBand.visible = false; scene.add(trailBand);

/* ————— 彗尾粒子（出生时刻固定，位置是主时钟 T 的纯函数）————— */

const TRAIL_COUNT = 1600;
const trailPos = new Float32Array(TRAIL_COUNT * 3), trailVel = new Float32Array(TRAIL_COUNT * 3);
const trailBirth = new Float32Array(TRAIL_COUNT), trailSeed = new Float32Array(TRAIL_COUNT), trailSize = new Float32Array(TRAIL_COUNT);
{
  // 出生时刻用固定种子沿螺旋铺开，位置只由出生时刻决定 —— 不再每帧用 Math.random 现生粒子。
  // 因此 ?t= 定格、跳过、重播以及不同帧率下看到的彗尾完全一致。
  const rng = createRng(731), span = PHASE.spiral.end - PHASE.spiral.start, v = new THREE.Vector3();
  for (let i = 0; i < TRAIL_COUNT; i++) {
    const i3 = i * 3;
    const birth = PHASE.spiral.start + (i + rng() * .6) / TRAIL_COUNT * span;
    cometPos(easeInOutCubic(clamp01((birth - PHASE.spiral.start) / span)), v);
    trailPos[i3] = v.x + rng.gauss() * .05;
    trailPos[i3 + 1] = v.y + rng.gauss() * .05;
    trailPos[i3 + 2] = v.z + rng.gauss() * .05;
    trailVel[i3] = rng.gauss() * .4;
    trailVel[i3 + 1] = rng.gauss() * .25 + .05;
    trailVel[i3 + 2] = rng.gauss() * .4;
    trailBirth[i] = birth;
    trailSeed[i] = rng() * 10;
    trailSize[i] = .03 + rng() * .05;
  }
}
const trailGeo = new THREE.BufferGeometry();
trailGeo.setAttribute("position", new THREE.BufferAttribute(trailPos, 3));
trailGeo.setAttribute("aVel", new THREE.BufferAttribute(trailVel, 3));
trailGeo.setAttribute("aBirth", new THREE.BufferAttribute(trailBirth, 1));
trailGeo.setAttribute("aSeed", new THREE.BufferAttribute(trailSeed, 1));
trailGeo.setAttribute("aSize", new THREE.BufferAttribute(trailSize, 1));
const trailMat = new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uPx: { value: px }, uScale: { value: 700 } },
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `
    attribute vec3 aVel; attribute float aBirth; attribute float aSeed; attribute float aSize;
    uniform float uTime, uPx, uScale;
    varying float vA; varying float vSeed; varying float vPx;
    void main(){
      vSeed = aSeed;
      float age = uTime - aBirth;
      float k = clamp(age / 1.45, 0., 1.);
      vA = age < 0. || k >= 1. ? 0. : (1. - k) * (1. - k);   // age < 0：还没出生（定格 / 重播同样正确）
      vec3 p = position + aVel * age;
      p.y -= 0.35 * age * age;
      vec4 mv = modelViewMatrix * vec4(p, 1.);
      gl_PointSize = vA <= 0. ? 0. : min(aSize * uScale * uPx / max(-mv.z, .1) * (0.5 + 0.5 * (1. - k)), 30. * uPx);
      vPx = 1. / max(gl_PointSize, 1.);
      gl_Position = projectionMatrix * mv;
    }`,
  // 星芒形（四道光针）而不是圆点：彗尾是碎掉的星，不是尘
  fragmentShader: GLSL_STAR + `
    varying float vA; varying float vSeed; varying float vPx;
    void main(){
      float a = starShape(gl_PointCoord * 2. - 1., vSeed * 6.283 + vSeed * vSeed * 19., vPx) * vA;
      if (a < .003) discard;
      vec3 col = mix(vec3(${TH.trailStar.glsl}), vec3(1., .96, .92), fract(vSeed * .618));   // 主色与暖白
      gl_FragColor = vec4(col * 1.3, a);
    }`,
});
const trail = new THREE.Points(trailGeo, trailMat);
trail.frustumCulled = false; scene.add(trail);

/* ————— 缎带与灯串（先建：灯泡位置要喂给针叶着色器）————— */

const ribbon = createRibbon({ TREE, pixelRatio: px, bulbs: BULBS });
scene.add(ribbon.group);
mirror.group.add(ribbon.mirror);

/* ————— 圣诞树：树干 + 彩球 ————— */

// 礼物占位盒（含蝴蝶结高度）：树冠最下几层的枝叶不落进去
const giftZones = GIFT_LAYOUT.map(g => ({ x: g.x, z: g.z, half: g.size * .62, top: g.size * 1.42 }));
const targets = treeTargets(COUNT, TREE, { avoid: giftZones });
const tree = createTree(TREE, targets.anchors, targets.segs);
scene.add(tree.group);
mirror.add(tree.group);

/* ————— 星尘主池：爆散 → 聚拢 → 成树（针叶）————— */

const pos = new Float32Array(targets.pos), colArr = targets.col, sizeArr = targets.size, seedArr = targets.seed, delay = targets.delay;
// 爆散目标：三条旋臂的星盘（对数螺旋，越靠外越松散），另有三成散星填空
const disk = new Float32Array(COUNT * 3);
{
  const rng = createRng(88);
  for (let i = 0; i < COUNT; i++) {
    const i3 = i * 3, rr = Math.pow(rng(), .6), dr = 1.4 + rr * 5.6;
    const da = rng() < .7 ? (i % 3) / 3 * Math.PI * 2 + Math.log(1 + rr * 3.2) * 2.1 + rng.gauss() * (1 - rr * .6) * .3 : rng() * Math.PI * 2;
    disk[i3] = Math.cos(da) * dr;
    disk[i3 + 1] = 2.3 + rng() * 1.5 * (1 - rr * .5) + rng.gauss() * .3;
    disk[i3 + 2] = Math.sin(da) * dr * .8;
  }
}

const poolGeo = new THREE.BufferGeometry();
poolGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
poolGeo.setAttribute("aColor", new THREE.BufferAttribute(colArr, 3));
poolGeo.setAttribute("aSize", new THREE.BufferAttribute(sizeArr, 1));
poolGeo.setAttribute("aSeed", new THREE.BufferAttribute(seedArr, 1));
poolGeo.setAttribute("aKind", new THREE.BufferAttribute(targets.kind, 1));
poolGeo.setAttribute("aDir", new THREE.BufferAttribute(targets.dir, 3));
poolGeo.setAttribute("aDelay", new THREE.BufferAttribute(delay, 1));
poolGeo.setAttribute("aDisk", new THREE.BufferAttribute(disk, 3));
poolGeo.setAttribute("aFunnel", new THREE.BufferAttribute(targets.funnel, 3));

const poolMats = [
  needleMaterial({ bulbs: ribbon.light, pixelRatio: px, end: END, treeZ: TREE.z }),
  needleMaterial({ bulbs: ribbon.light, pixelRatio: px, end: END, treeZ: TREE.z, mirror: true }),
];
const pool = new THREE.Points(poolGeo, poolMats[0]);
pool.frustumCulled = false; pool.visible = false; pool.renderOrder = 2;
scene.add(pool);
const poolTwin = new THREE.Points(poolGeo, poolMats[1]);   // 地面倒影
poolTwin.frustumCulled = false; poolTwin.renderOrder = 2;
mirror.addTwin(pool, poolTwin);
// 星散时要随星尘一起隐掉的实心配件：树上的彩球（倒影孪生体各自有实例矩阵，一起收）
const baubleMeshes = [];
tree.group.traverse(o => { if (o.isInstancedMesh) baubleMeshes.push(o); });

/* ————— 树尖爱心 ————— */

const heart = createHeart({ count: lowEnd ? 1500 : 3200, pixelRatio: px, softTex });
heart.group.position.set(0, HEART_Y, TREE.z);
scene.add(heart.group);
mirror.group.add(heart.mirror);   // 倒影孪生体自己跟随爱心的位置 / 摇转 / 心跳

/* 树雾光：两团大半径低透明度的柔光叠在树心，给针叶粒子一层夜雾里的体积感（成树时随树亮起） */
const mistA = makeFlash(TH.treeGlow.hex), mistB = makeFlash(TH.glowEdge.hex);
mistA.position.set(0, 3.1, TREE.z - .2);
mistB.position.set(0, 5.3, TREE.z - .3);
const flashTree = makeFlash(TH.glint.hex);   // 点树回应：一圈金粉在点击处亮起又散开

/* ————— 雪 与 远景星尘 ————— */

const snow = createSnow({ count: lowEnd ? 900 : 1800, pixelRatio: px });
scene.add(snow.points);
const dust = createDust({ pixelRatio: px });
scene.add(dust.points);
// 雪夜小镇：环抱树脚的夜色小屋（成树收尾时淡入，之后常驻；小屋可点亮）
const town = createTown({ tier: lowEnd ? 0.35 : 1, pixelRatio: px, camera });
scene.add(town.group);
// 3D 环绕照片画廊：成树后绕树轴缓缓公转，点击可放大查看原图
const photoOrbit = createPhotoOrbit({ tree: TREE, photos: PHOTOS, renderer });
scene.add(photoOrbit.group);
frameScene();
syncViewport();
new ResizeObserver(frameScene).observe(frame);

/* ————— 镜头编排 ————— */

const CAM_KEYS = [
  // t, px, py, pz, lx, ly, lz
  [0,    0,   1.75, 9.6,   0, 1.05, .5],   // 远远地退后看着星尘汇聚，再缓缓推近
  [1.1,  0,   1.5,  7.9,   0, 1.0,  .5],
  [2.4,  0,   1.5,  6.9,   0, 1.05, 0.5],
  [3.7,  0,   2.4,  8.6,   0, 1.6,  0.1],
  [5.7,  -1.9, 3.4, 10.8,  0, 3.1,  0],   // 左右各带一点弧线，漩涡的旋转才有立体感
  [7.9,  1.7, 4.7, 13.4,  0, 4.4,  0],
  [9.7,  0,   5.1,  13.2,  0, 5.5,  0],
  [11.1, 0,   4.4,  14.6,  0, 3.3, -0.1],
  [12.7, 0,   4.6,  14.6,  0, 3.7,  -0.2],
  [15.9, 0,   4.75, 14.5,  0, 4.25, -0.25],
  [18.5, 1.5, 4.85, 14.1,  0, 4.5,  -0.25],
  [19.7, 1.0, 4.8,  14.3,  0, 4.4,  -0.25],
  [23.2, 0.45, 4.7, 14.4,  0, 4.27, -0.25],
];
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
function sampleCamera(T) {
  let i = 0;
  while (i < CAM_KEYS.length - 2 && T >= CAM_KEYS[i + 1][0]) i++;
  const a = CAM_KEYS[i], b = CAM_KEYS[i + 1];
  const e = easeInOutSine(clamp01((T - a[0]) / (b[0] - a[0])));
  camPos.set(
    a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e, a[3] + (b[3] - a[3]) * e,
  );
  camLook.set(
    a[4] + (b[4] - a[4]) * e, a[5] + (b[5] - a[5]) * e, a[6] + (b[6] - a[6]) * e,
  );
}

/* ————— 烟花（见 fireworks.js）————— */

// 锚点 → 树后某一景深处的世界坐标。锚点要么是取景框内的坐标（u / v，0..1，左上为原点），要么是一个世界坐标
//（先投到屏幕上，再沿这条视线推到树后）。用的都是编排镜头在该时刻的位姿，与观众解锁后的轨道相机无关，
// 所以烟花始终开在设计好的那片天空里。
// 取景框不一定占满窗口（手机上只占上半或左半）：frameScene 用 setViewOffset(取景框, 0, 0, 窗口) 让投影覆盖整个窗口，
// 所以取景框坐标要按「取景框尺寸 / 窗口尺寸」换算成 NDC，不能直接乘 2 减 1
const scratchCam = new THREE.PerspectiveCamera();
const placeV = new THREE.Vector3(), placeD = new THREE.Vector3(), placeF = new THREE.Vector3();
function frameToWorld(anchor, depth, T, out, basis) {
  sampleCamera(T);
  scratchCam.position.copy(camPos); scratchCam.up.set(0, 1, 0); scratchCam.lookAt(camLook); scratchCam.updateMatrixWorld(true);
  scratchCam.projectionMatrix.copy(camera.projectionMatrix);
  scratchCam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
  if (anchor.world) placeV.copy(anchor.world).project(scratchCam);
  else placeV.set(anchor.u * frameSize.x / innerWidth * 2 - 1, 1 - anchor.v * frameSize.y / innerHeight * 2, .5);
  placeV.z = .5;
  placeV.unproject(scratchCam);
  placeD.subVectors(placeV, camPos).normalize();
  placeF.set(0, 0, -1).applyQuaternion(scratchCam.quaternion);
  out.copy(camPos).addScaledVector(placeD, depth / Math.max(placeD.dot(placeF), .2));
  if (basis) {   // 绽放平面的基向量：正对当时的镜头（爱心才能摆正）
    basis.right.set(1, 0, 0).applyQuaternion(scratchCam.quaternion);
    basis.up.set(0, 1, 0).applyQuaternion(scratchCam.quaternion);
    basis.fwd.copy(placeF);
  }
  return out;
}
const fireworks = createFireworks({
  tier: lowEnd ? .4 : 1, pixelRatio: px, softTex, place: frameToWorld, camera,
  interactive: 3,   // 点屏幕放烟花的互动槽位（轮换多种花型）
  refs: { heart: new THREE.Vector3(0, HEART_Y + .2, TREE.z), crown: new THREE.Vector3(0, TREE.y0 + TREE.h * .62, TREE.z) },
  layout: () => ({ aspect: frameSize.x / Math.max(frameSize.y, 1), key: layoutKey }),
  sfx: { whistle: () => music.whistle(), boom: () => music.boom() },   // music 在下方才创建，箭头函数在首次触发时才解引用
});
scene.add(fireworks.group);
syncViewport();   // 烟花在场景其余部分之后才建：面向镜头的星火四边形要知道画布的像素尺寸

/* ————— UI 与主循环 ————— */

applyCssTheme();   // 界面配色写进 CSS 变量（style.css 里的默认值就是玫瑰粉）
const editor = createEditor(document.querySelector("#editor"));
const message = createMessage(document.querySelector("#message"));
createDateChip(document.querySelector(".stage"));   // 右上角日期牌（日期 · 农历 · 节日，自己按跨天刷新）

/* 配色选择：预设色块 + 自定义色相。选定的配色写进地址（?theme= / ?hue=）后重新开始，其余查询参数原样保留 ——
   配色是链接的一部分，转发出去的人看到的是同一种颜色 */
const colorBtn = document.querySelector("#colorButton");
const palette = createPalette(document.querySelector(".actions"), {
  themes: THEMES, current: theme, accentAt: createTheme,
  pick: (id, hue) => { if (id && id === theme.id) togglePalette(false); else location.assign(String(themeUrl(location.href, id, hue))); },
});
function togglePalette(open) {
  colorBtn.setAttribute("aria-expanded", String(palette.toggle(open)));
}
colorBtn.addEventListener("click", () => togglePalette());
addEventListener("pointerdown", e => {   // 点面板和按钮以外的地方收起
  if (!palette.panel.hidden && !palette.panel.contains(e.target) && !colorBtn.contains(e.target)) togglePalette(false);
}, { passive: true });
addEventListener("keydown", e => { if (e.key === "Escape") togglePalette(false); });

let T = 0;
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
if (reduceMotion) T = REPLAY_AT + 1;
const tParam = parseFloat(qs.get("t"));
if (!Number.isNaN(tParam)) T = tParam;
const paused = qs.has("pause");
if (paused || reduceMotion) skipBtn.classList.add("hidden");

let unlocked = false;
let freeCam = false;
let galaxyOn = false, galaxyT = 0;   // 星散：成树散作星河（0 聚 / 1 散），实时平滑不进主时钟

/* 点树 / 点小屋的拾取：把树轴与小屋中心投到屏幕上找最近点（解锁后点击的回应特效用） */
const treeAxis = [];
for (let i = 0; i <= 24; i++) treeAxis.push(new THREE.Vector3(0, TREE.y0 + TREE.h * (i / 24), TREE.z));
const pickV = new THREE.Vector3(), treeFxPos = new THREE.Vector3();
let treeFxT0 = -1e3, treeChime = 0;
function treeHit(nx, ny) {
  let bestY = -1, bd = .13;
  for (const p of treeAxis) {
    pickV.copy(p).project(camera);
    if (pickV.z > 1) continue;
    const dx = ((pickV.x * .5 + .5) - (nx * .5 + .5)) * 1.6, dy = (pickV.y * .5 + .5) - (ny * .5 + .5);
    const d = Math.hypot(dx, dy);
    if (d < bd) { bd = d; bestY = p.y; treeFxPos.copy(p); }
  }
  return bestY;
}

skipBtn.addEventListener("click", () => {
  T = Math.max(T, SHOW_END); // 星尘位置由 uS2/uG2/uForm 在着色器里解析求值，跳过后自然落到成树终态
});
replayBtn.addEventListener("click", () => {
  T = 0; unlocked = false;
  controls.enabled = false; controls.autoRotate = false;
});

/* 星散 / 聚树：整棵树化回旋臂星河，再聚回圣诞树（解锁后可用；Space 同效） */
scatterBtn.addEventListener("click", () => {
  if (introActive || !unlocked) return;
  galaxyOn = !galaxyOn;
  scatterBtn.innerHTML = galaxyOn ? "聚树 <span>✦</span>" : "星散 <span>✦</span>";
  if (galaxyOn) {
    fireworks.spawn(-.34, .28); fireworks.spawn(.36, .22);   // 星散瞬间两朵烟花助兴
    music.whoosh();
    toast("星散成银河 · 璀璨如你");
  } else {
    music.chime();
    toast("聚树成圣诞 · 团圆如初");
  }
});
menuBtn.addEventListener("click", () => {
  const open = actionsEl.classList.toggle("open");
  menuBtn.setAttribute("aria-expanded", String(open));
});
addEventListener("keydown", e => {
  if (e.code !== "Space" || introActive || paused || letter.isOpen || clip.isOpen) return;
  const t = e.target;
  if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
  e.preventDefault();
  scatterBtn.click();
});

/* 终章解锁后点一下屏幕，就在那里放一朵烟花（按下到抬起几乎没有位移才算点击，拖动仍是旋转视角） */
let tapDown = null;
canvas.addEventListener("pointerdown", e => { tapDown = [e.clientX, e.clientY, performance.now()]; }, { passive: true });
canvas.addEventListener("pointerup", e => {
  if (!tapDown || introActive || !unlocked) return;
  const moved = Math.hypot(e.clientX - tapDown[0], e.clientY - tapDown[1]), held = performance.now() - tapDown[2];
  tapDown = null;
  if (held > 450 || moved > 8) return;
  const nx = (e.clientX / innerWidth) * 2 - 1, ny = -(e.clientY / innerHeight) * 2 + 1;
  // 优先拾取环绕照片：点中弹出高清大图预览
  if (photoOrbit.hit(nx, ny, camera) >= 0) { music.chime(); return; }
  // 点到圣诞树：一圈金粉亮起回应（星散状态下树已经是星河，不响应）；点到小屋：整栋亮灯 + 风铃；
  // 点到夜空：放一朵烟花
  if (galaxyT < .5 && treeHit(nx, ny) >= 0) { music.chimeNote(treeChime++ % 5); treeFxT0 = T; return; }
  const houseHit = town.hit(nx, ny, camera);
  if (houseHit >= 0) { music.chimeNote(houseHit); return; }
  fireworks.spawn(nx, ny);
}, { passive: true });

// 一次性提示：解锁那一刻告诉观众可以点屏幕放烟花
const tapHint = document.createElement("div");
tapHint.className = "tap-hint"; tapHint.textContent = "点夜空放烟花 · 点树与小屋有回应";
document.querySelector(".stage").append(tapHint);
function showTapHint() {
  if (tapHint.classList.contains("on")) return;
  tapHint.classList.add("on");
  setTimeout(() => tapHint.classList.remove("on"), 4200);
  setTimeout(() => tapHint.remove(), 5200);
}

/* 背景音乐：页面加载即尝试播放，被浏览器拦截时首次点击自动恢复 */
const music = createMusic();
musicBtn.addEventListener("click", () => {
  const on = music.toggle();
  musicBtn.textContent = on ? "♪ 音乐" : "♪ 已静音";
  musicBtn.classList.toggle("off", !on);
});
const tuneBtn = document.querySelector("#tuneButton");
tuneBtn.textContent = "♪ " + music.tuneName;
tuneBtn.addEventListener("click", () => {
  music.setTune(music.tune + 1);   // 换曲；正在播放时以新谱重启循环
  tuneBtn.textContent = "♪ " + music.tuneName;
});
music.tryStart();
window.__noelMusic = music; // 调试用

/* 一封信与分享：把祝福真正送出去 —— 「信」按钮与重播同规则出现，「分享」在解锁后出现 */
const letter = createLetter(document.querySelector(".stage"), { chime: () => music.chime() });
letterBtn.addEventListener("click", () => letter.open());
shareBtn.addEventListener("click", shareGreeting);
async function shareGreeting() {
  const url = String(location.href);
  if (navigator.share) {
    try {
      await navigator.share({ title: document.title, text: personal.to ? `给${personal.to}的圣诞祝福` : "NoelGreetings 圣诞祝福", url });
      return;
    } catch (e) { if (e && e.name === "AbortError") return; }   // 用户取消了系统分享面板
  }
  try { await navigator.clipboard.writeText(url); toast("链接已复制，去送给 TA 吧"); }
  catch (e) { toast("复制失败，请从地址栏手动复制"); }
}
let toastTimer = 0;
function toast(text) {
  let el = document.querySelector(".toast");
  if (!el) { el = document.createElement("div"); el.className = "toast"; document.querySelector(".stage").append(el); }
  el.textContent = text;
  el.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("on"), 2600);
}

/* 竖屏分享短片：录制期间轨道相机让位给 clip.js 的环绕运镜 */
const clip = createClip(document.querySelector(".stage"), {
  canvas: renderer.domElement, music,
  chime: () => music.chime(),
  onStart: () => { controls.enabled = false; controls.autoRotate = false; },
  onEnd: () => { controls.enabled = unlocked; controls.autoRotate = unlocked; },
});
clipBtn.addEventListener("click", () => clip.open());

/* 起始页：先选色再开播。带 ?start / ?t= / ?pause / ?debug 或系统要求减少动态时跳过（调试与截图工作流不变）。
   场景照常初始化并在 T = 0 待命，起始页盖在上面；开播只是开始推进主时钟 */
let introActive = !qs.has("start") && !qs.has("t") && !qs.has("pause") && !qs.has("debug") && !reduceMotion;
// 节日/日期感知的主题推荐：URL 明确指定配色（?theme/?hue）时完全尊重它，不推荐
const recommended = (qs.has("theme") || qs.has("hue")) ? null : recommendTheme(Date.now());
const intro = introActive ? createIntro(document.querySelector(".stage"), {
  themes: THEMES, current: theme, accentAt: createTheme, start: startShow, recommended,
}) : null;
function startShow(sel) {
  const sameTheme = sel.id === theme.id && (sel.id !== "custom" || Math.round(sel.hue) === Math.round(theme.hue));
  if (!sameTheme) {   // 换了配色：新配色在加载时烘进场景，带 start=1 跳过去直接开播，不再回起始页
    const url = sel.id === "custom" ? themeUrl(location.href, null, sel.hue) : themeUrl(location.href, sel.id);
    url.searchParams.set("start", "1");
    location.assign(String(url));
    return;
  }
  // 配色没变：不刷新页面，这次点击就是音乐自动播放需要的用户手势
  introActive = false;
  intro.hide();
  const url = new URL(location.href); url.searchParams.set("start", "1");
  history.replaceState(null, "", url);   // 之后换色会保留 start=1，不再回起始页
  music.tryStart();
}

const clock = new THREE.Clock();
const tmp = new THREE.Vector3();
const perf = { frames: [] };                 // ?debug 时记录每帧 [耗时 ms, 时间线 T]，供性能测试读取
const perfOn = qs.has("debug");

// 一帧的场景状态：只由主时钟 T 决定。主循环和 ?debug 的 sample(t) 共用这段代码，
// 所以自动化检查得到的数值与真实播放完全一致，也不会随帧率漂移。
// 镜头级的高光时刻：[时刻, 闪光, 缩放模糊, 光束, 光源位置]。各自按 e^(-9t) 独立衰减后叠加。
// 强度都压得很轻 —— 这是圣诞祝福，不是打斗场面：只留一点“亮了一下”的呼吸感，不做镜头抖动
const HITS = [
  [ARRIVE, .045, .025, .16, entrance.origin],
  [PHASE.open.start + .32, .07, .015, .4, GIFT_TOP],
  [PHASE.scatter.start, .06, .035, .16, END],
  [PHASE.heart.start + .3, .045, 0, .15, heart.group.position],
];
function driveFx(T) {
  let flash = 0, zoom = 0, rays = 0, best = 0, where = null;
  for (const [t0, f, z, r, pos] of HITS) {
    const e = T >= t0 ? Math.exp(-(T - t0) * 9) : 0;
    flash += f * e; zoom += z * e; rays += r * e;
    if (r * e > best) { best = r * e; where = pos; }   // 光束跟着最强的那个光源
  }
  post.fx.flash = flash; post.fx.zoom = zoom; post.fx.rays = rays; post.fx.time = T;
  if (where) post.fx.world.copy(where);
}

function updateScene(T) {
  /* 礼物盒与入场 */
  gifts.update(T);
  entrance.update(T);
  vortex.update(T);
  ambience.update(T);
  fireworks.update(T);
  driveFx(T);
  const tOpen = phaseT(PHASE.open, T);
  // 泛光先起，礼物闪光等盒盖抬起后再达到峰值。
  flashAt(flashGift, clamp01((tOpen - .32) / .68), 2.8, GIFT_TOP, .2);

  /* 光之精灵与彗尾 */
  const tS = phaseT(PHASE.spiral, T);
  const cometActive = T >= COMET_START && T < PHASE.spiral.end;
  trailBand.visible = cometActive;
  if (cometActive) {
    const s = easeInOutCubic(tS);
    cometPos(s, tmp);
    comet.position.copy(tmp);
    const op = clamp01((T - PHASE.spiral.start) / .35) * (tS > .88 ? 1 - (tS - .88) / .12 : 1);
    const pulse = 1 + Math.sin(T * 9) * .12;
    cometCore.material.opacity = op;
    cometHalo.material.opacity = op * .6;
    cometCore.scale.set(1.05 * pulse, 1.05 * pulse, 1);
    cometHalo.scale.set(1.9 * pulse, 1.9 * pulse, 1);
    cometCore.material.rotation = T * .5;
    cometStreak.material.opacity = op * .4;
    cometLight.intensity = 9 * op;
    const fade = 1 - smoothstep(.9, 1, tS);   // 收尾淡出，9.7s 处不硬切
    for (const m of trailMats) { m.uniforms.uHead.value = s; m.uniforms.uTime.value = T; m.uniforms.uFade.value = fade; }
  } else {
    cometCore.material.opacity = 0; cometHalo.material.opacity = 0; cometStreak.material.opacity = 0;
    cometLight.intensity = 0;
  }
  trail.visible = T >= PHASE.spiral.start && T < PHASE.spiral.end + 1.45;
  trailMat.uniforms.uTime.value = T;

  /* 星尘主池 */
  const formT = phaseT(PHASE.form, T);
  pool.visible = T >= PHASE.scatter.start - .01;
  poolTwin.visible = pool.visible;
  if (pool.visible) {
    // 爆散：像烟花那样先冲出去再减速（easeOutQuint），绽放的一瞬间整体泛一下暖光
    const s2 = easeOutQuint(phaseT(PHASE.scatter, T));
    const g2 = easeInOutCubic(phaseT(PHASE.gather, T));
    const burstGlow = T > PHASE.scatter.start ? Math.exp(-(T - PHASE.scatter.start) * 3.4) : 0;
    for (const m of poolMats) {
      m.uniforms.uTime.value = T; m.uniforms.uForm.value = formT;
      m.uniforms.uS2.value = s2; m.uniforms.uG2.value = g2;
      m.uniforms.uBurstGlow.value = burstGlow;
      // 星盘转角：起转快、随后减慢；漏斗转角：聚拢起匀速，成树过程中逐渐停住
      m.uniforms.uSpin.value = T > PHASE.scatter.start ? 5 * (1 - Math.exp(-(T - PHASE.scatter.start) * .6)) : 0;
      m.uniforms.uSwirl.value = T > PHASE.gather.start ? 4.2 * (T - PHASE.gather.start) * (1 - .6 * formT) : 0;
      m.uniforms.uRibbonLit.value = T > PHASE.ribbon.start;
      m.uniforms.uFade.value = .35 + .65 * clamp01((T - PHASE.scatter.start) / 1.2);
    }
  }
  /* 星散：把成树的针叶混回旋臂星盘（实时平滑；galaxyT 只受按钮驱动，重播与采样不受影响） */
  for (const m of poolMats) m.uniforms.uGalaxy.value = galaxyT;

  flashAt(flashBurst, clamp01(phaseT(PHASE.scatter, T) / .7), 2.6, END, .38);

  /* 树、缎带灯串、爱心 */
  tree.update(T);
  ribbon.update(T);
  heart.update(T);
  const tH = phaseT(PHASE.heart, T);
  flashAt(flashHeart, clamp01(tH / .5), 2.6, heart.group.position, .5);

  /* 树雾光呼吸：成树过程中淡入，之后缓慢起伏（星散时随树一起化开） */
  {
    const mistIn = smoothstep(PHASE.form.start + .8, PHASE.form.end, T) * (1 - galaxyT);
    const mistOp = mistIn * (.09 + .03 * Math.sin(T * .45));
    mistA.scale.setScalar(7.6 + .5 * Math.sin(T * .38));
    mistA.material.opacity = mistOp;
    mistB.scale.setScalar(4.3 + .35 * Math.sin(T * .38 + 1.7));
    mistB.material.opacity = mistOp * .7;
    mistA.visible = mistB.visible = mistOp > .012;
  }
  /* 点树的星火回应 */
  {
    const age = T - treeFxT0;
    if (age >= 0 && age < .8) {
      flashTree.visible = true;
      flashTree.position.copy(treeFxPos);
      flashTree.scale.setScalar(1.2 + age * 6);
      flashTree.material.opacity = Math.pow(1 - age / .8, 2) * .5;
    } else flashTree.visible = false;
  }

  /* 雪：丝带牵到一半开始飘，爱心成形时漫天 —— 圣夜的味道 */
  snow.update(T, smoothstep(PHASE.ribbon.start + 1.5, PHASE.heart.start + 2.5, T));
  dust.update(T);
  town.update(T);   // 小镇在成树收尾时亮起，之后作为树后的远景常驻
  backdrop.update(T);   // 夜空的极光随时间流动，环绕时随轨道相机轻轻视差
  /* 星散期间收起树上的实心配件（上面的 update 们每帧会重置可见性，覆写必须放在它们之后） */
  if (galaxyT > .01) {
    const lit = galaxyT < .45;
    ribbon.group.visible = lit;
    heart.group.visible = lit;
    if (tree.wires) tree.wires.visible = lit;
    if (tree.glow) tree.glow.visible = lit;
    for (const b of baubleMeshes) b.visible = lit;
  }
  if (useMirror) mirror.sync();

  /* 泛光节奏：每个增强都带平滑包络，时间线边界处不出现亮度阶跃（幅度收着点，亮而不炸） */
  let b = .55 + .03 * smoothstep(PHASE.idle.start, PHASE.idle.end, T);
  if (T > PHASE.open.start) b += .3 * smoothstep(0, .28, tOpen) * Math.pow(1 - tOpen, 2);
  if (T > PHASE.scatter.start) {
    const ts = phaseT(PHASE.scatter, T);
    b += .32 * smoothstep(0, .3, ts) * Math.pow(1 - ts, 1.6);
  }
  if (T > PHASE.heart.start) b += .3 * smoothstep(0, .25, tH) * Math.pow(1 - tH, 2);
  bloom.strength = b;
}

function updateCamera(T) {
  if (clip.recording) {   // 短片录制中：环绕运镜接管镜头
    clip.applyCamera(camera);
    return;
  }
  if (!unlocked && T >= UNLOCK_AT) {
    // 直接进入终章或跨过解锁时间时，也要从终场机位开始环绕。
    sampleCamera(T);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    unlocked = true;
    controls.enabled = true;
    controls.autoRotate = true;
    controls.target.copy(camLook);
    controls.update();
    showTapHint();
  }
  if (unlocked) {
    controls.update();
  } else if (!freeCam) {
    sampleCamera(T);
    const { start, end } = PHASE.spiral;
    if (T > start && T < end) {
      const blendDuration = .45;
      const fadeIn = smoothstep(start, start + blendDuration, T);
      const fadeOut = 1 - smoothstep(end - blendDuration, end, T);
      cometPos(easeInOutCubic(phaseT(PHASE.spiral, T)), tmp);
      camLook.lerp(tmp, .45 * fadeIn * fadeOut);
    }
    camera.position.copy(camPos);
    camera.lookAt(camLook);
  }
}

function renderFrame() {
  editor.sync(T);
  message.sync(T);
  skipBtn.classList.toggle("hidden", paused || introActive || !(T > .6 && T < SHOW_END - .3));
  replayBtn.classList.toggle("hidden", T < REPLAY_AT);
  letterBtn.classList.toggle("hidden", T < REPLAY_AT);
  shareBtn.classList.toggle("hidden", T < UNLOCK_AT);
  clipBtn.classList.toggle("hidden", T < UNLOCK_AT);
  scatterBtn.classList.toggle("hidden", T < UNLOCK_AT);

  updateScene(T);
  updateCamera(T);
  photoOrbit.update(T, camera, galaxyT);   // 在相机位姿更新后同步，确保照片始终与镜头严格平行零延迟
  post.render();
  clip.tick();   // 短片弹层开着时合成 720×1280 预览（录制中即录制源）
}

/* 运行时降档：帧耗 EMA 持续 >24ms 超 4 秒就降内部分辨率（下限 1），硬件 GPU 专属 ——
   移植自上游「帧耗偏高时自动降 DPR」。构造期读取的 px 不动，只影响之后的渲染分辨率 */
let livePx = px, emaMs = 16, highSince = 0;
function degradeCheck(raw) {
  if (softwareGPU) return;
  emaMs += (raw * 1000 - emaMs) * .05;
  if (!introActive && !clip.recording && emaMs > 24) {
    if (!highSince) highSince = performance.now();
    else if (performance.now() - highSince > 4000 && livePx > 1) {
      livePx = Math.max(1, livePx - .25);
      renderer.setPixelRatio(livePx);
      post.setPixelRatio(livePx);
      syncViewport();
      emaMs = 16; highSince = 0;
    }
  } else highSince = 0;
}

function animate() {
  requestAnimationFrame(animate);
  const raw = clock.getDelta();
  const dt = Math.min(raw, .25); // 单帧最多推进 250ms，避免切标签后画面瞬移
  if (!paused && !introActive) T += dt;   // 起始页期间主时钟待命，场景停在第 0 帧
  galaxyT += ((galaxyOn ? 1 : 0) - galaxyT) * Math.min(1, dt * 2.8);   // 星散 / 聚树的实时平滑
  if (perfOn) {
    perf.frames.push([raw * 1000, T]);
    if (perf.frames.length > 2400) perf.frames.shift();
  }
  degradeCheck(raw);
  renderFrame();
}
// 先让场景里每个对象都绘制一帧：着色器编译与几何体上传全部在播放前完成，播放中不新增程序和缓冲。
const hidden = [];
scene.traverse(obj => { if (!obj.visible) { hidden.push(obj); obj.visible = true; } });
post.render();
for (const obj of hidden) obj.visible = false;
// 再用实际的 HDR 管线按关键时刻预热各阶段的光效状态（丝带完成后牵引光会关闭，终章也可能通过“跳过”直接进入）。
for (const warmupT of [
  0, ARRIVE + .2, PHASE.open.start + .55, COMET_START, PHASE.spiral.start + .5,
  PHASE.scatter.start + .25, PHASE.form.end, PHASE.ribbon.start + .3,
  // 时刻必须都早于 UNLOCK_AT：updateCamera 一旦越过解锁时刻就会把镜头交给轨道相机，编排机位整段失效
  PHASE.heart.start + .3, PHASE.heart.start + 1.7, SHOW_END + .5,
]) {
  updateScene(warmupT);
  updateCamera(warmupT);
  post.render();
}
// 等首批绘制完成再启动时钟，避免驱动的首次绘制开销进入播放阶段。
renderer.getContext().finish();
if (softwareGPU) {
  renderFrame();
  loading.remove();
  intro?.show();
  // 先呈现静止的开场画面，等浏览器完成首次合成再启动时间线。
  const revealedAt = performance.now();
  let previousFrame = revealedAt;
  requestAnimationFrame(function waitForFirstPaint(now) {
    const elapsed = now - revealedAt;
    if (elapsed >= 2000 || (elapsed >= 120 && now - previousFrame <= 50)) animate();
    else {
      previousFrame = now;
      requestAnimationFrame(waitForFirstPaint);
    }
  });
} else {
  setTimeout(() => { loading.classList.add("hidden"); intro?.show(); }, 900);
  animate();
}

addEventListener("resize", () => {
  frameScene();
  renderer.setSize(innerWidth, innerHeight);
  post.setSize(innerWidth, innerHeight);
  syncViewport();
});

window.__noelBooted = true; // 供加载提示脚本确认 3D 引擎已就绪
window.__debugComet = s => { // 调试探针：采样彗星轨迹
  const v = cometPos(s, new THREE.Vector3());
  return { x: +v.x.toFixed(2), y: +v.y.toFixed(2), z: +v.z.toFixed(2) };
};
if (qs.has("debug")) window.__noel = { // 仅 ?debug 时暴露，供运行中调灯光 / 泛光 / 机位
  THREE, scene, camera, renderer, post, bloom, controls, gifts, entrance, vortex, pool, perf, fireworks, ambience, theme, town,
  seek: t => { T = t; },
  get T() { return T; },
  free: v => { freeCam = !!v; },
  recommended,   // 今天的推荐配色 id（null = URL 指定了配色，不做推荐）
  get dpr() { return livePx; },   // 运行时降档后的实际像素比
  get galaxy() { return galaxyT; },   // 星散进度（0 聚 / 1 散）
  treeHit: (x, y) => treeHit(x, y),   // 点树拾取（调试与测试用）
  taps: () => fireworks.tapsInfo && fireworks.tapsInfo(),   // 点击烟花：{ active, total, last }
  get locked() { return !unlocked; },   // 镜头是否仍由编排掌控（测试用：启动后不应被提前解锁）
  // 逐帧检查用：按给定的 T 跑一遍场景状态（不渲染、不改播放进度），返回可断言的数值。
  sample: t => {
    const prev = T;
    T = t;
    const t0 = performance.now();
    updateScene(t);
    const ms = performance.now() - t0;
    const out = { ...gifts.probe(), bloom: bloom.strength, T: t, ms };
    T = prev;
    // 采样会写星尘 / 树 / 雪等状态；按主循环当前的 T 再算一遍，避免污染正在显示的画面
    updateScene(prev);
    return out;
  },
};
