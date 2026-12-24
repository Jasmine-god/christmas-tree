// 八音盒风格的《Jingle Bells》副歌 —— WebAudio 实时合成，不依赖任何外部音频文件。
// 浏览器自动播放限制：首次用户点击后才会真正出声（tryStart 会在 pointerdown 里重试）。

const BEAT = 0.28; // 每拍秒数（♩≈107）

// [midi(60=C4), 拍数]；null 表示休止 —— 副歌完整一遍
const SCORE = [
  // Jin-gle bells, jin-gle bells, jin-gle all the way
  [64, 1], [64, 1], [64, 2], [64, 1], [64, 1], [64, 2],
  [64, 1], [67, 1], [72, 1], [74, 1], [76, 3], [null, 1],
  // Oh what fun it is to ride in a one-horse o-pen sleigh
  [77, 1], [77, 1], [77, 1], [77, 1],
  [77, 1], [76, 1], [76, 1], [76, 1],
  [76, 1], [74, 1], [74, 1], [76, 1], [74, 2], [67, 2],
  // Jin-gle bells, jin-gle bells, jin-gle all the way
  [64, 1], [64, 1], [64, 2], [64, 1], [64, 1], [64, 2],
  [64, 1], [67, 1], [72, 1], [74, 1], [76, 3], [null, 1],
  // Oh what fun it is to ride in a one-horse open sleigh
  [79, 1.5], [79, .5], [77, 1], [74, 1], [72, 3], [null, 5],
];

// 《平安夜》乐谱（[midi, 拍数]，3/4 拍）移植自 webgl-christmas-tree 的 TUNE_DEFS[2]
// （PolyForm Noncommercial）。上游按 C 大调记谱、播放时移调 +2 至 D 大调，这里沿用。
const SILENT_NIGHT = [
  [67, 1.5], [69, 0.5], [67, 1], [64, 2], [67, 1.5], [69, 0.5], [67, 1], [64, 2],
  [74, 1.5], [74, 0.5], [71, 1], [72, 2], [72, 1.5], [72, 0.5], [67, 1], [69, 1.5],
  [69, 0.5], [72, 1], [71, 1.5], [69, 0.5], [67, 1], [64, 2],
  [74, 1.5], [74, 0.5], [77, 1], [74, 1.5], [71, 0.5], [67, 1],
  [72, 1], [76, 1], [72, 1], [67, 1], [64, 1], [67, 1], [65, 1], [62, 1], [60, 3],
];

// 曲目表：0 铃儿响叮当（本项目原谱）/ 1 平安夜（上游移植谱）
const TUNES = [
  { name: "铃儿响叮当", beat: BEAT, transpose: 0, notes: SCORE },
  { name: "平安夜", beat: 60 / 78, transpose: 2, notes: SILENT_NIGHT },
];

export function createMusic() {
  let ctx = null, master = null, timer = 0;
  let wanted = false, playing = false;
  let tuneIdx = 0, streamDst = null;

  function ensure() {
    if (ctx) return;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = .15;
    master.connect(ctx.destination);
    // 轻回声，营造八音盒的空灵感
    const delay = ctx.createDelay(1); delay.delayTime.value = .31;
    const feedback = ctx.createGain(); feedback.gain.value = .28;
    const wet = ctx.createGain(); wet.gain.value = .3;
    master.connect(delay); delay.connect(feedback); feedback.connect(delay);
    delay.connect(wet); wet.connect(ctx.destination);
  }

  function bell(midi, at, dur) {
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    for (const [mult, vol, decay] of [[1, 1, 1.9], [2, .14, 1], [4.16, .05, .7]]) {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = f * mult;
      osc.detune.value = (Math.random() - .5) * 7;
      const peak = .3 * vol;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(peak, at + .012);
      gain.gain.exponentialRampToValueAtTime(.0001, at + Math.max(dur * 1.1, .9) * decay);
      osc.connect(gain); gain.connect(master);
      osc.start(at); osc.stop(at + 2.4);
    }
  }

  function scheduleLoop() {
    if (!playing) return;
    const tune = TUNES[tuneIdx];
    let t = ctx.currentTime + .1;
    for (const [midi, beats] of tune.notes) {
      if (midi !== null) bell(midi + tune.transpose, t, beats * tune.beat);
      t += beats * tune.beat;
    }
    timer = setTimeout(scheduleLoop, Math.max((t - ctx.currentTime) * 1000 - 500, 500));
  }

  // 换曲：正在播放时以新谱从头重启循环
  function setTune(i) {
    tuneIdx = Math.max(0, Math.min(TUNES.length - 1, i | 0));
    if (playing) { clearTimeout(timer); scheduleLoop(); }
    return tuneIdx;
  }

  // 录制短片用：把主输出接入一个 MediaStreamDestination，作为 MediaRecorder 的音轨
  function streamDest() {
    ensure();
    if (!streamDst) streamDst = ctx.createMediaStreamDestination();
    if (!streamDst.connected) { master.connect(streamDst); streamDst.connected = true; }
    return streamDst;
  }

  function tryStart() {
    wanted = true;
    ensure();
    if (ctx.state === "suspended") ctx.resume();
    if (ctx.state === "running" && !playing) { playing = true; scheduleLoop(); }
    return playing;
  }

  function stop() {
    wanted = false; playing = false;
    clearTimeout(timer);
  }

  function toggle() {
    if (wanted) { stop(); return false; }
    return tryStart();
  }

  // 一声轻响（信封翻开等小仪式时刻）：复用八音盒音色，不进入循环播放
  function chime() {
    ensure();
    if (ctx.state === "suspended") ctx.resume();
    const t = ctx.currentTime + .01;
    bell(88, t, .5);
    bell(93, t + .09, .7);
  }

  // 五声音阶风铃（宫商角徵羽）：点小屋亮灯时按小屋序号奏响不同的两个音
  function chimeNote(i) {
    ensure();
    if (ctx.state === "suspended") ctx.resume();
    const penta = [76, 78, 81, 83, 86];   // E5 · 升F5 · A5 · B5 · D6（五声音阶）
    const n = penta[((i | 0) % penta.length + penta.length) % penta.length];
    const t = ctx.currentTime + .01;
    bell(n, t, .6);
    bell(n + 7, t + .1, .9);
  }

  // 烟花升空的哨声：正弦滑音 + 颤音，0.8 秒内从高音滑落
  function whistle() {
    ensure();
    if (ctx.state === "suspended") ctx.resume();
    const t = ctx.currentTime + .01;
    const osc = ctx.createOscillator(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(1350, t);
    osc.frequency.exponentialRampToValueAtTime(380, t + .8);
    lfo.type = "sine"; lfo.frequency.value = 11; lg.gain.value = 26;
    lfo.connect(lg); lg.connect(osc.frequency);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(.05, t + .05);
    g.gain.exponentialRampToValueAtTime(.0001, t + .85);
    osc.connect(g); g.connect(master);
    osc.start(t); osc.stop(t + .9); lfo.start(t); lfo.stop(t + .9);
  }

  // 烟花绽放的低沉闷响：低通噪声 + 一下低音鼓点
  function boom() {
    ensure();
    if (ctx.state === "suspended") ctx.resume();
    const t = ctx.currentTime + .01;
    const len = Math.floor(ctx.sampleRate * .45), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 420;
    const g = ctx.createGain(); g.gain.setValueAtTime(.22, t); g.gain.exponentialRampToValueAtTime(.0001, t + .5);
    src.connect(lp); lp.connect(g); g.connect(master);
    src.start(t);
    const thump = ctx.createOscillator(), tg = ctx.createGain();
    thump.type = "sine";
    thump.frequency.setValueAtTime(120, t);
    thump.frequency.exponentialRampToValueAtTime(52, t + .3);
    tg.gain.setValueAtTime(.16, t); tg.gain.exponentialRampToValueAtTime(.0001, t + .35);
    thump.connect(tg); tg.connect(master);
    thump.start(t); thump.stop(t + .4);
  }

  // 星散 / 聚树的一阵风：带通噪声的频率与响度各扫一次
  function whoosh() {
    ensure();
    if (ctx.state === "suspended") ctx.resume();
    const t = ctx.currentTime + .01;
    const len = Math.floor(ctx.sampleRate * .9), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 1.1;
    bp.frequency.setValueAtTime(300, t);
    bp.frequency.exponentialRampToValueAtTime(1600, t + .5);
    bp.frequency.exponentialRampToValueAtTime(500, t + .9);
    const g = ctx.createGain();
    g.gain.setValueAtTime(.0001, t);
    g.gain.exponentialRampToValueAtTime(.11, t + .3);
    g.gain.exponentialRampToValueAtTime(.0001, t + .9);
    src.connect(bp); bp.connect(g); g.connect(master);
    src.start(t); src.stop(t + .95);
  }

  // 自动播放被拦截时，任何一次点击后自动恢复
  window.addEventListener("pointerdown", () => {
    if (wanted && !playing) tryStart();
  }, { passive: true });

  return {
    tryStart, toggle, stop, chime, chimeNote, whistle, boom, whoosh, setTune, streamDest,
    get playing() { return playing; },
    get tune() { return tuneIdx; },
    get tuneName() { return TUNES[tuneIdx].name; },
  };
}
