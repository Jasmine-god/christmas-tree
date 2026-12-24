// 一封信 —— 信封 → 信纸滑出 → 正文逐字书写的浮层。
// DOM 结构、CSS 视觉与 openLetter/startLetterTyping 状态机移植自 webgl-christmas-tree
// （PolyForm Noncommercial 1.0.0）的 .lt-backdrop/.lt-modal/.lt-env/.lt-paper 三件套。
// 接缝：el(id) 换成创建时的直接引用；信头元数据先用本地日期（农历与节日由 calendar.js 在 Phase 2 补入）；
// 开信音效用 music.chime()（本项目八音盒音色），触感反馈沿用 navigator.vibrate。

import { personal } from "./personal.js";
import { bjParts, solar2lunar, lunarText, todaysFestivals, mainFestOf, festName, wdLabel, periodLabel } from "./calendar.js";

const REDUCE = matchMedia("(prefers-reduced-motion: reduce)").matches;

// 触感反馈：只在真实用户手势里调用（自动化脚本里 vibrate 会被浏览器拦截并记一条控制台错误）
function haptic(ms) { try { if (navigator.userActivation && navigator.userActivation.isActive) navigator.vibrate(ms); } catch (e) {} }

export function createLetter(mount, { chime } = {}) {
  const backdrop = document.createElement("div"); backdrop.className = "lt-backdrop";
  const modal = document.createElement("div"); modal.className = "lt-modal";
  modal.setAttribute("role", "dialog"); modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", "一封信");
  modal.innerHTML = `
    <button class="lt-close" type="button" aria-label="关闭">×</button>
    <div class="lt-env">
      <div class="lt-env-flap"></div>
      <div class="lt-env-body">
        <div class="lt-seal"><span>✦</span></div>
        <div class="lt-env-to">致 <b class="lt-env-to-name"></b></div>
        <div class="lt-env-hint">轻触信封 · 展开这封信</div>
      </div>
    </div>
    <div class="lt-paper">
      <div class="lt-paper-top"><span class="lt-script">Merry Christmas</span><span class="lt-year"></span></div>
      <div class="lt-salute"></div>
      <div class="lt-text"></div>
      <div class="lt-sign"></div>
      <div class="lt-date"></div>
      <div class="lt-foot">
        <button class="lt-btn" type="button" data-act="replay">重读</button>
        <button class="lt-btn primary" type="button" data-act="done">收好</button>
      </div>
    </div>`;
  mount.append(backdrop, modal);
  const $ = sel => modal.querySelector(sel);
  const env = $(".lt-env"), envTo = $(".lt-env-to-name"), year = $(".lt-year"),
    salute = $(".lt-salute"), text = $(".lt-text"), sign = $(".lt-sign"),
    date = $(".lt-date"), foot = $(".lt-foot");

  let open = false, typing = false, timer = 0, fullText = "";

  /* 信头：收礼人 / 年份·农历 / 落款 / 日期·星期·时段·节日（结构对齐上游 fillLetterMeta） */
  function fillMeta() {
    const now = Date.now(), b = bjParts(now);
    const fest = mainFestOf(todaysFestivals(now));
    const lun = solar2lunar(b.y, b.m, b.d);
    const nm = personal.to || "亲爱的你";
    envTo.textContent = nm;
    year.textContent = b.y + " · " + lunarText(lun);
    salute.textContent = nm + "：";
    sign.textContent = "来自 · " + (personal.from || "你");
    date.textContent = `${b.y}年${b.m}月${b.d}日 · ${wdLabel(b.dow)} · ${periodLabel(b.h)}` + (fest ? ` · ${festName(fest)}` : "");
  }

  function openLetter() {
    if (open) return;
    open = true;
    fillMeta();
    fullText = personal.letter;
    clearTimeout(timer); typing = false;
    text.textContent = ""; text.classList.remove("typing");
    sign.style.opacity = "1"; date.style.opacity = "1"; foot.style.opacity = "1";
    modal.classList.remove("open");
    backdrop.classList.add("show");
    modal.classList.add("show");
    env.style.display = "";
    haptic(6);
  }

  function openPaper() {
    if (!modal.classList.contains("show") || modal.classList.contains("open")) return;
    modal.classList.add("open");
    chime && chime();
    haptic(8);
    startTyping();
  }

  function startTyping() {
    clearTimeout(timer);
    sign.style.transition = "none"; date.style.transition = "none"; foot.style.transition = "none";
    sign.style.opacity = "0"; date.style.opacity = "0"; foot.style.opacity = "0";
    if (REDUCE) { text.textContent = fullText; finish(); return; }
    typing = true; text.classList.add("typing"); text.textContent = "";
    let i = 0;
    const step = () => {
      if (!open || !typing) return;
      i++;
      text.textContent = fullText.slice(0, i);
      if (i < fullText.length) {
        const ch = fullText[i - 1];
        timer = setTimeout(step, ch === "\n" ? 200 : (ch === "，" || ch === "。" || ch === "," || ch === ".") ? 150 : 42);
      } else finish();
    };
    timer = setTimeout(step, 260);
  }

  function finish() {
    clearTimeout(timer); typing = false;
    text.textContent = fullText;
    text.classList.remove("typing");
    sign.style.transition = "opacity .8s"; date.style.transition = "opacity .8s .18s"; foot.style.transition = "opacity .8s .3s";
    sign.style.opacity = "1"; date.style.opacity = "1"; foot.style.opacity = "1";
  }

  function close() {
    clearTimeout(timer); typing = false; open = false;
    modal.classList.remove("show");
    modal.classList.remove("open");
    backdrop.classList.remove("show");
  }

  function retype() {
    if (!modal.classList.contains("open")) modal.classList.add("open");
    startTyping();
    chime && chime();
  }

  env.addEventListener("click", openPaper);
  $(".lt-close").addEventListener("click", close);
  backdrop.addEventListener("click", close);
  foot.addEventListener("click", e => {
    const act = e.target.closest("[data-act]");
    if (!act) return;
    if (act.dataset.act === "replay") retype(); else close();
  });
  addEventListener("keydown", e => { if (e.key === "Escape" && open) close(); });

  return {
    open: openLetter,
    close,
    get isOpen() { return open; },
  };
}
