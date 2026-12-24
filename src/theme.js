// 配色主题。整场只有一个“主色”—— 默认的玫瑰粉。金色闪片、香槟高光、烛光等暖色点缀，以及白热的星芯、
// 树干、近黑的背景等中性色不随主题变（紫配金、蓝配金都成立，画面也始终有冷暖对比）。
//
// 主题 = 把全部主色在 OKLCH 里转一个色相：明度不变，彩度按色域宽窄折算（见 rotateHue），所以任何色相都成立 ——
// 预设只是挑好的几个色相，自定义色相（?hue=）走的是同一条路。默认主题不做任何变换，每个色值都与写死在各处时逐位相同。
//
//   ?theme=violet   预设配色（见 THEMES）
//   ?hue=310        自定义主色色相（OKLCH，0–360）

/* ————— 颜色 ————— */

// 一个主色：内部是线性 sRGB（着色器和 THREE.Color(r, g, b) 用的就是它），按需要输出各种写法
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const toLin = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
const toSrgb = c => c <= .0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - .055;
const glslNum = v => { const s = String(+v.toFixed(4)).replace(/^0\./, "."); return s.includes(".") ? s : s + "."; };   // 0.6 → ".6"，1 → "1."

export class Ink {
  // srgb：已知的 8 位值（未经变换的主题直接沿用，不经过一次往返舍入）
  constructor(lin, srgb = null) {
    this.srgb = srgb ?? lin.map(c => Math.round(clamp(toSrgb(c), 0, 1) * 255));
    this.lin = lin ?? this.srgb.map(c => toLin(c / 255));
    this.hex = (this.srgb[0] << 16) | (this.srgb[1] << 8) | this.srgb[2];   // 给 THREE.Color / 材质的 color
    this.css = "#" + this.hex.toString(16).padStart(6, "0");               // 给画布渐变 / CSS
    this.rgb = this.srgb.join(", ");                                       // 给 rgba() 与影棚贴图
    this.glsl = this.lin.map(glslNum).join(", ");                           // 给着色器：vec3(1., .6, .82)
  }
  rotate(delta) { return delta ? new Ink(rotateHue(this.lin, delta)) : this; }
}

const hex = v => new Ink(null, [v >> 16 & 255, v >> 8 & 255, v & 255]);
const lin = (r, g, b) => new Ink([r, g, b]);

// 线性 sRGB → OKLab → 线性 sRGB（Björn Ottosson 的参考矩阵）
const OK = [
  [.4122214708, .5363325363, .0514459929], [.2119034982, .6806995451, .1073969566], [.0883024619, .2817188376, .6299787005],
];
const LAB = [
  [.2104542553, .7936177850, -.0040720468], [1.9779984951, -2.4285922050, .4505937099], [.0259040371, .7827717662, -.8086757660],
];
const LMS = [
  [.3963377774, .2158037573], [-.1055613458, -.0638541728], [-.0894841775, -1.2914855480],
];
const RGB = [
  [4.0767416621, -3.3077115913, .2309699292], [-1.2684380046, 2.6097574011, -.3413193965], [-.0041960863, -.7034186147, 1.7076147010],
];
const mul = (m, v) => m.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
const toLab = rgb => mul(LAB, mul(OK, rgb).map(Math.cbrt));
const toRgb = lab => mul(RGB, LMS.map(m => (lab[0] + m[0] * lab[1] + m[1] * lab[2]) ** 3));

// 绕色相转 delta 度，明度不变。彩度按「相对彩度」折算：玫瑰粉在 sRGB 里已经贴着色域边缘，同样的彩度转到紫 / 蓝
// 会显得发灰，转到黄 / 绿又会过艳 —— 按「占该色相最大彩度的比例」缩放（VIVID）才均匀。折算后仍在色域外的话二分收回
const VIVID = .6;
function rotateHue(rgb, delta) {
  const [L, a, b] = toLab(rgb), C = Math.hypot(a, b);
  if (C < 1e-4) return rgb;   // 近似无彩色：色相没有意义
  const cap = Math.max(...rgb), h0 = Math.atan2(b, a), h1 = h0 + delta * Math.PI / 180;
  const at = (h, c) => toRgb([L, c * Math.cos(h), c * Math.sin(h)]);
  const fits = v => v.every(x => x >= -1e-5 && x <= cap + 1e-5);
  const maxChroma = h => {   // 这个明度、色相下 sRGB 里能取到的最大彩度
    let lo = 0, hi = .5;
    for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; fits(at(h, mid)) ? lo = mid : hi = mid; }
    return lo;
  };
  const c = Math.min(C * Math.pow(maxChroma(h1) / maxChroma(h0), VIVID), maxChroma(h1));
  return at(h1, c).map(x => clamp(x, 0, cap));
}

const toDeg = rad => (rad * 180 / Math.PI + 360) % 360;
const hueOf = ink => { const [, a, b] = toLab(ink.lin); return toDeg(Math.atan2(b, a)); };

/* ————— 角色色表（默认主题：玫瑰粉）—————
   数值就是原来写死在各处的颜色，按子系统分组。几个看起来几乎一样的粉（star / dustStar / trailStar）原本就差一点点，照原样保留 */

export const ROSE = {
  /* 背景、灯光、后期 */
  backdrop: hex(0x2a1017),             // 主体身后那团暗玫瑰（stage.js）
  skyTint: lin(.012, .036, .082),      // 夜空基底：深蓝夜幕（背景 shader，移植自上游极光暮雪主题）
  auroraA: lin(.12, .94, .66),         // 极光下缘：翡翠绿
  auroraB: lin(.20, .56, .98),         // 极光中段：冰蓝
  auroraC: lin(.68, .34, .94),         // 极光上缘：紫
  hemiSky: hex(0x5a2a44),              // 半球光的天光
  hemiGround: hex(0x0a0408),           // 半球光的地面色
  keyLight: hex(0xfff0f5),             // 主光：近白，带一点主色
  rimLight: hex(0xff9cc4),             // 轮廓光
  toneShadow: lin(1.02, .975, .985),   // 分离色调的暗部：沉下来的暖玫瑰（亮部的奶油金不变）
  flashColor: lin(1, .72, .78),        // 镜头闪白
  glowEdge: hex(0xffc3df),             // 柔光圆斑的边缘
  envTop: hex(0x24101c), envMid: hex(0x4a1a33), envHorizon: hex(0x0d0509), envFloor: hex(0x030203),   // 影棚环境的暗玫瑰基底
  envBox: [hex(0xffecf4), hex(0xffd6e8), hex(0xffaacd), hex(0xff78b4)],                             // 影棚的柔光箱

  /* 礼物 */
  heroBox: hex(0xf6e6ec), heroRibbon: hex(0xff6fa5),       // 珍珠白盒 + 玫瑰粉缎带
  blushBox: hex(0xf1bfd2), blushRibbon: hex(0xfff1f6),     // 粉盒 + 珍珠白缎带
  wineBox: hex(0x5a1030),                                  // 深色盒（配香槟金缎带）
  boxSheen: hex(0xffc9dc), ribbonSheen: hex(0xffe6ef),     // 珠光漆面 / 缎带的绒光
  dissolveGlow: lin(1, .5, .82),                           // 星尘凝形的前沿辉光
  giftLight: hex(0xffb6cf), bowLight: hex(0xffd0e0), innerGlow: hex(0xffd6e6),   // 盒内的光
  beam: lin(1, .45, .76),                                  // 开盖光柱
  spark: lin(1, .86, .94),                                 // 光柱里的星尘
  halo: hex(0xff9ec2), pearl: hex(0xfff1f6),               // 盒后柔光与它的亮芯
  groundGlow: hex(0xff8fb4), ringWave: hex(0xffa1c2),      // 地面光晕、开盖冲击环

  /* 入场与漩涡 */
  streak: lin(1, .68, .82),            // 汇聚星芒、彗尾粒子里的主色星
  wave: hex(0xffc4d0), rays: hex(0xffb4c0),                // 撞击涟漪、礼物背后的圣光
  star: lin(1, .64, .74),             // 星轨螺旋与地面星河里的主色星
  cometHalo: hex(0xffbccb), cometLight: hex(0xffc4dc),     // 彗头的柔光、彗星点光
  trailCore: lin(1, .95, .98), trailGlow: hex(0xff96b8), trailMist: hex(0xff6f9c), trailStar: lin(1, .66, .76),   // 彗尾光带与粒子

  /* 圣诞树 */
  needleDeep: lin(1, .18, .40), needlePale: lin(1, .63, .74),   // 针叶：内膛深色 → 外层浅色
  treeDust: lin(1, .82, .9),          // 树底光尘
  frostPoint: lin(1, .84, .9), starPoint: lin(1, .9, .95),      // 霜点、星芒（树尖爱心旁的小星共用）
  bulb: lin(1, .6, .82),              // 粉色灯泡，以及灯串照亮针叶的色调
  dustStar: lin(1, .66, .74),         // 星尘形态的浅色亮点
  front: lin(1, .8, .92), wire: lin(1, .8, .94), treeGlow: lin(1, .3, .62),   // 生长前沿、光线骨架、内透光
  growthRing: hex(0xff9cc6),          // 生长环
  baubleMetal: hex(0xf6b4c8), baublePearl: hex(0xfff5f9), baubleSheen: hex(0xffc9dd), baubleJewel: hex(0xe0166e),   // 彩球
  glint: lin(1, .93, .97),            // 彩球挂上时的星芒

  /* 缎带、爱心、氛围 */
  satin: hex(0xff7aa2),               // 树上的缎带
  flareCore: hex(0xfff0f6), garlandGlow: hex(0xff9cc6),   // 缎带牵引端的星芒与柔光
  heartDeep: lin(1, .2, .42), heartMid: lin(1, .5, .62), heartPale: lin(1, .84, .88),   // 爱心：底尖 → 中段 → 顶部
  heartGlow: hex(0xff8fbc), heartRays: hex(0xffb6c8),     // 爱心的柔光与背后的光芒
  candleRose: lin(1, .6, .66), orbRose: lin(1, .68, .76), // 烛光、上浮光点里掺的主色

  /* 烟花、雪、闪光 */
  fwHeartA: lin(1, .56, .70), fwHeartB: lin(1, .88, .92), // 爱心烟花
  fwRoseA: lin(1, .50, .66), fwRoseB: lin(1, .93, .91),   // 牡丹烟花
  snow: lin(1, .86, .93),
  flashGift: hex(0xffd7e6), flashBurst: hex(0xffc2da), flashHeart: hex(0xffa9cb),   // 开盒、爆散、爱心成形时的闪光

  /* 界面（style.css 里的默认值）*/
  uiAccent: hex(0xff8fb8), uiSoft: hex(0xffd2e2),         // 主色、浅色（光标、按钮文字、TO 行）
  uiKeyword: hex(0xff6e96), uiString: hex(0xffb9d3),      // 代码高亮：关键字、字符串
  uiLine: hex(0xffb6c8), uiInk: hex(0x140a10),            // 按钮描边、按钮底色
};

/* ————— 主题 ————— */

// 主色的 OKLCH 色相（以缎带为准）；?hue= 与滑杆用的都是它
export const ROSE_HUE = hueOf(ROSE.satin);

// 预设：hue 是主色的 OKLCH 色相，swatch 是选色面板里的色块。新增一种配色只要在这里加一行。
// sky 是该配色专属的夜空（背景 shader 的天幕基底与极光三色，线性 RGB）——与树色手工适配，
// 数值移植自上游对应主题（玫瑰粉≈极光暮雪、紫≈月华绯雪、冰蓝≈雪国童话、松绿≈松林暖夜、
// 鎏金≈黑金香槟、绯红≈玫瑰星云的暖红变体）；自定义色相（?hue=）仍按色相旋转推导夜空
const SKY = {
  rose:    { tint: [.012, .036, .082], a: [.12, .94, .66], b: [.20, .56, .98], c: [.68, .34, .94] },
  violet:  { tint: [.020, .016, .048], a: [.94, .46, .72], b: [.46, .56, .98], c: [.68, .34, .94] },
  ice:     { tint: [.014, .036, .068], a: [.38, .74, 1.00], b: [.70, .86, 1.00], c: [1.00, .82, .52] },
  pine:    { tint: [.012, .034, .044], a: [.16, .86, .52], b: [.22, .62, .72], c: [.92, .72, .38] },
  gold:    { tint: [.022, .018, .032], a: [.96, .74, .36], b: [.56, .46, .80], c: [.84, .44, .48] },
  crimson: { tint: [.042, .016, .020], a: [1.00, .45, .40], b: [1.00, .68, .38], c: [.86, .34, .52] },
};

// 预设：hue 是主色的 OKLCH 色相，swatch 是选色面板里的色块。新增一种配色只要在这里加一行
export const THEMES = [
  { id: "rose",    label: "玫瑰粉", hue: ROSE_HUE },
  { id: "violet",  label: "紫",     hue: 310 },
  { id: "ice",     label: "冰蓝",   hue: 250 },
  { id: "pine",    label: "松绿",   hue: 160 },
  { id: "gold",    label: "鎏金",   hue: 85 },
  { id: "crimson", label: "绯红",   hue: 24 },
].map(t => ({ ...t, swatch: createTheme(t.hue).uiAccent.css }));

// 某个主色色相下的全套角色色。玫瑰粉（delta = 0）直接就是 ROSE 本身
export function createTheme(hue) {
  const delta = hue - ROSE_HUE;
  if (Math.abs(delta) < 1e-9) return ROSE;
  const out = {};
  for (const [name, ink] of Object.entries(ROSE)) out[name] = Array.isArray(ink) ? ink.map(c => c.rotate(delta)) : ink.rotate(delta);
  return out;
}

// 预设主题的专属夜空：把 skyTint/auroraA/B/C 换成与树色手工适配的那套（玫瑰粉保持 ROSE 本身，角色表不做变换）
function applySky(colors, sky) {
  if (!sky || colors === ROSE) return colors;
  const out = { ...colors, skyTint: lin(...sky.tint), auroraA: lin(...sky.a), auroraB: lin(...sky.b), auroraC: lin(...sky.c) };
  return out;
}

// 地址里的配色：?theme=预设名，或 ?hue=色相；都没有就是玫瑰粉
export function readTheme(search) {
  const qs = new URLSearchParams(search), preset = THEMES.find(t => t.id === qs.get("theme")), hue = parseFloat(qs.get("hue"));
  if (preset) return { id: preset.id, label: preset.label, hue: preset.hue, colors: applySky(createTheme(preset.hue), SKY[preset.id]) };
  if (!Number.isNaN(hue)) return { id: "custom", label: "自定义", hue: (hue % 360 + 360) % 360, colors: createTheme(hue) };
  return { id: THEMES[0].id, label: THEMES[0].label, hue: ROSE_HUE, colors: ROSE };
}

// 换一种配色后的页面地址：其余查询参数原样保留，默认配色不带参数（地址保持干净）
export function themeUrl(href, id, hue = null) {
  const url = new URL(href);
  url.searchParams.delete("theme"); url.searchParams.delete("hue");
  if (hue !== null) url.searchParams.set("hue", String(Math.round(hue)));
  else if (id && id !== THEMES[0].id) url.searchParams.set("theme", id);
  return url;
}

// 把界面用的颜色写进 CSS 变量。style.css 里的默认值就是玫瑰粉；带配色参数打开时，加载页在脚本
// 就绪前先显示中性色（index.html 里的 .retheme），这里换成所选配色
export function applyCssTheme(th = TH, root = document.documentElement) {
  const s = root.style;
  s.setProperty("--accent", th.uiAccent.css); s.setProperty("--accent-soft", th.uiSoft.css);
  s.setProperty("--accent-strong", th.uiKeyword.css); s.setProperty("--accent-string", th.uiString.css);
  s.setProperty("--accent-rgb", th.uiAccent.rgb); s.setProperty("--line-rgb", th.uiLine.rgb);
  s.setProperty("--accent-ink-rgb", th.uiInk.rgb);
  root.classList.remove("retheme");
}

export const theme = readTheme(typeof location === "undefined" ? "" : location.search);
export const TH = theme.colors;   // 各模块取色用：TH.rimLight.hex / TH.beam.glsl / …
