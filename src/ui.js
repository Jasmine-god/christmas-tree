// 左侧代码编辑器 + 右侧祝福面板 + 配色选择。
// 前两者都按主时钟 T 渲染（可跳过/重播），内部只做最小 DOM 差量更新。

import {
  CODE_LINES, T_MERRY, MERRY_STEP, T_TO, T_FROM, BLESSING_LINES, BLESSING_STARTS, BLESSING_CPS,
} from "./timeline.js";
import { personal } from "./personal.js";
import { bjParts, solar2lunar, lunarText, todaysFestivals, mainFestOf, festName, wdLabel } from "./calendar.js";

const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const KEYWORD = /^(const|await|new)\b/;

// 极简分词：注释 / 字符串 / 关键字 / 标识符 / 其余
function tokenize(src) {
  const out = []; let i = 0;
  while (i < src.length) {
    if (src.startsWith("//", i)) { out.push({ c: "cm", t: src.slice(i) }); break; }
    if (src[i] === '"') {
      const j = src.indexOf('"', i + 1); const end = j < 0 ? src.length : j + 1;
      out.push({ c: "st", t: src.slice(i, end) }); i = end; continue;
    }
    const rest = src.slice(i);
    const kw = rest.match(KEYWORD);
    if (kw) { out.push({ c: "kw", t: kw[0] }); i += kw[0].length; continue; }
    const id = rest.match(/^[A-Za-z_][\w$]*/);
    if (id) { out.push({ c: "id", t: id[0] }); i += id[0].length; continue; }
    out.push({ c: "pn", t: src[i] }); i++;
  }
  return out;
}

function renderTokens(tokens, n) {
  let html = "", left = n;
  for (const tk of tokens) {
    if (left <= 0) break;
    const take = Math.min(tk.t.length, left);
    html += `<i class="tk-${tk.c}">${esc(tk.t.slice(0, take))}</i>`;
    left -= take;
  }
  return html;
}

export function createEditor(root) {
  const tab = document.createElement("div"); tab.className = "ed-tab"; tab.textContent = "noel.js";
  const code = document.createElement("div"); code.className = "ed-code";
  const caret = document.createElement("span"); caret.className = "caret";
  root.append(tab, code);
  const rows = CODE_LINES.map(l => {
    const row = document.createElement("div"); row.className = "ed-row";
    const num = document.createElement("span"); num.className = "ed-num"; num.textContent = l.no;
    const body = document.createElement("span"); body.className = "ed-body";
    const text = document.createElement("span"); body.append(text);
    row.append(num, body); code.append(row);
    return { row, body, text, tokens: tokenize(l.src), len: l.src.length, start: l.t, cps: l.cps, chars: -1, n: 0 };
  });

  function sync(T) {
    root.classList.toggle("finished", T >= T_MERRY - .35);
    // 先统一计算每行的可见字数，再一次性渲染（单遍渲染，避免正文重绘把光标抹掉）
    rows.forEach(r => {
      r.n = r.start < T && r.cps > 0 ? Math.min(r.len, Math.floor((T - r.start) * r.cps)) : 0;
    });
    const typing = rows.findIndex(r => r.n > 0 && r.n < r.len);
    const current = rows.reduce((acc, r, i) => r.n > 0 ? i : acc, -1);
    rows.forEach(r => {
      r.row.classList.toggle("on", T >= r.start && (r.n > 0 || r.len === 0));
      if (r.n !== r.chars) {
        r.chars = r.n;
        r.text.innerHTML = renderTokens(r.tokens, r.n);
      }
    });
    const active = rows[typing >= 0 ? typing : current]?.body;
    if (active && caret.parentNode !== active) active.append(caret);
    if (!active) caret.remove();
  }
  return { sync };
}

export function createMessage(root) {
  const merry = document.createElement("h2"); merry.className = "msg-merry";
  const letters = [..."Merry Christmas"].map(ch => {
    const s = document.createElement("span"); s.textContent = ch; s.style.whiteSpace = "pre";
    merry.append(s); return s;
  });
  const to = document.createElement("div"); to.className = "msg-to"; to.textContent = "TO:" + (personal.to || "亲爱的你");
  const list = document.createElement("div"); list.className = "msg-lines";
  const caret = document.createElement("span"); caret.className = "caret";
  const rows = BLESSING_LINES.map(src => {
    const row = document.createElement("div"); row.className = "msg-line";
    const body = document.createElement("span"); row.append(body); list.append(row);
    return { row, body, len: src.length, chars: -1 };
  });
  // 署名行：链接里带 from 才出现，祝福写完后淡入（timeline.js 的 T_FROM）
  const fromRow = personal.from
    ? Object.assign(document.createElement("div"), { className: "msg-from", textContent: "—— 来自 " + personal.from })
    : null;
  root.append(merry, to, list);
  if (fromRow) root.append(fromRow);

  function sync(T) {
    letters.forEach((s, i) => s.classList.toggle("in", T >= T_MERRY + i * MERRY_STEP));
    to.classList.toggle("in", T >= T_TO);
    if (fromRow) fromRow.classList.toggle("in", T >= T_FROM);
    // 先统一计算每行的可见字数，再渲染（避免逐行累加状态造成多行光标）
    rows.forEach((r, i) => {
      const st = BLESSING_STARTS[i];
      r.n = st < T ? Math.min(r.len, Math.floor((T - st) * BLESSING_CPS)) : 0;
    });
    const typing = rows.findIndex(r => r.n > 0 && r.n < r.len);
    rows.forEach((r, i) => {
      r.row.classList.toggle("on", r.n > 0);
      if (r.n !== r.chars) {
        r.chars = r.n;
        r.body.textContent = BLESSING_LINES[i].slice(0, r.n);
      }
    });
    const active = rows[typing]?.row;
    if (active && caret.parentNode !== active) active.append(caret);
    if (!active) caret.remove();
  }
  return { sync };
}

// 预设色块 + 自定义色相滑杆（起始页与开播后的选色面板共用）。
// onPick(预设 id) 或 onPick(null, 色相)：由外层决定是立即换色，还是只改选中态。
// accentAt(hue)：某个色相下的整套角色色（theme.js 的 createTheme）
function createColorControls({ themes, current, accentAt, onPick }) {
  const swatches = document.createElement("div"); swatches.className = "swatches";
  const dots = themes.map(t => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "swatch"; b.style.setProperty("--c", t.swatch);
    b.title = t.label; b.setAttribute("aria-label", t.label); b.dataset.theme = t.id;
    b.addEventListener("click", () => onPick(t.id));
    swatches.append(b); return b;
  });
  const custom = document.createElement("label"); custom.className = "hue";
  const name = document.createElement("span"); name.textContent = "自定义";
  const slider = document.createElement("input");
  slider.type = "range"; slider.min = 0; slider.max = 360; slider.step = 1; slider.setAttribute("aria-label", "自定义色相");
  custom.append(name, slider);

  function sync(sel) {   // 当前配色：预设就点亮对应的色块；自定义则滑杆停在它的色相上
    dots.forEach(d => d.setAttribute("aria-pressed", String(d.dataset.theme === sel.id)));
    slider.value = Math.round(sel.hue);
    slider.style.setProperty("--c", accentAt(sel.hue).uiAccent.css);
  }
  slider.addEventListener("input", () => slider.style.setProperty("--c", accentAt(+slider.value).uiAccent.css));
  // 松手（或停止按键 350ms）后才回调：拖动时 change 只在松手时触发，键盘方向键则每按一下都触发，防抖免得连按连刷
  let applyTimer = 0;
  slider.addEventListener("change", () => {
    clearTimeout(applyTimer);
    applyTimer = setTimeout(() => onPick(null, +slider.value), 350);
  });
  sync(current);
  return { swatches, custom, sync };
}

// 开播后的选色面板：挂在按钮栏里、浮在按钮上方。选中即换色（见 main.js）
export function createPalette(root, { themes, current, accentAt, pick }) {
  const panel = document.createElement("div"); panel.className = "palette"; panel.hidden = true;
  const controls = createColorControls({ themes, current, accentAt, onPick: pick });
  panel.append(controls.swatches, controls.custom);
  root.append(panel);
  return {
    panel,
    toggle(open) {   // 不传参：开 ↔ 关；传布尔值：强制
      panel.hidden = typeof open === "boolean" ? !open : !panel.hidden;
      return !panel.hidden;
    },
    sync: controls.sync,
  };
}

// 右上角日期牌：日期 · 星期 · 农历 · 节日（北京时间口径与上游一致；跨天时刷新）
export function createDateChip(root) {
  const chip = document.createElement("div"); chip.className = "date-chip";
  root.append(chip);
  let dayKey = 0;
  function sync() {
    const now = Date.now();
    const b = bjParts(now);
    const key = b.y * 10000 + b.m * 100 + b.d;
    if (key === dayKey) return;
    dayKey = key;
    const lun = solar2lunar(b.y, b.m, b.d);
    const fest = mainFestOf(todaysFestivals(now));
    chip.textContent = `${b.m}月${b.d}日 ${wdLabel(b.dow)} · ${lunarText(lun)}` + (fest ? ` · ${festName(fest)}` : "");
  }
  sync();
  setInterval(sync, 30000);
  return chip;
}

// 起始页：先选色再开播。色块 / 滑杆只改选中态、并给卡片染上预览色，不刷新页面；
// 「开启祝福」时把选中的配色交给 start（main.js 决定直接开播还是带 start=1 跳转）。
// recommended：今天推荐的配色 id（节日/日期感知，calendar.js 的 recommendTheme），无 URL 参数时预选它
export function createIntro(root, { themes, current, accentAt, start, recommended = null }) {
  const intro = document.createElement("section"); intro.className = "intro"; intro.hidden = true;
  intro.setAttribute("role", "dialog"); intro.setAttribute("aria-label", "选择配色并开启祝福");
  const card = document.createElement("div"); card.className = "intro-card";
  const star = document.createElement("div"); star.className = "intro-star"; star.textContent = "✦";
  const title = document.createElement("h1"); title.className = "intro-title"; title.textContent = "NoelGreetings";
  const sub = document.createElement("p"); sub.className = "intro-sub"; sub.textContent = "选一种颜色，开启祝福";
  const reco = recommended && recommended !== current.id ? themes.find(t => t.id === recommended) : null;
  const recoEl = reco ? document.createElement("p") : null;
  if (recoEl) { recoEl.className = "intro-reco"; recoEl.textContent = `今日推荐 ✦ ${reco.label}`; }
  const go = document.createElement("button"); go.id = "startButton"; go.className = "ghost intro-start"; go.type = "button";
  go.innerHTML = "开启祝福 <span>✦</span>";

  let selected = reco ? { id: reco.id, hue: reco.hue } : { id: current.id, hue: current.hue };
  const controls = createColorControls({
    themes, current: selected, accentAt,
    onPick: (id, hue) => select(id ? { id, hue: themes.find(t => t.id === id).hue } : { id: "custom", hue }),
  });
  function select(sel) {
    selected = sel;
    controls.sync(sel);
    const th = accentAt(sel.hue);   // 卡片局部预览：星星、按钮、标题光晕跟着选中的颜色走，页面其它部分不变
    card.style.setProperty("--accent", th.uiAccent.css);
    card.style.setProperty("--accent-soft", th.uiSoft.css);
    card.style.setProperty("--accent-rgb", th.uiAccent.rgb);
  }
  go.addEventListener("click", () => start(selected));
  card.append(star, title, sub);
  if (recoEl) card.append(recoEl);
  card.append(controls.swatches, controls.custom, go);
  intro.append(card);
  root.append(intro);
  select(selected);

  return {
    show() { intro.hidden = false; },
    hide() {   // 淡出后移除，场景从同一帧接着演
      intro.classList.add("out");
      setTimeout(() => intro.remove(), 450);
    },
  };
}
