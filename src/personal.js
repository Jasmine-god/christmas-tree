// 个性化参数：?to=收礼人 &m=祝福短句 &from=署名 &letter=信的正文 &tone=warm|poetic|cheerful
// 参数解析与默认信文案移植自 webgl-christmas-tree（PolyForm Noncommercial 1.0.0，README 自述
// 农历数据源为 MIT 的 jjonline/calendar.js）；m 上限放宽到 40 字（对方为 10 字），
// 折行后交给右侧祝福面板的逐字打字管线（timeline.js 的 BLESSING_STARTS 按行长自动适配）。

const qs = new URLSearchParams(location.search);

// 默认信文案（zh · 三语气）：移植自对方的 LETTER_DEF
const LETTER_DEF = {
  warm: "见字如面。\n雪落下来的时候，我忽然想起你。\n这一年辛苦了，愿你被温柔以待，\n往后的日子，都有光，有暖，有人惦记。",
  poetic: "冬夜很长，雪落无声。\n我把想说的话折进星光里，寄给远方的你。\n愿你眼里常有光，\n走过的每一程，都开满花。",
  cheerful: "嘿！圣诞快乐呀！\n听说这棵树会发光，我就把祝福塞进来了：\n多吃不胖，早点睡觉，钱包鼓鼓，\n天天都有好心情！",
};

const trim = (key, len) => {
  const v = qs.get(key);
  return v ? String(v).trim().slice(0, len) : "";
};

function pickTone() {
  const t = (qs.get("tone") || "").toLowerCase();
  return t === "poetic" || t === "cheerful" ? t : "warm";
}

// CJK 贪心折行：每行 ≤perLine 字、最多 maxLines 行；尊重显式换行，放不下在末行截断加省略号
export function wrapBlessing(text, perLine = 14, maxLines = 5) {
  const lines = [];
  const paras = String(text).split(/\r?\n/);
  for (let p = 0; p < paras.length && lines.length < maxLines; p++) {
    let rest = paras[p];
    if (!rest) continue;
    while (rest && lines.length < maxLines) {
      const last = lines.length === maxLines - 1;
      if (last && (rest.length > perLine || p < paras.length - 1)) {   // 末行放不下后面还有内容：留一字给省略号
        lines.push(rest.slice(0, perLine - 1) + "…");
        rest = "";
      } else {
        lines.push(rest.slice(0, perLine));
        rest = rest.slice(perLine);
      }
    }
  }
  return lines;
}

const letterParam = trim("letter", 120);
const tone = pickTone();

export const personal = {
  to: trim("to", 8),
  m: trim("m", 40),
  from: trim("from", 8),
  tone,
  // letter=正文 用自定义信；letter=1 或缺省用默认信（按语气取文案，移植自对方的 letter 参数语义）
  letter: letterParam || LETTER_DEF[tone],
  customLetter: !!letterParam,
};
