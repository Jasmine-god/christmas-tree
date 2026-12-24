// 时光引擎 —— 北京时间 · 农历 · 二十四节气 · 中西与农历节日。
// 数据表与换算移植自 webgl-christmas-tree（PolyForm Noncommercial 1.0.0；上游自述
// 农历数据源自 MIT 的 jjonline/calendar.js，节气表与香港天文台校验）。
// 接缝：剥离了上游的三语引用（LANG/LANG_IDX），仅保留简中；另把上游的 8 主题推荐
// 映射成本项目的 6 主题（recommendTheme / RECOMMEND 表）。

/* —— 农历数据（1900–2100）—— */
const LUNAR_INFO=[0x04bd8,0x04ae0,0x0a570,0x054d5,0x0d260,0x0d950,0x16554,0x056a0,0x09ad0,0x055d2,0x04ae0,0x0a5b6,0x0a4d0,0x0d250,0x1d255,0x0b540,0x0d6a0,0x0ada2,0x095b0,0x14977,0x04970,0x0a4b0,0x0b4b5,0x06a50,0x06d40,0x1ab54,0x02b60,0x09570,0x052f2,0x04970,0x06566,0x0d4a0,0x0ea50,0x16a95,0x05ad0,0x02b60,0x186e3,0x092e0,0x1c8d7,0x0c950,0x0d4a0,0x1d8a6,0x0b550,0x056a0,0x1a5b4,0x025d0,0x092d0,0x0d2b2,0x0a950,0x0b557,0x06ca0,0x0b550,0x15355,0x04da0,0x0a5b0,0x14573,0x052b0,0x0a9a8,0x0e950,0x06aa0,0x0aea6,0x0ab50,0x04b60,0x0aae4,0x0a570,0x05260,0x0f263,0x0d950,0x05b57,0x056a0,0x096d0,0x04dd5,0x04ad0,0x0a4d0,0x0d4d4,0x0d250,0x0d558,0x0b540,0x0b6a0,0x195a6,0x095b0,0x049b0,0x0a974,0x0a4b0,0x0b27a,0x06a50,0x06d40,0x0af46,0x0ab60,0x09570,0x04af5,0x04970,0x064b0,0x074a3,0x0ea50,0x06b58,0x05ac0,0x0ab60,0x096d5,0x092e0,0x0c960,0x0d954,0x0d4a0,0x0da50,0x07552,0x056a0,0x0abb7,0x025d0,0x092d0,0x0cab5,0x0a950,0x0b4a0,0x0baa4,0x0ad50,0x055d9,0x04ba0,0x0a5b0,0x15176,0x052b0,0x0a930,0x07954,0x06aa0,0x0ad50,0x05b52,0x04b60,0x0a6e6,0x0a4e0,0x0d260,0x0ea65,0x0d530,0x05aa0,0x076a3,0x096d0,0x04afb,0x04ad0,0x0a4d0,0x1d0b6,0x0d250,0x0d520,0x0dd45,0x0b5a0,0x056d0,0x055b2,0x049b0,0x0a577,0x0a4b0,0x0aa50,0x1b255,0x06d20,0x0ada0,0x14b63,0x09370,0x049f8,0x04970,0x064b0,0x168a6,0x0ea50,0x06aa0,0x1a6c4,0x0aae0,0x092e0,0x0d2e3,0x0c960,0x0d557,0x0d4a0,0x0da50,0x05d55,0x056a0,0x0a6d0,0x055d4,0x052d0,0x0a9b8,0x0a950,0x0b4a0,0x0b6a6,0x0ad50,0x055a0,0x0aba4,0x0a5b0,0x052b0,0x0b273,0x06930,0x07337,0x06aa0,0x0ad50,0x14b55,0x04b60,0x0a570,0x054e4,0x0d160,0x0e968,0x0d520,0x0daa0,0x16aa6,0x056d0,0x04ae0,0x0a9d4,0x0a2d0,0x0d150,0x0f252,0x0d520];
const TERM_INFO='9778397bd097c36b0b6fc9274c91aa,97b6b97bd19801ec9210c965cc920e,97bcf97c3598082c95f8c965cc920f,97bd0b06bdb0722c965ce1cfcc920f,b027097bd097c36b0b6fc9274c91aa,97b6b97bd19801ec9210c965cc920e,97bcf97c359801ec95f8c965cc920f,97bd0b06bdb0722c965ce1cfcc920f,b027097bd097c36b0b6fc9274c91aa,97b6b97bd19801ec9210c965cc920e,97bcf97c359801ec95f8c965cc920f,97bd0b06bdb0722c965ce1cfcc920f,b027097bd097c36b0b6fc9274c91aa,9778397bd19801ec9210c965cc920e,97b6b97bd19801ec95f8c965cc920f,97bd09801d98082c95f8e1cfcc920f,97bd097bd097c36b0b6fc9210c8dc2,9778397bd197c36c9210c9274c91aa,97b6b97bd19801ec95f8c965cc920e,97bd09801d98082c95f8e1cfcc920f,97bd097bd097c36b0b6fc9210c8dc2,9778397bd097c36c9210c9274c91aa,97b6b97bd19801ec95f8c965cc920e,97bcf97c3598082c95f8e1cfcc920f,97bd097bd097c36b0b6fc9210c8dc2,9778397bd097c36c9210c9274c91aa,97b6b97bd19801ec9210c965cc920e,97bcf97c3598082c95f8c965cc920f,97bd097bd097c35b0b6fc920fb0722,9778397bd097c36b0b6fc9274c91aa,97b6b97bd19801ec9210c965cc920e,97bcf97c3598082c95f8c965cc920f,97bd097bd097c35b0b6fc920fb0722,9778397bd097c36b0b6fc9274c91aa,97b6b97bd19801ec9210c965cc920e,97bcf97c359801ec95f8c965cc920f,97bd097bd097c35b0b6fc920fb0722,9778397bd097c36b0b6fc9274c91aa,97b6b97bd19801ec9210c965cc920e,97bcf97c3598082c95f8c965cc920f,97bd097bd097c35b0b6fc920fb0722,9778397bd097c36b0b6fc9274c91aa,97b6b97bd19801ec9210c965cc920e,97bcf97c3598082c95f8c965cc920f,97bd097bd07f595b0b6fc920fb0722,9778397bd097c36b0b6fc9210c8dc2,9778397bd19801ec9210c9274c920e,97b6b97bd19801ec95f8c965cc920f,97bd07f5307f595b0b0bc920fb0722,7f0e397bd097c36b0b6fc9210c8dc2,9778397bd097c36c9210c9274c920e,97b6b97bd19801ec95f8c965cc920f,97bd07f5307f595b0b0bc920fb0722,7f0e397bd097c36b0b6fc9210c8dc2,9778397bd097c36c9210c9274c91aa,97b6b97bd19801ec9210c965cc920e,97bd07f1487f595b0b0bc920fb0722,7f0e397bd097c36b0b6fc9210c8dc2,9778397bd097c36b0b6fc9274c91aa,97b6b97bd19801ec9210c965cc920e,97bcf7f1487f595b0b0bb0b6fb0722,7f0e397bd097c35b0b6fc920fb0722,9778397bd097c36b0b6fc9274c91aa,97b6b97bd19801ec9210c965cc920e,97bcf7f1487f595b0b0bb0b6fb0722,7f0e397bd097c35b0b6fc920fb0722,9778397bd097c36b0b6fc9274c91aa,97b6b97bd19801ec9210c965cc920e,97bcf7f1487f531b0b0bb0b6fb0722,7f0e397bd097c35b0b6fc920fb0722,9778397bd097c36b0b6fc9274c91aa,97b6b97bd19801ec9210c965cc920e,97bcf7f1487f531b0b0bb0b6fb0722,7f0e397bd07f595b0b6fc920fb0722,9778397bd097c36b0b6fc9274c91aa,97b6b97bd19801ec9210c9274c920e,97bcf7f0e47f531b0b0bb0b6fb0722,7f0e397bd07f595b0b0bc920fb0722,9778397bd097c36b0b6fc9210c91aa,97b6b97bd197c36c9210c9274c920e,97bcf7f0e47f531b0b0bb0b6fb0722,7f0e397bd07f595b0b0bc920fb0722,9778397bd097c36b0b6fc9210c8dc2,9778397bd097c36c9210c9274c920e,97b6b7f0e47f531b0723b0b6fb0722,7f0e37f5307f595b0b0bc920fb0722,7f0e397bd097c36b0b6fc9210c8dc2,9778397bd097c36b0b70c9274c91aa,97b6b7f0e47f531b0723b0b6fb0721,7f0e37f1487f595b0b0bb0b6fb0722,7f0e397bd097c35b0b6fc9210c8dc2,9778397bd097c36b0b6fc9274c91aa,97b6b7f0e47f531b0723b0b6fb0721,7f0e27f1487f595b0b0bb0b6fb0722,7f0e397bd097c35b0b6fc920fb0722,9778397bd097c36b0b6fc9274c91aa,97b6b7f0e47f531b0723b0b6fb0721,7f0e27f1487f531b0b0bb0b6fb0722,7f0e397bd097c35b0b6fc920fb0722,9778397bd097c36b0b6fc9274c91aa,97b6b7f0e47f531b0723b0b6fb0721,7f0e27f1487f531b0b0bb0b6fb0722,7f0e397bd097c35b0b6fc920fb0722,9778397bd097c36b0b6fc9274c91aa,97b6b7f0e47f531b0723b0b6fb0721,7f0e27f1487f531b0b0bb0b6fb0722,7f0e397bd07f595b0b0bc920fb0722,9778397bd097c36b0b6fc9274c91aa,97b6b7f0e47f531b0723b0787b0721,7f0e27f0e47f531b0b0bb0b6fb0722,7f0e397bd07f595b0b0bc920fb0722,9778397bd097c36b0b6fc9210c91aa,97b6b7f0e47f149b0723b0787b0721,7f0e27f0e47f531b0723b0b6fb0722,7f0e397bd07f595b0b0bc920fb0722,9778397bd097c36b0b6fc9210c8dc2,977837f0e37f149b0723b0787b0721,7f07e7f0e47f531b0723b0b6fb0722,7f0e37f5307f595b0b0bc920fb0722,7f0e397bd097c35b0b6fc9210c8dc2,977837f0e37f14998082b0787b0721,7f07e7f0e47f531b0723b0b6fb0721,7f0e37f1487f595b0b0bb0b6fb0722,7f0e397bd097c35b0b6fc9210c8dc2,977837f0e37f14998082b0787b06bd,7f07e7f0e47f531b0723b0b6fb0721,7f0e27f1487f531b0b0bb0b6fb0722,7f0e397bd097c35b0b6fc920fb0722,977837f0e37f14998082b0787b06bd,7f07e7f0e47f531b0723b0b6fb0721,7f0e27f1487f531b0b0bb0b6fb0722,7f0e397bd07f595b0b0bc920fb0722,977837f0e37f14998082b0787b06bd,7f07e7f0e47f149b0723b0787b0721,7f0e27f0e47f531b0723b0b6fb0722,7f0e397bd07f595b0b0bc920fb0722,977837f0e37f14998082b0723b06bd,7f07e7f0e37f149b0723b0787b0721,7f0e27f0e47f531b0723b0b6fb0722,7f0e397bd07f595b0b0bc920fb0722,977837f0e37f14898082b0723b02d5,7ec967f0e37f14998082b0787b0721,7f07e7f0e47f531b0723b0b6fb0722,7f0e37f1487f595b0b0bb0b6fb0722,7f0e37f0e37f14898082b0723b02d5,7ec967f0e37f14998082b0787b0721,7f07e7f0e47f531b0723b0b6fb0722,7f0e37f1487f531b0b0bb0b6fb0722,7f0e37f0e37f14898082b0723b02d5,7ec967f0e37f14998082b0787b06bd,7f07e7f0e47f531b0723b0b6fb0721,7f0e37f1487f531b0b0bb0b6fb0722,7f0e37f0e37f14898082b072297c35,7ec967f0e37f14998082b0787b06bd,7f07e7f0e47f531b0723b0b6fb0721,7f0e27f1487f531b0b0bb0b6fb0722,7f0e37f0e37f14898082b072297c35,7ec967f0e37f14998082b0787b06bd,7f07e7f0e47f531b0723b0b6fb0721,7f0e27f1487f531b0b0bb0b6fb0722,7f0e37f0e366aa89801eb072297c35,7ec967f0e37f14998082b0787b06bd,7f07e7f0e47f149b0723b0787b0721,7f0e27f1487f531b0b0bb0b6fb0722,7f0e37f0e366aa89801eb072297c35,7ec967f0e37f14998082b0723b06bd,7f07e7f0e47f149b0723b0787b0721,7f0e27f0e47f531b0723b0b6fb0722,7f0e37f0e366aa89801eb072297c35,7ec967f0e37f14898082b0723b02d5,7f07e7f0e37f14998082b0787b0721,7f07e7f0e47f531b0723b0b6fb0722,7f0e36665b66aa89801e9808297c35,665f67f0e37f14898082b0723b02d5,7ec967f0e37f14998082b0787b0721,7f07e7f0e47f531b0723b0b6fb0722,7f0e36665b66a449801e9808297c35,665f67f0e37f14898082b0723b02d5,7ec967f0e37f14998082b0787b06bd,7f07e7f0e47f531b0723b0b6fb0721,7f0e36665b66a449801e9808297c35,665f67f0e37f14898082b072297c35,7ec967f0e37f14998082b0787b06bd,7f07e7f0e47f531b0723b0b6fb0721,7f0e26665b66a449801e9808297c35,665f67f0e37f1489801eb072297c35,7ec967f0e37f14998082b0787b06bd,7f07e7f0e47f531b0723b0b6fb0721,7f0e27f1487f531b0b0bb0b6fb0722'.split(',');

const _lmd = (y) => (LUNAR_INFO[y - 1900] & 0xf);
const _ldays = (y) => (_lmd(y) ? ((LUNAR_INFO[y - 1900] & 0x10000) ? 30 : 29) : 0);
const _mdays = (y, m) => ((LUNAR_INFO[y - 1900] & (0x10000 >> m)) ? 30 : 29);
function _lYearDays(y) { let s = 348; for (let i = 0x8000; i > 0x8; i >>= 1) s += (LUNAR_INFO[y - 1900] & i) ? 1 : 0; return s + _ldays(y); }
function solar2lunar(y, m, d) {
  if (y < 1900 || y > 2100) return null;
  let offset = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1900, 0, 31)) / 86400000);
  if (offset < 0) return null;
  let i, temp = 0;
  for (i = 1900; i < 2101 && offset > 0; i++) { temp = _lYearDays(i); offset -= temp; }
  if (offset < 0) { offset += temp; i--; }
  const lYear = i, leap = _lmd(i); let isLeap = false;
  for (i = 1; i < 13 && offset > 0; i++) {
    if (leap > 0 && i === leap + 1 && !isLeap) { --i; isLeap = true; temp = _ldays(lYear); }
    else temp = _mdays(lYear, i);
    if (isLeap && i === leap + 1) isLeap = false;
    offset -= temp;
  }
  if (offset === 0 && leap > 0 && i === leap + 1) { if (isLeap) isLeap = false; else { isLeap = true; --i; } }
  if (offset < 0) { offset += temp; --i; }
  return { lYear, lMonth: i, lDay: offset + 1, isLeap };
}
function lunar2solar(ly, lm, ld, isLeap) {
  if (ly < 1900 || ly > 2100) return null;
  let offset = 0;
  for (let y = 1900; y < ly; y++) offset += _lYearDays(y);
  const leap = _lmd(ly);
  for (let m = 1; m < lm; m++) { offset += _mdays(ly, m); if (leap > 0 && m === leap) offset += _ldays(ly); }
  if (isLeap) offset += _mdays(ly, lm);
  offset += ld - 1;
  const D = new Date(Date.UTC(1900, 0, 31) + offset * 86400000 + 8 * 3600000);
  return { y: D.getUTCFullYear(), m: D.getUTCMonth() + 1, d: D.getUTCDate() };
}
const _termCache = {};
function termDay(y, n) { // n: 1..24（小寒=1 … 冬至=24）
  if (y < 1900 || y > 2100) return 0;
  let arr = _termCache[y];
  if (!arr) { const s = TERM_INFO[y - 1900]; arr = _termCache[y] = []; for (let i = 0; i < s.length; i += 5) { const h = parseInt('0x' + s.slice(i, i + 5)).toString(); arr.push(+h[0], +h.slice(1, 3), +h[3], +h.slice(4, 6)); } }
  return arr[n - 1];
}
const BJ_OFF = 8 * 3600000;
function bjParts(ms) { const D = new Date(ms + BJ_OFF); return { y: D.getUTCFullYear(), m: D.getUTCMonth() + 1, d: D.getUTCDate(), h: D.getUTCHours(), mi: D.getUTCMinutes(), s: D.getUTCSeconds(), dow: D.getUTCDay() }; }
function bjMidnight(y, m, d) { return Date.UTC(y, m - 1, d) - BJ_OFF; }
function dowOf(y, m, d) { return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); }
function nthWeekday(y, m, wd, n) { const first = dowOf(y, m, 1); return 1 + ((wd - first + 7) % 7) + (n - 1) * 7; }

/* —— 节日表（名称 / 问候取简中列）—— */
const TERM_NAMES = ['小寒','大寒','立春','雨水','惊蛰','春分','清明','谷雨','立夏','小满','芒种','夏至','小暑','大暑','立秋','处暑','白露','秋分','寒露','霜降','立冬','小雪','大雪','冬至'];
const TERM_GREET = { 6: 'greetQingming', 23: 'greetWinterSolstice' };

const FEST_NAMES = {
  newyear: ['元旦'], valentine: ['情人节'], womens: ['妇女节'], arbor: ['植树节'],
  aprilfool: ['愚人节'], earth: ['世界地球日'], book: ['世界读书日'], labor: ['劳动节'],
  youth: ['青年节'], nurse: ['护士节'], mother: ['母亲节'], love520: ['520 表白日'],
  children: ['儿童节'], environment: ['世界环境日'], father: ['父亲节'], party: ['建党节'],
  army: ['建军节'], teacher: ['教师节'], national: ['国庆节'], programmer: ['程序员节'],
  halloweenEve: ['万圣夜'], singles: ['光棍节'], thanks: ['感恩节'], xmasEve: ['平安夜'],
  xmas: ['圣诞节'], boxing: ['节礼日'], nye: ['跨年夜'], spring: ['春节'],
  lantern: ['元宵节'], dragon: ['龙抬头'], duanwu: ['端午节'], qixi: ['七夕'],
  zhongyuan: ['中元节'], midautumn: ['中秋节'], chongyang: ['重阳节'], hanyi: ['寒衣节'],
  xiayuan: ['下元节'], laba: ['腊八节'], xiaonian: ['小年'], chuxi: ['除夕'],
};
const FEST_GREETS = {
  greetXmas: ['圣诞快乐 · 愿你被这个世界温柔以待'],
  greetXmasEve: ['平安夜 · 今夜有雪，也有好梦'],
  greetNye: ['跨年夜 · 把旧的遗憾交给雪，把新的期待交给光'],
  greetNewyear: ['元旦 · 新的一年，从这一棵树开始'],
  greetSpring: ['春节快乐 · 岁岁常欢愉，年年皆胜意'],
  greetLantern: ['元宵节 · 灯火可亲，团圆可期'],
  greetQixi: ['七夕 · 星河作桥，想念的人终会相见'],
  greetMid: ['中秋 · 月圆人安，天涯共此时'],
  greetChongyang: ['重阳 · 登高望远，岁岁安康'],
  greetDuanwu: ['端午 · 安康顺遂，岁岁无忧'],
  greetQingming: ['清明 · 风清景明，慎终追远'],
  greetWinterSolstice: ['冬至 · 长夜将尽，暖意渐生'],
  greetValentine: ['情人节 · 愿有爱可依，有梦可追'],
  greetThanks: ['感恩节 · 谢谢你出现在这一年里'],
  greetChildren: ['儿童节 · 愿你看遍山河，仍觉得人间值得'],
  greetNational: ['国庆节 · 山河锦绣，国泰民安'],
  greetHalloween: ['万圣夜 · 今夜点灯，不给糖就捣蛋'],
  greetMother: ['母亲节 · 愿岁月温柔，母亲安康'],
  greetFather: ['父亲节 · 愿他肩膀轻松，笑容常驻'],
  greetDay: ['愿今天有光，也有好心情'],
};
const _SOLAR_FIXED = [
  ['newyear',1,1,'greetNewyear'], ['valentine',2,14,'greetValentine'], ['womens',3,8], ['arbor',3,12], ['aprilfool',4,1],
  ['earth',4,22], ['book',4,23], ['labor',5,1], ['youth',5,4], ['nurse',5,12], ['love520',5,20,'greetValentine'],
  ['children',6,1,'greetChildren'], ['environment',6,5], ['party',7,1], ['army',8,1], ['teacher',9,10],
  ['national',10,1,'greetNational'], ['programmer',10,24], ['halloweenEve',10,31,'greetHalloween'], ['singles',11,11],
  ['xmasEve',12,24,'greetXmasEve'], ['xmas',12,25,'greetXmas'], ['boxing',12,26], ['nye',12,31,'greetNye'],
];
const _LUNAR_FIXED = [
  ['spring',1,1,'greetSpring'], ['lantern',1,15,'greetLantern'], ['dragon',2,2], ['duanwu',5,5,'greetDuanwu'],
  ['qixi',7,7,'greetQixi'], ['zhongyuan',7,15], ['midautumn',8,15,'greetMid'], ['chongyang',9,9,'greetChongyang'],
  ['hanyi',10,1], ['xiayuan',10,15], ['laba',12,8], ['xiaonian',12,23],
];
const _FEST_CACHE = {};
function getYearFestivals(y) {
  if (_FEST_CACHE[y]) return _FEST_CACHE[y];
  const out = [];
  const add = (k, m, d, greet, kind) => { out.push({ k, m, d, y, greet: greet || '', kind: kind || 'solar', ts: bjMidnight(y, m, d), dow: dowOf(y, m, d) }); };
  for (const r of _SOLAR_FIXED) add(r[0], r[1], r[2], r[3], 'solar');
  add('mother', 5, nthWeekday(y, 5, 0, 2), 'greetMother', 'dyn');
  add('father', 6, nthWeekday(y, 6, 0, 3), 'greetFather', 'dyn');
  add('thanks', 11, nthWeekday(y, 11, 4, 4), 'greetThanks', 'dyn');
  if (y >= 1900 && y <= 2100) {
    for (let n = 1; n <= 24; n++) add('term_' + (n - 1), Math.ceil(n / 2), termDay(y, n), TERM_GREET[n - 1] || '', 'term');
    for (const ly of [y - 1, y]) {
      if (ly < 1900) continue;
      for (const r of _LUNAR_FIXED) { const d = lunar2solar(ly, r[1], r[2]); if (d && d.y === y) add(r[0], d.m, d.d, r[3], 'lunar'); }
      const cx = lunar2solar(ly, 12, _mdays(ly, 12));
      if (cx && cx.y === y) add('chuxi', cx.m, cx.d, 'greetSpring', 'lunar');
    }
  }
  out.sort((a, b) => a.ts - b.ts);
  _FEST_CACHE[y] = out;
  return out;
}
function festName(e) {
  if (e.kind === 'term') return TERM_NAMES[+e.k.slice(5)];
  const n = FEST_NAMES[e.k]; return n ? n[0] : e.k;
}
function festGreet(e) { const g = FEST_GREETS[e.greet] || FEST_GREETS.greetDay; return g[0]; }
function todaysFestivals(nowMs) {
  const b = bjParts(nowMs);
  return getYearFestivals(b.y).filter(e => e.m === b.m && e.d === b.d);
}
function mainFestOf(list) { return list.find(e => e.kind !== 'term') || list[0] || null; }
function upcomingFestivals(nowMs, count) {
  const b = bjParts(nowMs), out = [];
  for (const y of [b.y, b.y + 1, b.y + 2]) {
    for (const e of getYearFestivals(y)) {
      if (e.ts + 86400000 <= nowMs) continue;
      if (out.some(o => o.k === e.k && o.y === e.y)) continue;
      out.push(e);
      if (out.length >= (count || 6)) return out;
    }
  }
  return out;
}

/* —— 农历表述 —— */
const _GZ_STEM = '甲乙丙丁戊己庚辛壬癸';
const _GZ_BRANCH = '子丑寅卯辰巳午未申酉戌亥';
const _LM_CN = ['正','二','三','四','五','六','七','八','九','十','冬','腊'];
function _ldCn(d) { const n1 = '一二三四五六七八九十'; if (d <= 10) return '初' + (d === 10 ? '十' : n1[d - 1]); if (d < 20) return '十' + n1[d - 11]; if (d === 20) return '二十'; if (d < 30) return '廿' + n1[d - 21]; return '三十'; }
function lunarText(l) {
  if (!l) return '';
  const gz = _GZ_STEM[((l.lYear - 4) % 10 + 10) % 10] + _GZ_BRANCH[((l.lYear - 4) % 12 + 12) % 12];
  return gz + '年 ' + (l.isLeap ? '闰' : '') + _LM_CN[l.lMonth - 1] + '月' + _ldCn(l.lDay);
}
function wdLabel(dow) { return '周' + '日一二三四五六'[dow]; }

/* —— 时段与本项目的主题推荐（上游按时段/节日换它的 8 主题；这里映射到本项目 6 主题）—— */
function periodKey(h) { return h >= 5 && h < 9 ? 'dawn' : h < 13 ? 'morning' : h < 17 ? 'afternoon' : h < 19 ? 'dusk' : h < 23 ? 'night' : 'late'; }
const _PERIOD_LABEL = { dawn: '清晨', morning: '上午', afternoon: '午后', dusk: '黄昏', night: '夜晚', late: '深夜' };
function periodLabel(h) { return _PERIOD_LABEL[periodKey(h)]; }

// 节日 → 本项目主题（未列出的节日与平常日子用玫瑰粉默认）
const RECOMMEND = {
  xmasEve: 'pine', xmas: 'pine', boxing: 'pine',
  nye: 'gold', newyear: 'gold',
  valentine: 'rose', love520: 'rose', qixi: 'rose',
  spring: 'crimson', chuxi: 'crimson', lantern: 'crimson',
  midautumn: 'gold', duanwu: 'pine',
};
export function recommendTheme(nowMs) {
  const b = bjParts(nowMs), todays = todaysFestivals(nowMs);
  const fest = mainFestOf(todays);
  if (fest && RECOMMEND[fest.k]) return RECOMMEND[fest.k];
  if (b.m === 12 && b.d >= 10) return 'pine';   // 圣诞季（上游在 12/10 之后进入冬夜主题，这里取松绿）
  if (b.m === 1 && b.d <= 3) return 'gold';     // 元旦档
  return 'rose';
}

export {
  LUNAR_INFO, bjParts, bjMidnight, solar2lunar, lunar2solar, termDay,
  getYearFestivals, festName, festGreet, todaysFestivals, mainFestOf, upcomingFestivals,
  lunarText, wdLabel, periodLabel, periodKey,
};
