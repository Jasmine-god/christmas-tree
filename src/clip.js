// 竖屏分享短片 —— 720×1280 · 12 秒 · 自动运镜 + 金框字幕 + 可选音轨。
// 录制器（pickClipMime / captureStream + MediaRecorder / MP4 优先 / 重拍与保存流程）、
// 2D 合成画布（WebGL 画面 cover 裁切 + 金框 + 字幕）与弹层 DOM/CSS 结构
// 移植自 webgl-christmas-tree（PolyForm Noncommercial 1.0.0）的「竖屏分享短片」一节。
// 接缝：录制源换成 renderer.domElement（本项目的 HDR 成品画布，不改其尺寸，只做裁切）；
// 自动运镜是本项目的树周环绕机位（applyCamera，由 main.js 的 updateCamera 在录制期间让位）；
// 字幕文案取自本项目的 personal/calendar/theme；音轨经 music.streamDest() 合入。

import { personal } from "./personal.js";
import { theme } from "./theme.js";
import { bjParts, wdLabel } from "./calendar.js";

const REC_DUR = 12000;
const CW = 720, CH = 1280;

function pickMime() {
  if (typeof MediaRecorder === "undefined") return "";
  const list = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  for (const m of list) { try { if (MediaRecorder.isTypeSupported(m)) return m; } catch (e) {} }
  return "";
}

function rrPath(x, x0, y0, w, h, r) {   // 圆角矩形路径（金框用，移植自上游 rrPath）
  x.beginPath();
  x.moveTo(x0 + r, y0);
  x.arcTo(x0 + w, y0, x0 + w, y0 + h, r);
  x.arcTo(x0 + w, y0 + h, x0, y0 + h, r);
  x.arcTo(x0, y0 + h, x0, y0, r);
  x.arcTo(x0, y0, x0 + w, y0, r);
  x.closePath();
}

export function createClip(mount, { canvas, music, chime, onStart, onEnd } = {}) {
  const backdrop = document.createElement("div"); backdrop.className = "clip-backdrop";
  const modal = document.createElement("div"); modal.className = "clip-modal";
  modal.setAttribute("role", "dialog"); modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", "竖屏分享短片");
  modal.innerHTML = `
    <div class="clip-head">
      <div class="clip-title">竖屏分享短片</div>
      <button class="clip-close" type="button" aria-label="关闭">×</button>
    </div>
    <div class="clip-stage">
      <canvas width="${CW}" height="${CH}"></canvas>
      <video playsinline muted loop></video>
      <div class="clip-rec"><i></i><span>正在拍摄</span></div>
    </div>
    <div class="clip-bar"><i></i></div>
    <div class="clip-tip"></div>
    <div class="clip-acts">
      <button class="lt-btn primary" type="button" data-act="start">开始拍摄</button>
      <a class="lt-btn" data-act="download" download="noel.mp4" href="#">保存短片</a>
      <button class="lt-btn" type="button" data-act="again">重拍</button>
    </div>`;
  mount.append(backdrop, modal);
  const $ = sel => modal.querySelector(sel);
  const cc = $("canvas"), v = $("video"), tip = $(".clip-tip"), bar = $(".clip-bar i"),
    recBadge = $(".clip-rec"), acts = $(".clip-acts");
  const ctx2d = cc.getContext("2d");

  let open = false, recording = false, abort = false, recorder = null, chunks = [], streams = [];
  let lastUrl = "", lastExt = "webm", t0 = 0, yaw0 = 0;

  const fmtTip = s => { tip.textContent = s; };

  function resetUI() {
    v.style.display = "none"; try { v.pause(); } catch (e) {}
    cc.style.display = "block";
    $("[data-act=start]").style.display = ""; $("[data-act=start]").classList.remove("off");
    $("[data-act=start]").textContent = "开始拍摄";
    $("[data-act=again]").style.display = "none";
    $("[data-act=download]").style.display = "none";
    recBadge.classList.remove("on");
    bar.style.width = "0%";
    fmtTip("12 秒竖屏短片 · 自动环绕运镜 + 金框字幕");
  }

  function openModal() {
    abortRecording();
    open = true;
    modal.classList.add("show");
    backdrop.classList.add("show");
    resetUI();
    if (!pickMime() || typeof cc.captureStream !== "function") {
      fmtTip("当前浏览器不支持短片录制（需要 MediaRecorder）");
      $("[data-act=start]").classList.add("off");
    }
  }
  function closeModal() {
    abortRecording();
    open = false;
    modal.classList.remove("show");
    backdrop.classList.remove("show");
    try { v.pause(); } catch (e) {}
  }

  function abortRecording() {
    abort = true; recording = false;
    recBadge.classList.remove("on");
    if (recorder && recorder.state !== "inactive") { try { recorder.stop(); } catch (e) {} }
    recorder = null;
    try { streams.forEach(s => s.getTracks().forEach(tk => tk.stop())); } catch (e) {}
    streams = [];
    onEnd && onEnd();
  }
  function endRecording() {
    if (!recording) return;
    abort = false; recording = false;
    recBadge.classList.remove("on");
    if (recorder && recorder.state !== "inactive") { try { recorder.stop(); } catch (e) {} }
    onEnd && onEnd();
  }

  function startRecording() {
    if (recording) return;
    const mime = pickMime();
    if (!mime || typeof cc.captureStream !== "function") { fmtTip("当前浏览器不支持短片录制"); return; }
    resetUI();
    $("[data-act=start]").style.display = "none";
    fmtTip(`正在拍摄 · ${Math.round(REC_DUR / 1000)}s`);
    // 录制源：720×1280 的竖屏合成画布（实景 cover 裁切 + 金框 + 字幕），不是 WebGL 原始画布
    const stream = cc.captureStream(30);
    streams = [stream];
    if (music && music.playing) {
      try { music.streamDest().stream.getAudioTracks().forEach(tk => stream.addTrack(tk)); } catch (e) {}
    }
    let rec = null;
    try { rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8000000 }); }
    catch (e) { try { rec = new MediaRecorder(stream, { mimeType: mime }); } catch (e2) { rec = null; } }
    if (!rec) { abortRecording(); fmtTip("当前浏览器不支持短片录制"); return; }
    recorder = rec;
    rec.ondataavailable = ev => { if (ev.data && ev.data.size) chunks.push(ev.data); };
    rec.onerror = () => {
      recording = false; recBadge.classList.remove("on");
      if (!abort && open) { $("[data-act=start]").style.display = ""; fmtTip("录制失败，请重试"); }
    };
    rec.onstop = () => {
      const aborted = abort;
      recording = false; recorder = null;
      recBadge.classList.remove("on");
      try { streams.forEach(s => s.getTracks().forEach(tk => tk.stop())); } catch (e) {}
      streams = [];
      if (aborted || !chunks.length) {
        if (!aborted && open) { $("[data-act=start]").style.display = ""; fmtTip("录制失败，请重试"); }
        return;
      }
      const blob = new Blob(chunks, { type: mime.split(";")[0] });
      if (lastUrl) { try { URL.revokeObjectURL(lastUrl); } catch (e) {} }
      lastUrl = URL.createObjectURL(blob);
      lastExt = mime.indexOf("mp4") >= 0 ? "mp4" : "webm";
      v.src = lastUrl; v.muted = true; v.loop = true; v.playsInline = true;
      v.style.display = "block"; cc.style.display = "none";
      try { v.play().catch(() => {}); } catch (e) {}
      const dl = $("[data-act=download]");
      dl.href = lastUrl;
      dl.download = "noel-" + bjParts(Date.now()).y + "." + lastExt;
      dl.textContent = "保存短片";
      dl.style.display = "";
      $("[data-act=again]").style.display = "";
      bar.style.width = "100%";
      fmtTip("短片已生成" + (/iPhone|iPad|Android/i.test(navigator.userAgent) ? " · 手机端可长按画面保存" : ""));
      chime && chime();
    };
    try { rec.start(200); } catch (e) { recorder = null; abortRecording(); fmtTip("录制失败，请重试"); return; }
    chunks = []; abort = false;
    recording = true;
    t0 = performance.now();
    yaw0 = 0;
    onStart && onStart();   // 录制期间轨道相机让位给环绕运镜
    recBadge.classList.add("on");
    bar.style.width = "0%";
  }

  /* —— 自动运镜：树周缓慢环绕 + 轻推近，全程望着树心 —— */
  function applyCamera(camera) {
    const e = Math.min(1, (performance.now() - t0) / REC_DUR);
    const yaw = yaw0 + e * 1.05;                       // 12 秒转约 60°
    const radius = 13.8 - 2.1 * (0.5 - 0.5 * Math.cos(Math.PI * e));   // 缓推近
    const height = 4.6 + 0.55 * Math.sin(e * Math.PI * 1.4);
    camera.zoom = 1;
    camera.position.set(Math.sin(yaw) * radius, height, Math.cos(yaw) * radius);
    camera.lookAt(0, 3.9, -0.25);
    camera.updateProjectionMatrix && camera.updateProjectionMatrix();
  }

  /* —— 2D 合成：实景 cover 裁切 + 字幕（结构移植自上游 drawClipPreview / drawClipOverlay） —— */
  function drawOverlay(now) {
    const b = bjParts(now);
    const accent = "rgba(250,214,232,.9)";
    const vg = ctx2d.createLinearGradient(0, 0, 0, CH);
    vg.addColorStop(0, "rgba(2,6,16,.56)"); vg.addColorStop(.2, "rgba(2,6,16,0)");
    vg.addColorStop(.6, "rgba(2,6,16,0)"); vg.addColorStop(.72, "rgba(2,6,16,.34)"); vg.addColorStop(.86, "rgba(2,6,16,.62)"); vg.addColorStop(1, "rgba(2,6,16,.84)");
    ctx2d.fillStyle = vg; ctx2d.fillRect(0, 0, CW, CH);
    // 金框
    ctx2d.strokeStyle = "rgba(242,223,180,.58)"; ctx2d.lineWidth = 2.5;
    rrPath(ctx2d, 26, 26, CW - 52, CH - 52, 28); ctx2d.stroke();
    ctx2d.strokeStyle = "rgba(242,223,180,.22)"; ctx2d.lineWidth = 1.2;
    rrPath(ctx2d, 38, 38, CW - 76, CH - 76, 21); ctx2d.stroke();
    // 四角星
    ctx2d.fillStyle = "rgba(242,223,180,.85)";
    [[64, 64], [CW - 64, 64], [64, CH - 64], [CW - 64, CH - 64]].forEach(p => {
      ctx2d.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4, r = k % 2 === 0 ? 9 : 3;
        ctx2d.lineTo(p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r);
      }
      ctx2d.closePath(); ctx2d.fill();
    });
    ctx2d.textAlign = "center"; ctx2d.textBaseline = "middle";
    // 顶部
    ctx2d.fillStyle = "rgba(242,223,180,.84)";
    ctx2d.font = '500 21px Consolas,monospace';
    ctx2d.fillText("A  W I S H  F O R  Y O U", CW / 2, 96);
    ctx2d.fillStyle = "rgba(220,232,255,.74)";
    ctx2d.font = '400 21px "Songti SC","STSong","SimSun",serif';
    ctx2d.fillText(`${b.y} · ${String(b.m).padStart(2, "0")} · ${String(b.d).padStart(2, "0")}  ${wdLabel(b.dow)}`, CW / 2, 138);
    // Merry Christmas 手写
    const grd = ctx2d.createLinearGradient(CW * 0.12, 0, CW * 0.88, 0);
    grd.addColorStop(0, "#F7C9D8"); grd.addColorStop(.5, "#FFFDF6"); grd.addColorStop(1, "#F2B8CC");
    ctx2d.fillStyle = grd; ctx2d.shadowColor = "rgba(255,170,200,.5)"; ctx2d.shadowBlur = 24;
    ctx2d.font = 'italic 400 82px "Great Vibes","Segoe Script","Brush Script MT",Georgia,serif';
    ctx2d.fillText("Merry Christmas", CW / 2, 250);
    ctx2d.shadowBlur = 0;
    // 致 名字
    ctx2d.fillStyle = "rgba(234,242,255,.94)";
    ctx2d.font = '300 36px "Ma Shan Zheng","KaiTi","STKaiti",serif';
    ctx2d.fillText("致  " + (personal.to || "亲爱的你"), CW / 2, 332);
    // 底部：祝福句 / 主题名 / 动态年份
    ctx2d.fillStyle = accent;
    ctx2d.font = '300 32px "Ma Shan Zheng","KaiTi","STKaiti",serif';
    ctx2d.fillText(personal.m || "愿你岁岁常欢愉，年年皆胜意", CW / 2, CH - 330);
    const lg = ctx2d.createLinearGradient(CW * 0.25, 0, CW * 0.75, 0);
    lg.addColorStop(0, "rgba(242,223,180,0)"); lg.addColorStop(.5, "rgba(242,223,180,.72)"); lg.addColorStop(1, "rgba(242,223,180,0)");
    ctx2d.fillStyle = lg; ctx2d.fillRect(CW * 0.25, CH - 250, CW * 0.5, 1.5);
    ctx2d.fillStyle = "#F2DFB4";
    ctx2d.font = '300 30px "Songti SC","STSong","SimSun",serif';
    ctx2d.fillText("NoelGreetings · " + theme.label, CW / 2, CH - 196);
    ctx2d.fillStyle = "rgba(242,223,180,.88)";
    ctx2d.font = '500 22px Consolas,monospace';
    ctx2d.fillText(String(b.y).split("").join("  "), CW / 2, CH - 128);
    ctx2d.fillStyle = "rgba(190,210,245,.55)";
    ctx2d.font = '400 15px Consolas,monospace';
    ctx2d.fillText("M E R R Y   C H R I S T M A S", CW / 2, CH - 80);
  }

  // 每帧由主循环调用（post.render 之后）：开着弹层就合成预览，录制中再推进度条
  function tick() {
    if (!open) return;
    if (recording) {
      const k = Math.min(1, (performance.now() - t0) / REC_DUR);
      bar.style.width = (k * 100).toFixed(1) + "%";
      if (k >= 1) { endRecording(); return; }
    }
    ctx2d.save();
    ctx2d.fillStyle = "#02050c"; ctx2d.fillRect(0, 0, CW, CH);
    const srcW = canvas.width, srcH = canvas.height;
    if (srcW > 1 && srcH > 1) {
      const sc = Math.max(CW / srcW, CH / srcH);
      const sw = CW / sc, sh = CH / sc;
      const sx = (srcW - sw) / 2, sy = (srcH - sh) / 2;
      try { ctx2d.drawImage(canvas, sx, sy, sw, sh, 0, 0, CW, CH); } catch (e) {}
    }
    ctx2d.restore();
    drawOverlay(Date.now());
  }

  $(".clip-close").addEventListener("click", closeModal);
  backdrop.addEventListener("click", closeModal);
  acts.addEventListener("click", e => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    if (b.dataset.act === "start") startRecording();
    else if (b.dataset.act === "again") { resetUI(); }
  });
  addEventListener("keydown", e => { if (e.key === "Escape" && open) closeModal(); });

  return {
    open: openModal,
    close: closeModal,
    tick,
    applyCamera,
    get isOpen() { return open; },
    get recording() { return recording; },
  };
}
