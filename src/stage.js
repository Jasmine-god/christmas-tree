// 舞台：挂在镜头上的夜空背景（无论怎么环绕，主体始终衬在夜幕中心），
// 以及地面倒影 —— 把实体镜像到地面之下并压暗，省掉平面反射的一整套开销。

import * as THREE from "three";
import { TH } from "./theme.js";

// 背景 shader 移植自 webgl-christmas-tree（PolyForm Noncommercial 1.0.0）的
// 「背景 Shader：零硬切丝滑极光 + 薄雾珍珠月晕 + 远山 + 冰湖」。接缝：
// ① 屏幕坐标从 gl_FragCoord/uRes 改为 vUv × aspect 重构（挂相机平面全覆盖，无需分辨率）；
// ② 主题色 uSkyTint/uAurA/uAurB/uAurC 来自本项目角色色表（theme.js，随配色整体轮换）；
// ③ uYaw/uPitch 由本项目的轨道相机方位驱动，环绕时夜空轻轻视差。
const SKY_FRAG = `
  uniform float uAspect, uTime, uYaw, uPitch, uBurst;
  uniform vec3 uSkyTint, uAurA, uAurB, uAurC;
  varying vec2 vUv;

  float h21(vec2 p){ p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 34.7); return fract(p.x * p.y); }
  float nz(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p){
    float v = 0., a = .5;
    for (int i = 0; i < 3; i++) { v += a * nz(p); p *= 2.07; a *= .5; }
    return v;
  }

  void main(){
    float aspect = uAspect;
    vec2 uv = (vUv - .5) * vec2(aspect, 1.);
    vec2 puv = uv + vec2(uYaw * .075, uPitch * .16);
    float r = length(uv);
    float hueX = puv.x / max(aspect, .58);   // 横向归一化：竖屏也能看到完整极光与远山

    vec3 col = mix(uSkyTint * 1.22, uSkyTint * .26, smoothstep(0., 1.20, r));
    col += uSkyTint * .85 * exp(-r * r * 3.0);

    // 倾斜银河微尘带
    float mwCoord = (hueX * .52 + puv.y * .84);
    float mw = exp(-pow((mwCoord - .18) * 3.8, 2.)) * fbm(vec2(hueX * 4.8, puv.y * 4.8) + vec2(2.3, 0.5));
    col += mix(uAurB, uAurC, .42) * mw * .058 * smoothstep(-.15, .46, puv.y);

    // 高空冬夜素月（柔雾质感，无硬贴纸边缘）
    float moonX = mix(.45, .165, smoothstep(1.05, .62, aspect));
    vec2 moonPos = vec2(moonX, .355) - vec2(uYaw * .04, uPitch * .11);
    float md = length(uv - moonPos);
    float cloudVeil = .62 + .38 * fbm(uv * 7. + vec2(uTime * .012, 1.2));
    float moonDisc = smoothstep(.040, .008, md) * cloudVeil;
    float moonHalo = exp(-md * md * 22.) * .062 + exp(-md * md * 130.) * .13;
    col += mix(uAurB, vec3(1., .97, .90), .70) * (moonDisc * .40 + moonHalo) * smoothstep(-.15, .22, puv.y);

    // 高纬度极光丝绸帘幕与竖向磁力线光柱
    float w1 = fbm(vec2(hueX * 1.5 + uTime * .042, puv.y * 2.0 - uTime * .018));
    float w2 = fbm(vec2(hueX * 2.8 - uTime * .035, puv.y * 2.8 + uTime * .014));
    float yy = puv.y + w1 * .17 + .05 * w2;

    float b1 = exp(-pow((yy - .39 - .052 * sin(hueX * 2.4 + uTime * .09)) * 5.8, 2.));
    float b2 = exp(-pow((yy - .28 - .040 * sin(hueX * 3.2 - uTime * .07)) * 7.8, 2.));
    float b3 = exp(-pow((yy - .18 - .028 * sin(hueX * 1.8 - uTime * .11)) * 9.6, 2.));

    float fold = .28 + .72 * pow(max(0., .5 + .5 * sin(hueX * 21. + w1 * 10. + uTime * .85)), 1.6);
    float fold2 = .36 + .64 * pow(max(0., .5 + .5 * sin(hueX * 11. - w2 * 7. - uTime * .65)), 1.8);
    float rays = .55 + .45 * pow(max(0., .5 + .5 * sin(hueX * 44. + w1 * 14.)), 2.4);
    float band = (b1 * 1.0 + b2 * .66 + b3 * .44) * fold * fold2 * rays;
    band *= smoothstep(-.22, .28, puv.y);
    band *= (1.0 + uBurst * 1.7);
    // 竖屏时极光收一点、中央文字列再退让，避免亮斑冲淡祝福文字
    float portr = 1.0 - smoothstep(.62, .95, aspect);
    float calm = portr * (1.0 - smoothstep(.12, .46, abs(hueX)));
    band *= (1.0 - .30 * portr) * (1.0 - .58 * calm);

    float hue = smoothstep(.08, .48, puv.y) + .08 * sin(hueX * 2.0);
    vec3 aur = mix(uAurA, uAurB, smoothstep(0., .52, hue));
    aur = mix(aur, uAurC, smoothstep(.50, 1., hue));
    col += aur * band * .165;

    // 极光竖直光柱纹理（细密流动的磁力线）
    float pillar = pow(max(0., .5 + .5 * sin(hueX * 58. + w2 * 16. + uTime * .22)), 14.0) * pow(max(0., .5 + .5 * sin(hueX * 23. - w1 * 9. - uTime * .15)), 6.0);
    float pillarY = exp(-pow((puv.y - .30 - w1 * .14) * 4.6, 2.0));
    col += mix(uAurA, uAurC, .45) * pillar * pillarY * .09 * smoothstep(-.10, .25, puv.y) * (1.0 - .45 * portr);

    // 远山与冰湖：起伏的轮廓、宽羽化空气透视，没有「一条横线」
    float shore = -.33;
    float ridge = .040 + .030 * sin(hueX * 2.3 + 1.1) + .016 * sin(hueX * 4.9 - .5) + .010 * fbm(vec2(hueX * 5.5, 3.1));
    float mtnTop = shore + ridge;
    float mtnBody = smoothstep(mtnTop + .078, mtnTop - .065, puv.y);
    float mtnFoot = smoothstep(shore - .20, shore + .04, puv.y);
    float mtnMask = mtnBody * mtnFoot;
    vec3 mtnCol = mix(uSkyTint * .66, uSkyTint * .32, smoothstep(mtnTop, shore - .07, puv.y));
    col = mix(col, mtnCol, mtnMask * .60);
    float ridgeRim = exp(-pow((puv.y - mtnTop) * 40., 2.)) * (.50 + .50 * sin(hueX * 3.1 + .7)) * smoothstep(-.1, 1., 1. - abs(hueX));
    col += mix(uAurB, vec3(.88, .94, 1.), .5) * ridgeRim * .024;
    // 地平线薄雾微光（宽高斯，无硬边）
    col += mix(uAurB, uSkyTint, .55) * exp(-pow((puv.y - (shore + .085)) * 5.0, 2.)) * .045;

    // 冰湖水面：从湖岸向下极缓过渡，倒映天光与极光
    float lakeT = smoothstep(shore + .085, shore - .34, puv.y);
    vec3 lakeCol = mix(uSkyTint * .46, uSkyTint * .16, smoothstep(shore - .02, -.52, puv.y));
    col = mix(col, lakeCol, lakeT * .52);
    float caustic = nz(vec2(hueX * 10. + uTime * .08, puv.y * 28. - uTime * .14));
    vec2 lUV = vec2(uv.x, (puv.y - shore + 0.12) * 2.1);
    float ld = length(lUV / vec2(.56, .18));
    float waterSheen = exp(-ld * ld * 1.35);
    col += (uAurB * .20 + uSkyTint * 1.6) * waterSheen * (.16 + .09 * caustic) * lakeT;
    col += aur * band * .030 * (.4 + .6 * caustic) * lakeT;

    // 流星：每 ~8 秒一颗，路径与时刻由周期号的哈希决定（uTime 确定性，逐帧可复现）
    {
      float mc = uTime * .125;
      float mid = floor(mc), mf = fract(mc);
      float mh = h21(vec2(mid, 7.3));
      float mwin = smoothstep(0., .05, mf) * smoothstep(.30, .13, mf);   // 周期前段出现，拖尾收光
      if (mh > .35 && mwin > 0.) {
        float mt = (mf - .05) / .25;
        vec2 m0 = vec2(mix(-.75, .55, h21(vec2(mid, 1.7))), mix(.30, .66, h21(vec2(mid, 2.9))));
        vec2 mdir = normalize(vec2(.5 + .5 * h21(vec2(mid, 4.1)), -.45 - .35 * h21(vec2(mid, 5.3))));
        float mlen = .16 + .12 * h21(vec2(mid, 6.1));
        vec2 mp = m0 + mdir * mt * .9;
        vec2 md2 = uv - mp;
        float along = dot(md2, mdir);
        float across = length(md2 - mdir * along);
        float streakPos = exp(-pow((along + mlen * .5) / mlen, 2.));           // 头亮尾暗的光迹
        float trail = streakPos * exp(-across * across * 1400.) * mwin * smoothstep(.62, .18, mt) * smoothstep(-.15, .2, puv.y);
        col += vec3(.9, .95, 1.) * trail * .55;
        col += vec3(1.) * smoothstep(.012, 0., length(md2)) * mwin * .8;       // 亮核
      }
    }

    // 星野繁星
    vec2 sUV = (uv + vec2(uYaw * .04, uPitch * .1)) * 120.;
    vec2 id = floor(sUV), gv = fract(sUV) - .5;
    float h = h21(id);
    if (h > .965) {
      float d = length(gv - (vec2(h21(id + 3.1), h21(id + 7.7)) - .5) * .65);
      float tw = .42 + .58 * sin(uTime * (.9 + h * 1.5) + h * 53.);
      float aboveMtn = smoothstep(mtnTop - .01, mtnTop + .06, puv.y);
      col += vec3(.82, .91, 1.) * smoothstep(.055, 0., d) * tw * .68 * aboveMtn;
    }
    gl_FragColor = vec4(col, 1.);
  }`;

export function createBackdrop(camera) {
  const DIST = 60;   // 放在远裁剪面内的固定距离
  const mat = new THREE.ShaderMaterial({
    depthWrite: false, depthTest: false,
    uniforms: {
      uAspect: { value: 1 },
      uTime: { value: 0 },
      uYaw: { value: 0 }, uPitch: { value: 0 },
      uBurst: { value: 0 },
      uSkyTint: { value: new THREE.Color(TH.skyTint.lin[0], TH.skyTint.lin[1], TH.skyTint.lin[2]) },
      uAurA: { value: new THREE.Color(TH.auroraA.lin[0], TH.auroraA.lin[1], TH.auroraA.lin[2]) },
      uAurB: { value: new THREE.Color(TH.auroraB.lin[0], TH.auroraB.lin[1], TH.auroraB.lin[2]) },
      uAurC: { value: new THREE.Color(TH.auroraC.lin[0], TH.auroraC.lin[1], TH.auroraC.lin[2]) },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: SKY_FRAG,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.position.z = -DIST; mesh.renderOrder = -10; mesh.frustumCulled = false;
  camera.add(mesh);
  return {
    mesh,
    resize(aspect) {   // 偏轴投影下，背景也要覆盖整个视锥
      const min = new THREE.Vector2(), max = new THREE.Vector2();
      camera.getViewBounds(DIST, min, max);
      mesh.position.set((min.x + max.x) / 2, (min.y + max.y) / 2, -DIST);
      mesh.scale.set((max.x - min.x) * 1.04, (max.y - min.y) * 1.04, 1);
      mat.uniforms.uAspect.value = aspect;
    },
    update(T) {   // 时间推进极光流动；环绕轨道相机时夜空轻轻视差
      mat.uniforms.uTime.value = T;
      const p = camera.position;
      mat.uniforms.uYaw.value = Math.atan2(p.x, p.z + 0.25);
      mat.uniforms.uPitch.value = (p.y - 3.9) * 0.05;
    },
  };
}

// 地面倒影：镜像组整体 scale.y = -1。镜像实体层级时几何体与实例矩阵共享、材质换成压暗版；
// 灯光、精灵、加色特效不复制。粒子类对象由各自模块提供孪生体，用 addTwin 挂进来
//（孪生体继承源对象的本地变换）。
export function createMirror() {
  const group = new THREE.Group(), pairs = [], dimmed = new Map();
  group.scale.y = -1;
  const dim = mat => {
    if (!dimmed.has(mat)) {
      const m = mat.clone();
      m.transparent = true; m.opacity = .24; m.depthWrite = false;
      const own = mat.onBeforeCompile.bind(mat);   // 原材质自己的注入（如礼物的“星尘凝形”）要在倒影里同步生效
      const ownKey = mat.customProgramCacheKey();  // 原材质的着色器变体要带进缓存键，否则同类材质的倒影会共用错的程序
      m.onBeforeCompile = shader => {
        own(shader);
        // 倒影越深入地面越淡，像磨砂黑镜面
        const decl = `varying float vFloorY;`;
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", `#include <common>
            ${decl}`)
          .replace("#include <worldpos_vertex>", `
            #ifdef USE_INSTANCING
              vFloorY = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).y;
            #else
              vFloorY = (modelMatrix * vec4(transformed, 1.)).y;
            #endif
            #include <worldpos_vertex>`);
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", `#include <common>
            ${decl}`)
          .replace("#include <opaque_fragment>", `diffuseColor.a *= exp(min(0., vFloorY) * 2.4);
            #include <opaque_fragment>`);
      };
      m.customProgramCacheKey = () => ownKey + "|mirror";
      dimmed.set(mat, m);
    }
    return dimmed.get(mat);
  };
  const isSolid = o => o.isMesh && o.material && o.material.transparent !== true && o.material.blending === THREE.NormalBlending;
  function twin(source) {
    const out = new THREE.Group();
    for (const child of source.children) {
      let t = null;
      if (isSolid(child)) {
        t = child.isInstancedMesh ? new THREE.InstancedMesh(child.geometry, dim(child.material), child.count) : new THREE.Mesh(child.geometry, dim(child.material));
        if (child.isInstancedMesh) t.instanceMatrix = child.instanceMatrix;
      } else if (child.children.length && !child.isLight && !child.isSprite && !child.isPoints) {
        t = twin(child);
      }
      if (t) { pairs.push([child, t]); out.add(t); }
    }
    return out;
  }
  return {
    group,
    add(source) { const t = twin(source); pairs.push([source, t]); group.add(t); },
    addTwin(source, t) { pairs.push([source, t]); group.add(t); },
    sync() {   // 让镜像跟随原物体的姿态（原物体每帧都在动）；可见性由各模块自己管
      for (const [s, t] of pairs) { t.position.copy(s.position); t.quaternion.copy(s.quaternion); t.scale.copy(s.scale); }
    },
  };
}
