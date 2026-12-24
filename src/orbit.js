// 3D 照片环绕画廊：真正置于 Three.js 场景中，以圣诞树树轴 (0, y, tree.z) 为绝对圆心，
// 5 张照片等距对称分布在同一水平圆环上缓慢公转，卡片始终与镜头平行保持端正，点击可放大查看原图。

import * as THREE from "three";
import { clamp01, easeOutBack, smoothstep } from "./lib.js";
import { PHASE } from "./timeline.js";

const TAU = Math.PI * 2;

// 将照片绘制为带圆角暖金边框的拍立得质感贴图（object-fit: cover 居中裁剪，不变形）
function createCardTexture(src, maxAnisotropy) {
  const cw = 512, ch = 640;
  const cvs = document.createElement("canvas");
  cvs.width = cw;
  cvs.height = ch;
  const ctx = cvs.getContext("2d");

  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(maxAnisotropy || 4, 8);

  const roundRect = (x, y, w, h, r) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  const drawFrame = img => {
    ctx.clearRect(0, 0, cw, ch);

    // 拍立得暖白卡片底
    roundRect(6, 6, cw - 12, ch - 12, 26);
    const bg = ctx.createLinearGradient(0, 0, cw, ch);
    bg.addColorStop(0, "#fffdf8");
    bg.addColorStop(1, "#f4eadc");
    ctx.fillStyle = bg;
    ctx.fill();

    // 暖金细边框
    ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(238, 198, 134, 0.92)";
    ctx.stroke();

    // 照片内框区域（上左右窄边，下方拍立得留白）
    const px = 28, py = 28, pw = cw - 56, ph = ch - 104;
    ctx.save();
    roundRect(px, py, pw, ph, 14);
    ctx.clip();

    if (img) {
      const ir = img.width / Math.max(img.height, 1);
      const pr = pw / ph;
      let sx = 0, sy = 0, sw = img.width, sh = img.height;
      if (ir > pr) {
        sw = img.height * pr;
        sx = (img.width - sw) * 0.5;
      } else {
        sh = img.width / pr;
        sy = (img.height - sh) * 0.5;
      }
      ctx.drawImage(img, sx, sy, sw, sh, px, py, pw, ph);
    } else {
      ctx.fillStyle = "#1d1a26";
      ctx.fillRect(px, py, pw, ph);
    }
    ctx.restore();

    // 照片内细描边
    roundRect(px, py, pw, ph, 14);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(180, 145, 96, 0.35)";
    ctx.stroke();

    // 拍立得底部微光小星饰
    ctx.fillStyle = "rgba(196, 152, 92, 0.65)";
    ctx.font = "500 22px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText("✦  Merry Christmas  ✦", cw * 0.5, ch - 34);

    tex.needsUpdate = true;
  };

  drawFrame(null);
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => drawFrame(img);
  img.src = src;

  return tex;
}

// 轻量高清大图灯箱：点击任意旋转中的照片可放大欣赏、左右切换
function createLightbox(photos) {
  let idx = 0;
  let open = false;

  const style = document.createElement("style");
  style.textContent = `
    #photoLightbox{position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;
      background:rgba(4,6,14,.78);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);
      opacity:0;pointer-events:none;transition:opacity .28s ease}
    #photoLightbox.on{opacity:1;pointer-events:auto}
    #photoLightbox .lb-frame{position:relative;max-width:min(86vw,540px);max-height:82vh;padding:12px 12px 42px;
      background:linear-gradient(145deg,#fffdf8,#f3e8d8);border-radius:16px;
      border:1.5px solid rgba(238,198,134,.9);box-shadow:0 24px 70px rgba(0,0,0,.65),0 0 36px rgba(255,205,140,.22);
      transform:scale(.92);transition:transform .28s cubic-bezier(.22,1,.36,1)}
    #photoLightbox.on .lb-frame{transform:scale(1)}
    #photoLightbox img{display:block;max-width:100%;max-height:calc(82vh - 64px);border-radius:10px;object-fit:contain}
    #photoLightbox .lb-cap{position:absolute;left:0;right:0;bottom:11px;text-align:center;
      color:#a87f47;font:500 13px/1 Georgia,serif;letter-spacing:.14em}
    #photoLightbox .lb-btn{position:fixed;top:50%;transform:translateY(-50%);width:42px;height:42px;border-radius:50%;
      border:1px solid rgba(255,225,180,.42);background:rgba(16,18,30,.62);color:#fff2dc;font-size:20px;
      cursor:pointer;display:flex;align-items:center;justify-content:center;transition:background .2s}
    #photoLightbox .lb-btn:hover{background:rgba(45,42,64,.88)}
    #photoLightbox .lb-prev{left:max(16px,3vw)}
    #photoLightbox .lb-next{right:max(16px,3vw)}
    #photoLightbox .lb-close{position:fixed;top:max(18px,3vh);right:max(18px,3vw);width:38px;height:38px;border-radius:50%;
      border:1px solid rgba(255,225,180,.4);background:rgba(16,18,30,.62);color:#fff2dc;font-size:18px;cursor:pointer}
  `;
  document.head.append(style);

  const el = document.createElement("div");
  el.id = "photoLightbox";
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = `
    <button class="lb-close" type="button" aria-label="关闭">✕</button>
    <button class="lb-btn lb-prev" type="button" aria-label="上一张">‹</button>
    <div class="lb-frame">
      <img alt="圣诞回忆照片">
      <div class="lb-cap"></div>
    </div>
    <button class="lb-btn lb-next" type="button" aria-label="下一张">›</button>
  `;
  document.body.append(el);

  const imgEl = el.querySelector("img");
  const capEl = el.querySelector(".lb-cap");
  const show = i => {
    idx = (i + photos.length) % photos.length;
    imgEl.src = photos[idx];
    capEl.textContent = `✦  ${idx + 1} / ${photos.length}  ✦`;
    open = true;
    el.classList.add("on");
    el.setAttribute("aria-hidden", "false");
  };
  const hide = () => {
    open = false;
    el.classList.remove("on");
    el.setAttribute("aria-hidden", "true");
  };

  el.addEventListener("click", e => {
    if (e.target === el || e.target.classList.contains("lb-close")) hide();
  });
  el.querySelector(".lb-prev").addEventListener("click", e => { e.stopPropagation(); show(idx - 1); });
  el.querySelector(".lb-next").addEventListener("click", e => { e.stopPropagation(); show(idx + 1); });
  addEventListener("keydown", e => {
    if (!open) return;
    if (e.key === "Escape") hide();
    else if (e.key === "ArrowLeft") show(idx - 1);
    else if (e.key === "ArrowRight") show(idx + 1);
  });

  return { show, hide, get isOpen() { return open; } };
}

export function createPhotoOrbit({ tree, photos, renderer }) {
  const group = new THREE.Group();
  const maxAniso = renderer?.capabilities?.getMaxAnisotropy?.() || 4;
  const lightbox = createLightbox(photos);

  // 卡片尺寸与对称圆环轨道：以圣诞树树轴为绝对圆心，等距、等半径、居中高度环绕
  const CARD_W = 0.90;
  const CARD_H = 1.12;
  const ORBIT_RADIUS = 2.68;
  const ORBIT_Y = tree.y0 + tree.h * 0.40;
  const cardGeo = new THREE.PlaneGeometry(CARD_W, CARD_H);

  const cards = photos.map((src, i) => {
    const tex = createCardTexture(src, maxAniso);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthTest: true,
      depthWrite: true,
    });
    const mesh = new THREE.Mesh(cardGeo, mat);
    mesh.renderOrder = 1;
    mesh.visible = false;
    mesh.userData.photoIndex = i;
    group.add(mesh);

    // 5 张照片严格 72° 等距分布，对称环绕树身
    const baseAngle = (i / photos.length) * TAU + Math.PI * 0.5;
    const birthT = PHASE.form.end - 0.55 + i * 0.25;

    return { mesh, mat, baseAngle, birthT, index: i };
  });

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const camSpace = new THREE.Vector3();
  const treeCenterCam = new THREE.Vector3();
  const treeCenterWorld = new THREE.Vector3(0, ORBIT_Y, tree.z);

  function update(T, camera, galaxyT = 0) {
    const showStart = PHASE.form.end - 0.6;
    if (T < showStart) {
      group.visible = false;
      return;
    }
    group.visible = true;

    treeCenterCam.copy(treeCenterWorld).applyMatrix4(camera.matrixWorldInverse);
    const treeZ = treeCenterCam.z;

    for (const c of cards) {
      const appear = clamp01((T - c.birthT) / 0.85);
      if (appear <= 0.001) {
        c.mesh.visible = false;
        continue;
      }
      c.mesh.visible = true;

      // 以圣诞树中心轴 (0, ORBIT_Y, tree.z) 为绝对圆心，匀速对称公转（约 28 秒一圈）
      const angle = c.baseAngle + T * 0.22;
      const radius = ORBIT_RADIUS + galaxyT * 1.85;
      const bob = Math.sin(T * 1.1 + c.index * (TAU / cards.length)) * 0.08;

      const x = Math.cos(angle) * radius;
      const z = tree.z + Math.sin(angle) * radius;
      const y = ORBIT_Y + bob - galaxyT * 0.3;

      c.mesh.position.set(x, y, z);

      // 与镜头平面严格平行，确保每张照片在任何视角下都横平竖直、端正不歪斜
      c.mesh.quaternion.copy(camera.quaternion);

      // 计算前后景深：在树前清晰通透，转到树后自然柔暗
      camSpace.copy(c.mesh.position).applyMatrix4(camera.matrixWorldInverse);
      const frontness = smoothstep(-ORBIT_RADIUS, ORBIT_RADIUS, camSpace.z - treeZ);
      const scale = easeOutBack(appear) * (0.88 + frontness * 0.16);
      c.mesh.scale.setScalar(Math.max(scale, 0.001));

      const shade = 0.48 + frontness * 0.36;
      c.mat.color.setRGB(shade, shade, shade);
      c.mat.opacity = smoothstep(0, 0.6, appear) * (0.65 + frontness * 0.35);
    }
  }

  function hit(nx, ny, camera) {
    if (!group.visible) return -1;
    ndc.set(nx, ny);
    raycaster.setFromCamera(ndc, camera);
    const meshes = cards.filter(c => c.mesh.visible).map(c => c.mesh);
    const hits = raycaster.intersectObjects(meshes, false);
    if (!hits.length) return -1;
    const idx = hits[0].object.userData.photoIndex;
    lightbox.show(idx);
    return idx;
  }

  return {
    group,
    update,
    hit,
    get isLightboxOpen() { return lightbox.isOpen; },
  };
}
