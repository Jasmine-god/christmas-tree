import { PHOTOS } from "./photos.js";
const wrap=document.createElement('div'); wrap.id='photoOrbit';
wrap.innerHTML='<style>#photoOrbit{position:fixed;inset:0;pointer-events:none;z-index:5;overflow:hidden}.orbit-card{position:absolute;width:min(13vw,118px);aspect-ratio:3/4;object-fit:cover;border:3px solid rgba(255,215,150,.9);border-radius:10px;box-shadow:0 0 18px rgba(255,190,120,.55),0 10px 30px rgba(0,0,0,.45);transform:translate(-50%,-50%);will-change:left,top,transform,opacity}@media(max-width:640px){.orbit-card{width:22vw}}</style>';
const cards=PHOTOS.map(src=>{const img=document.createElement('img');img.className='orbit-card';img.src=src;wrap.append(img);return img});
document.body.append(wrap);
function tick(now){
 const t=now/1000, cx=innerWidth*(innerWidth<640?0.5:0.38), cy=innerHeight*0.52;
 const rx=Math.min(innerWidth*0.34,430), ry=Math.min(innerHeight*0.30,300);
 cards.forEach((c,i)=>{
  const a=t*0.22+i*Math.PI*2/cards.length; // 约28秒一圈
  const depth=(Math.sin(a)+1)/2; // 1=前方
  c.style.left=(cx+Math.cos(a)*rx)+'px';
  c.style.top=(cy+Math.sin(a)*ry*0.62 - depth*10)+'px';
  const s=0.62+depth*0.55;
  c.style.transform=`translate(-50%,-50%) scale(${s}) rotate(${Math.cos(a)*4}deg)`;
  c.style.opacity=0.35+depth*0.65;
  c.style.zIndex=depth>0.5?6:4;
  c.style.filter=`brightness(${0.75+depth*0.35})`;
 });
 requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
