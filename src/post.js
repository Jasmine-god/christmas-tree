// 后期管线：
//   场景(HDR, MSAA) → 泛光（紧凑辉光 + 宽域柔光两层）→ 镜头光斑（高亮横向拉丝）/ 光束（径向散射）
//   → 输出（ACES → 调色：饱和度 / 对比度 / 分离色调 / 色差 / 暗角 / 颗粒 / 抖动）
// 所有强度都是主时钟 T 的纯函数，由 updateScene 每帧写入 fx。低端档位（软件渲染 / 小屏）只保留
// 紧凑泛光与输出，省掉全部 1/4 分辨率的附加 pass 与全屏多重采样。

import * as THREE from "three";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { TH } from "./theme.js";

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

// 高亮提取 + 降采样（四个角采样做盒式滤波）
const EXTRACT = `
  uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThreshold; varying vec2 vUv;
  void main(){
    vec3 c = texture2D(tSrc, vUv + uTexel * vec2(-1., -1.)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1., -1.)).rgb
           + texture2D(tSrc, vUv + uTexel * vec2(-1., 1.)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1., 1.)).rgb;
    c *= .25;
    float l = max(c.r, max(c.g, c.b));
    gl_FragColor = vec4(c * smoothstep(uThreshold, uThreshold * 2.5, l), 1.);
  }`;

// 一维高斯（5 抽头线性采样）；uDir 为步长
const BLUR = `
  uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
  void main(){
    vec3 c = texture2D(tSrc, vUv).rgb * .2270270270;
    vec2 o1 = uDir * 1.3846153846, o2 = uDir * 3.2692307692;
    c += (texture2D(tSrc, vUv + o1).rgb + texture2D(tSrc, vUv - o1).rgb) * .3162162162;
    c += (texture2D(tSrc, vUv + o2).rgb + texture2D(tSrc, vUv - o2).rgb) * .0702702703;
    gl_FragColor = vec4(c, 1.);
  }`;

// 三个尺度的横向模糊合成一根“中间亮、两端长”的变形镜头光斑
const STREAK = `
  uniform sampler2D tA, tB, tC; varying vec2 vUv;
  void main(){
    gl_FragColor = vec4(texture2D(tA, vUv).rgb * .5 + texture2D(tB, vUv).rgb * .34 + texture2D(tC, vUv).rgb * .3, 1.);
  }`;

// 光束：从光源中心向外累积高亮（屏幕空间径向散射），再用两组角向正弦调制成明暗相间的光束
const RAYS = `
  uniform sampler2D tSrc; uniform vec2 uCenter; uniform float uDensity, uDecay, uWeight, uTime, uAspect; varying vec2 vUv;
  void main(){
    vec2 ar = vec2(uAspect, 1.), q = (vUv - uCenter) * ar, dq = q * uDensity / 40. / ar;
    vec2 uv = vUv; float decay = 1.; vec3 acc = vec3(0.);
    for (int i = 0; i < 40; i++) { uv -= dq; acc += texture2D(tSrc, uv).rgb * decay; decay *= uDecay; }
    float a = atan(q.y, q.x);
    float m = .5 + .5 * sin(a * 14. + uTime * .21);
    m *= .6 + .4 * (.5 + .5 * sin(a * 6. - uTime * .13));
    gl_FragColor = vec4(acc * uWeight * (.2 + .8 * m), 1.);
  }`;

// 输出：可选的径向缩放模糊与色差 → 叠加光斑 / 光束 / 闪白 → ACES → 显示空间调色
const OUTPUT = `
  uniform sampler2D tScene, tStreak, tRays;
  uniform vec2 uRes;
  uniform float uStreak, uRays, uFlash, uZoom, uCA, uGrain, uTime, uSat, uContrast, uVignette;
  uniform vec3 uFlashColor, uRayTint, uStreakTint;
  varying vec2 vUv;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec3 toSRGB(vec3 c){ return mix(pow(c, vec3(.41666)) * 1.055 - .055, c * 12.92, vec3(lessThanEqual(c, vec3(.0031308)))); }
  void main(){
    vec2 uv = vUv, c = uv - .5;
    vec3 col;
    if (uCA > 0.) {   // 色差：三通道沿径向做微小偏移，越靠边缘越明显
      vec2 o = c * dot(c, c) * uCA;
      col = vec3(texture2D(tScene, uv + o).r, texture2D(tScene, uv).g, texture2D(tScene, uv - o).b);
    } else col = texture2D(tScene, uv).rgb;
    if (uZoom > .001) {   // 径向缩放模糊：入场 / 冲击瞬间的“速度感”
      vec3 acc = col;
      for (int i = 1; i <= 8; i++) { float k = 1. - uZoom * float(i) / 8.; acc += texture2D(tScene, c * k + .5).rgb; }
      col = acc / 9.;
    }
    col += texture2D(tStreak, uv).rgb * uStreakTint * uStreak;
    col += texture2D(tRays, uv).rgb * uRayTint * uRays;
    col += uFlashColor * uFlash;
    gl_FragColor = vec4(col, 1.);
    #include <tonemapping_fragment>
    vec3 s = toSRGB(max(gl_FragColor.rgb, 0.));
    float l = dot(s, vec3(.2126, .7152, .0722));
    s = mix(vec3(l), s, uSat);                                   // 饱和度：把被 ACES 冲淡的高光拉回主色
    s = (s - .5) * uContrast + .5;                               // 对比度
    s *= mix(vec3(${TH.toneShadow.glsl}), vec3(1.06, 1.005, .925), smoothstep(.1, .85, l));   // 分离色调：暗部沉下去、带一点主色，亮部偏奶油金 —— 烛光下的暖调
    float v = smoothstep(1.05, .3, length(c * vec2(1., .8)));
    s *= 1. - uVignette * (1. - v);
    s += (hash(uv * uRes + fract(uTime * 7.) * 311.) - .5) * uGrain * (1. - .7 * l);   // 颗粒：亮部少、暗部多
    s += (hash(uv * uRes + 17.3) - .5) / 255.;                   // 抖动：打乱 8 位量化，暗部渐变不出色带
    gl_FragColor = vec4(s, 1.);
  }`;

// 调色偏柔：饱和与对比都只提一点，暗角略深（把视线拢在主体上），色差很轻 —— 浪漫的夜，不是霓虹的夜
const GRADING = { sat: 1.13, contrast: 1.02, vignette: .46, ca: .006, grain: .026 };

export function createPost(renderer, scene, camera, { lowEnd = false, msaa = !lowEnd } = {}) {
  const quad = new FullScreenQuad(null);
  const size = renderer.getSize(new THREE.Vector2());
  let px = renderer.getPixelRatio();   // 可在运行时调低（帧耗偏高的自动降档）
  const sceneRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: msaa ? 4 : 0 });
  // 运行时开关（调试 / 分档用）
  const opt = { dream: !lowEnd, fx: !lowEnd };
  // 紧凑泛光：星点周围的柔和辉光（半径大一些，光更“化得开”）；宽域泛光：铺满画面的柔光晕（低端档位省掉）
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), .6, .55, .85);
  const dream = new UnrealBloomPass(new THREE.Vector2(1, 1), .2, 1, .7);
  dream.renderToScreen = false;
  bloom.renderToScreen = false;

  const rt = (w, h) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
  const fxA = rt(1, 1), fxB = rt(1, 1), fxC = rt(1, 1), fxD = rt(1, 1), fxR = rt(1, 1), fxS = rt(1, 1);
  const mat = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
  const uExtract = { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 1.6 } };
  const uBlur = { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } };
  const uStreak = { tA: { value: null }, tB: { value: null }, tC: { value: null } };
  const uRays = { tSrc: { value: null }, uCenter: { value: new THREE.Vector2(.5, .5) }, uDensity: { value: .9 }, uDecay: { value: .955 }, uWeight: { value: .9 }, uTime: { value: 0 }, uAspect: { value: 1 } };
  const extract = mat(EXTRACT, uExtract), blur = mat(BLUR, uBlur), streakMat = mat(STREAK, uStreak), raysMat = mat(RAYS, uRays);
  const out = mat(OUTPUT, {
    tScene: { value: sceneRT.texture }, tStreak: { value: null }, tRays: { value: null }, uRes: { value: new THREE.Vector2(1, 1) },
    uStreak: { value: 0 }, uRays: { value: 0 }, uFlash: { value: 0 }, uZoom: { value: 0 }, uTime: { value: 0 },
    uCA: { value: lowEnd ? 0 : GRADING.ca }, uGrain: { value: GRADING.grain }, uSat: { value: GRADING.sat }, uContrast: { value: GRADING.contrast }, uVignette: { value: GRADING.vignette },
    uFlashColor: { value: new THREE.Color(...TH.flashColor.lin) }, uRayTint: { value: new THREE.Color(1, .86, .76) }, uStreakTint: { value: new THREE.Color(1, .86, .76) },
  });

  // 每帧由 updateScene 写入；render() 把它们搬进 uniform
  const fx = {
    streak: 0, rays: 0, flash: 0, zoom: 0,
    world: new THREE.Vector3(0, 1, 0),   // 光束跟随的世界坐标光源（每帧投影到屏幕）
    center: new THREE.Vector2(.5, .5),   // 光束中心（屏幕 uv）
    flashColor: out.uniforms.uFlashColor.value,
    time: 0,
  };
  let W = 1, H = 1, fw = 1, fh = 1;
  const projected = new THREE.Vector3();

  function setSize(width, height) {
    W = Math.max(1, Math.round(width * px)); H = Math.max(1, Math.round(height * px));
    sceneRT.setSize(W, H);
    bloom.setSize(W, H);
    if (!lowEnd) dream.setSize(W / 2, H / 2);
    fw = Math.max(1, Math.ceil(W / 4)); fh = Math.max(1, Math.ceil(H / 4));
    for (const t of [fxA, fxB, fxC, fxD, fxR, fxS]) t.setSize(fw, fh);
    uExtract.uTexel.value.set(1 / fw, 1 / fh);
    uRays.uAspect.value = W / H;
    out.uniforms.uRes.value.set(W, H);
  }

  // 运行时降档：帧耗持续偏高时连同 renderer 一起调低内部分辨率
  function setPixelRatio(r) { px = r; setSize(size.x, size.y); }

  function run(material, target) {
    quad.material = material;
    renderer.setRenderTarget(target);
    quad.render(renderer);
  }

  function render() {
    renderer.setRenderTarget(sceneRT);
    renderer.render(scene, camera);   // 渲染到目标时不做色调映射，保持线性 HDR
    bloom.render(renderer, null, sceneRT);
    if (opt.dream) dream.render(renderer, null, sceneRT);

    const u = out.uniforms;
    u.uFlash.value = fx.flash; u.uZoom.value = fx.zoom; u.uTime.value = fx.time;
    if (!opt.fx) {
      u.uStreak.value = 0; u.uRays.value = 0;
    } else {
      const texel = 1 / fw;
      uExtract.tSrc.value = sceneRT.texture;
      run(extract, fxA);
      // 横向拉丝：1 / 6 / 30 像素三种步长
      uBlur.tSrc.value = fxA.texture; uBlur.uDir.value.set(texel, 0); run(blur, fxB);
      uBlur.tSrc.value = fxB.texture; uBlur.uDir.value.set(texel * 6, 0); run(blur, fxC);
      uBlur.tSrc.value = fxC.texture; uBlur.uDir.value.set(texel * 30, 0); run(blur, fxD);
      uStreak.tA.value = fxB.texture; uStreak.tB.value = fxC.texture; uStreak.tC.value = fxD.texture; run(streakMat, fxS);
      uRays.tSrc.value = fxA.texture;
      projected.copy(fx.world).project(camera);   // 世界坐标光源 → 屏幕 uv
      uRays.uCenter.value.set(projected.x * .5 + .5, projected.y * .5 + .5);
      uRays.uTime.value = fx.time;
      run(raysMat, fxR);
      u.uStreak.value = fx.streak; u.uRays.value = fx.rays;
      u.tStreak.value = fxS.texture; u.tRays.value = fxR.texture;
    }
    quad.material = out;
    renderer.setRenderTarget(null);
    quad.render(renderer);
  }

  setSize(size.x, size.y);
  return { bloom, dream, fx, opt, render, setSize, setPixelRatio, sceneRT, uniforms: out.uniforms, output: out };
}
