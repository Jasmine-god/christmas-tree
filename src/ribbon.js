// 树上的缎带与灯串。缎带是贴着树冠表面、带自然扭转的缎面带（牵引端发亮、逐段画出）；
// 灯泡沿同一条中线等弧长排布，缎带牵到哪里亮到哪里，并作为光源照亮附近的针叶。

import * as THREE from "three";
import { stripGeo, quadGeometry, phaseT, easeInOutSine, smoothstep, flareTexture } from "./lib.js";
import { envelope } from "./tree.js";
import { PHASE } from "./timeline.js";
import { TH } from "./theme.js";

const TAU = Math.PI * 2;
const WARM = new THREE.Color(1, .84, .74), PINK = new THREE.Color(...TH.bulb.lin);   // 灯泡的两种色温：暖白与主色

// 中线：贴着树冠表面盘旋而上，带一点起伏（像搭在枝上）。返回等弧长的稠密采样
export function garlandPath(TREE, n = 520) {
  const raw = [], yA = TREE.y0 + .95, yB = TREE.y0 + TREE.h * .86, turns = 5.25;   // 起始圈抬到礼物上方
  for (let i = 0; i <= n * 2; i++) {
    const t = i / (n * 2), y = yA + t * (yB - yA), a = .6 + t * turns * TAU;
    const r = envelope(TREE, (y - TREE.y0) / TREE.h) + .15 + .05 * Math.sin(a * 3.1 + 1.2);
    raw.push(new THREE.Vector3(Math.cos(a) * r, y + Math.sin(a * 2 + .4) * .035, TREE.z + Math.sin(a) * r));
  }
  return new THREE.CatmullRomCurve3(raw).getSpacedPoints(n);
}

// 缎面着色：半兰伯特 + 掠射泛光 + Kajiya-Kay 各向异性高光（缎纹横过带宽，高光被拉成长条）
function satinMaterial(color, keyDir, mirror = false) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: true,
    uniforms: {
      uProgress: { value: 0 }, uTime: { value: 0 }, uMirror: { value: mirror ? 1 : 0 }, uGlow: { value: 0 },
      uColor: { value: new THREE.Color(color) }, uKey: { value: keyDir },
    },
    vertexShader: `
      attribute vec3 aTan; attribute vec3 aSide;
      varying vec2 vUv; varying vec3 vN, vT, vS, vV; varying float vY;
      void main(){
        vUv = uv;
        vT = normalize(normalMatrix * aTan); vS = normalize(normalMatrix * aSide); vN = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        vV = -mv.xyz; vY = (modelMatrix * vec4(position, 1.)).y;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uProgress, uTime, uMirror, uGlow; uniform vec3 uColor, uKey;
      varying vec2 vUv; varying vec3 vN, vT, vS, vV; varying float vY;
      void main(){
        if (vUv.x > uProgress) discard;
        vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(vV), S = normalize(vS);
        vec3 L = normalize(uKey);
        float diff = .5 + .5 * dot(N, L);
        float rim = pow(max(1. - abs(dot(N, V)), 0.), 2.4);   // 底数夹紧：正对镜头的面 |dot| 可能因舍入略大于 1
        vec3 H = normalize(L + V);
        float sinTH = sqrt(max(0., 1. - dot(S, H) * dot(S, H)));
        float spec = pow(sinTH, 42.) * step(0., dot(N, H)) * 1.5;
        float flow = .84 + .16 * sin(uTime * 1.6 - vUv.x * 30.);                 // 沿缎带流动的光泽
        float lead = uProgress < 1. ? smoothstep(.86, 1., vUv.x / uProgress) * 1.5 : 0.;   // 牵引端发亮
        float edge = smoothstep(.55, .97, abs(vUv.y * 2. - 1.));   // 两条边缘：牵完后亮起的发光镶边
        vec3 col = (uColor * (.22 + .46 * diff) * flow + uColor * .1
                  + vec3(1., .92, .9) * (rim * .26 + spec * .32) + vec3(1., .86, .84) * lead * .4
                  + mix(uColor, vec3(1., .9, .84), .3) * edge * uGlow * .5);   // 高光与发光镶边是香槟色，不是冷白
        float a = .95;
        if (uMirror > .5) a *= .1 * exp(-max(0., vY) * 2.4);   // 缎带很亮，倒影要压得很淡
        gl_FragColor = vec4(min(col, vec3(1.25)), a);          // 限幅：高光再亮也别把泛光炸开
      }`,
  });
}

// 灯泡：实心亮点 + 柔光晕；亮光沿灯带跑动（追光）
function bulbMaterial(mirror = false) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uProgress: { value: 0 }, uPx: { value: 1 }, uScale: { value: 700 }, uMirror: { value: mirror ? 1 : 0 } },
    vertexShader: `
      attribute float aU, aPhase; attribute vec3 aColor;
      uniform float uTime, uProgress, uPx, uScale, uMirror;
      varying vec3 vC; varying float vA;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        float lit = smoothstep(aU, aU + .03, uProgress);
        float chase = .5 + .5 * sin(uTime * 2.6 - aPhase);
        vA = lit * (.3 + .7 * chase) * mix(1., .24 * exp(-max(0., position.y) * .9), uMirror);
        vC = aColor * (1.1 + chase * 1.1);
        gl_PointSize = .2 * uScale * uPx / max(-mv.z, .1) * (1. + chase * .25);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vC; varying float vA;
      void main(){
        float d = length(gl_PointCoord * 2. - 1.);
        float core = 1. - smoothstep(.2, .36, d), halo = pow(1. - smoothstep(0., 1., d), 3.) * .6;
        float a = (core + halo) * vA;
        if (a < .003) discard;
        gl_FragColor = vec4(vC * (core + 1.), a);
      }`,
  });
}

// 创建缎带 + 灯串。light 是给针叶着色器用的光源数组（xyz 位置、w 当前亮度），每帧由 update 刷新
export function createRibbon({ TREE, pixelRatio, bulbs = 84 }) {
  const group = new THREE.Group(), pts = garlandPath(TREE);
  const tan = i => new THREE.Vector3().subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize();

  // 缎带：面朝树冠外侧，绕切线轻微扭转，像随手搭上去的
  const geo = stripGeo(pts, .062, null, {
    cols: 2, extra: true,
    faceAt: (t, i) => {
      const p = pts[i], f = (p.y - TREE.y0) / TREE.h, r = Math.hypot(p.x, p.z - TREE.z) || 1;
      const slope = .9 * envelope(TREE, f) / (TREE.h * Math.max(1 - f, .06));
      return new THREE.Vector3(p.x / r, slope, (p.z - TREE.z) / r).normalize()
        .applyAxisAngle(tan(i), .34 * Math.sin(t * TAU * 7 + .7) + .18);
    },
  });
  const key = new THREE.Vector3(-.35, .75, .55).normalize();   // 视空间主光方向（左上前方）
  const satin = satinMaterial(TH.satin.hex, key), satinTwin = satinMaterial(TH.satin.hex, key, true);
  const mesh = new THREE.Mesh(geo, satin);
  mesh.renderOrder = 1;   // 先画缎带并写深度：被它挡住的针叶正确剔除，前方的针叶再叠上去
  group.add(mesh);
  const mirror = new THREE.Group();   // 地面倒影用的孪生体（由 stage 挂到镜像组里）
  mirror.add(new THREE.Mesh(geo, satinTwin));

  // 灯泡：沿中线等弧长取点，暖白与主色交替
  const n = bulbs, bp = new Float32Array(n * 3), bu = new Float32Array(n), bph = new Float32Array(n), bc = new Float32Array(n * 3);
  const light = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1), p = pts[Math.round(u * (pts.length - 1))], pink = ((i * .618) % 1) >= .5, c = pink ? PINK : WARM;
    bp.set([p.x, p.y, p.z], i * 3); bu[i] = u; bph[i] = i * .52; bc.set([c.r, c.g, c.b], i * 3);
    light.push(new THREE.Vector4(p.x, p.y, p.z, 0));
  }
  const bulbGeo = new THREE.BufferGeometry();
  bulbGeo.setAttribute("position", new THREE.BufferAttribute(bp, 3));
  bulbGeo.setAttribute("aU", new THREE.BufferAttribute(bu, 1));
  bulbGeo.setAttribute("aPhase", new THREE.BufferAttribute(bph, 1));
  bulbGeo.setAttribute("aColor", new THREE.BufferAttribute(bc, 3));
  const bulbMat = bulbMaterial();
  bulbMat.uniforms.uPx.value = pixelRatio;
  const bulbPts = new THREE.Points(bulbGeo, bulbMat);
  bulbPts.frustumCulled = false; bulbPts.renderOrder = 3;
  group.add(bulbPts);
  const bulbTwin = new THREE.Points(bulbGeo, bulbMaterial(true));
  bulbTwin.frustumCulled = false; bulbTwin.renderOrder = 3;
  bulbTwin.material.uniforms.uPx.value = pixelRatio;
  mirror.add(bulbTwin);

  // 灯泡的大光晕：每颗灯一个面向镜头的四边形（点精灵有尺寸上限，画不出足够大的柔光）
  const haloMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uProgress: { value: 0 }, uPx: { value: pixelRatio }, uScale: { value: 700 }, uViewport: { value: new THREE.Vector2(1, 1) } },
    vertexShader: `
      attribute vec2 aCorner; attribute float aU, aPhase; attribute vec3 aColor;
      uniform float uTime, uProgress, uPx, uScale; uniform vec2 uViewport;
      varying vec3 vC; varying float vA; varying vec2 vCorner;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        float lit = smoothstep(aU, aU + .03, uProgress);
        float chase = .5 + .5 * sin(uTime * 2.6 - aPhase);
        float hw = min(.55 * uScale * uPx / max(-mv.z, .1), 160. * uPx);
        vec4 clip = projectionMatrix * mv;
        vC = aColor * (1. + chase * .8); vA = lit * (.1 + .14 * chase); vCorner = aCorner;
        clip.xy += aCorner * hw * 2. / uViewport * clip.w;
        gl_Position = clip;
      }`,
    fragmentShader: `
      varying vec3 vC; varying float vA; varying vec2 vCorner;
      void main(){
        float a = exp(-dot(vCorner, vCorner) * 3.2) * vA;
        if (a < .003) discard;
        gl_FragColor = vec4(vC, a);
      }`,
  });
  const halos = new THREE.Mesh(quadGeometry(n, { position: [3, bp], aU: [1, bu], aPhase: [1, bph], aColor: [3, bc] }), haloMat);
  halos.frustumCulled = false; halos.renderOrder = 3; group.add(halos);

  // 牵引端：星芒 + 柔光
  const flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: flareTexture(), color: TH.flareCore.hex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: flareTexture(), color: TH.garlandGlow.hex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, rotation: .6 }));
  group.add(flare, glow);

  const head = new THREE.Vector3();
  function update(T) {
    const tR = phaseT(PHASE.ribbon, T), prog = easeInOutSine(tR);
    mesh.visible = tR > 0; bulbPts.visible = tR > 0; mirror.visible = tR > 0;
    halos.visible = tR > 0; haloMat.uniforms.uProgress.value = prog; haloMat.uniforms.uTime.value = T;
    for (const m of [satin, satinTwin]) { m.uniforms.uProgress.value = prog; m.uniforms.uTime.value = T; m.uniforms.uGlow.value = smoothstep(.7, 1, tR); }
    for (const m of [bulbMat, bulbTwin.material]) { m.uniforms.uProgress.value = prog; m.uniforms.uTime.value = T; }
    for (let i = 0; i < light.length; i++) {   // 光源亮度：与灯泡着色器同一套公式
      const chase = .5 + .5 * Math.sin(T * 2.6 - i * .52), lit = Math.min(1, Math.max(0, (prog - bu[i]) / .03));
      light[i].w = tR > 0 ? lit * (.3 + .7 * chase) : 0;
    }
    const running = tR > 0 && tR < 1;
    flare.visible = glow.visible = running;
    if (running) {
      head.copy(pts[Math.round(prog * (pts.length - 1))]);
      flare.position.copy(head); glow.position.copy(head);
      flare.scale.setScalar(.9); glow.scale.setScalar(2.3);
      flare.material.opacity = .95; glow.material.opacity = .55;
      flare.material.rotation = T * .8;
    }
  }
  update(0);
  return { group, mirror, light, update };
}
