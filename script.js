"use strict";
(() => {
const $=id=>document.getElementById(id);
const canvas=$("game"),stage=$("stage"),ctx=canvas.getContext("2d");
const SOURCE={w:1134,h:1500,x:47,y:100,cw:1040,ch:1242,cx:567,cy:721};
const composite=document.createElement("canvas");composite.width=SOURCE.w;composite.height=SOURCE.h;
const art=composite.getContext("2d",{willReadFrequently:true});
const base=$("spriteFallback"),outfitAsset=$("outfitAsset");
let outfitId="outfit1",outfitReady=false,customLayer=null,customKey=null,studioPaused=false,eco=false,restDirty=true,hasMoving=true,needsFrame=true,lastPaint=0;
try{const pref=localStorage.getItem("peggy_outfit");if(pref==="base"||pref==="custom")outfitId=pref}catch{}
const restCanvas=document.createElement("canvas"),restCtx=restCanvas.getContext("2d");
const renderSprite=document.createElement("canvas"),renderCtx=renderSprite.getContext("2d");
let pixels=null, solidSamples=[], fineSamples=[], loaded=false, w=0,h=0,dpr=1, mode="slice", actors=[], sparks=[], trail=[], pointer=null, cuts=0,sound=false,audio=null,last=0,statusTimer=0;
// One composite and one resolution-matched sprite cache for all clones.
function refreshSprite(){
 if(!loaded||!w||!h)return;
 const scale=targetScale()*dpr;
 renderSprite.width=Math.max(1,Math.ceil(SOURCE.w*scale));
 renderSprite.height=Math.max(1,Math.ceil(SOURCE.h*scale));
 renderCtx.drawImage(composite,0,0,renderSprite.width,renderSprite.height);
 restDirty=true;needsFrame=true;
}
function rebuild(){
 if(!loaded)return;
 art.clearRect(0,0,SOURCE.w,SOURCE.h);
 art.drawImage(base,SOURCE.x,SOURCE.y,SOURCE.cw,SOURCE.ch);
 if(outfitId==="outfit1"&&outfitReady)art.drawImage(outfitAsset,143,434,848,724);
 if(outfitId==="custom"&&customLayer)art.drawImage(customLayer,0,0);
 pixels=art.getImageData(0,0,SOURCE.w,SOURCE.h).data;
 solidSamples=[];fineSamples=[];
 for(let y=0;y<SOURCE.h;y+=12)for(let x=0;x<SOURCE.w;x+=12){
  if(pixels[(y*SOURCE.w+x)*4+3]>35){const p={x,y};fineSamples.push(p);if(x%24===0&&y%24===0)solidSamples.push(p)}
 }
 refreshSprite();
}
function setOutfit(id){
 outfitId=id;
 $("baseOutfit").classList.toggle("active",id==="base");$("outfit1").classList.toggle("active",id==="outfit1");
 $("baseOutfit").setAttribute("aria-pressed",id==="base");$("outfit1").setAttribute("aria-pressed",id==="outfit1");

 try{localStorage.setItem("peggy_outfit",id)}catch{}
 rebuild();
 if(typeof window.dispatchEvent==="function"&&typeof CustomEvent!=="undefined")window.dispatchEvent(new CustomEvent("peggy:outfit",{detail:{type:outfitId,customId:customKey}}));
}
$("baseOutfit").onclick=()=>setOutfit("base");
$("outfit1").onclick=()=>setOutfit("outfit1");
window.PeggyWardrobe={
 setCustomLayer(source,activate=true,key=null){
  if(!customLayer){customLayer=document.createElement("canvas");customLayer.width=SOURCE.w;customLayer.height=SOURCE.h}
  customKey=key;const c=customLayer.getContext("2d");c.clearRect(0,0,SOURCE.w,SOURCE.h);c.drawImage(source,0,0,SOURCE.w,SOURCE.h);
  if(activate||outfitId==="custom")setOutfit("custom");else rebuild()
 },
 deleteCustomLayer(key=null){if(key!==null&&key!==customKey)return;customLayer=null;customKey=null;if(outfitId==="custom")setOutfit("base");else rebuild()},
 getActive(){return {type:outfitId,customId:customKey}},
 pause(value){studioPaused=Boolean(value);needsFrame=true;lastPaint=0},
 base
};
outfitAsset.onload=()=>{outfitReady=true;setOutfit(outfitId)};
outfitAsset.onerror=()=>{outfitReady=false;$("outfit1").disabled=true;setOutfit("base")};
if(outfitAsset.complete&&outfitAsset.naturalWidth)outfitAsset.onload();
function wake(a){if(a.sleeping){a.sleeping=false;restDirty=true}hasMoving=true;needsFrame=true}
function desiredDpr(){return Math.min(window.devicePixelRatio||1,eco?.8:actors.length>=160?1:actors.length>=70?1.4:2)}
function resolution(force=false){
 const next=desiredDpr();
 if(!force&&next===dpr)return;
 dpr=next;canvas.width=Math.max(1,Math.round(w*dpr));canvas.height=Math.max(1,Math.round(h*dpr));
 restCanvas.width=canvas.width;restCanvas.height=canvas.height;
 restDirty=true;needsFrame=true;refreshSprite();
}
function qualityLabel(){
 $("qualityStatus").textContent=eco?"Eco rendering":actors.length>=70?"Crowd optimized":"Cloning always on";
}
$("eco").onclick=()=>{eco=!eco;$("eco").setAttribute("aria-pressed",eco);resolution();qualityLabel();needsFrame=true};
const floor=()=>h-39;
// Size depends only on the screen, never on the number of clones.
const targetScale=()=>Math.max(.03,Math.min((w-32)/(SOURCE.cw*2.7),(h-60)/(SOURCE.ch*2.4),.20));
function makeActor(x=w/2,y=floor()-SOURCE.ch*targetScale()/2){return{x,y,vx:0,vy:0,angle:0,av:0,scale:targetScale(),held:false,sleeping:false,glow:0,growth:null}}
const bf=createBoyfriend($,updateStatus,()=>needsFrame=true);
$("attack").onclick=()=>{
 if(!loaded)return;
 bf.setAttack(true);
 actors.forEach(wake);
 $("gestureHint").classList.add("hide");
 updateStatus("Here come the Peggys!");
 beep(780);
};
$("escape").onclick=()=>{bf.launch(actors,wake);beep(360)};
function resetActors(){bf.reset();actors=[];actors.push(makeActor(w*.29));sparks=[];trail=[];pointer=null;cuts=0;restDirty=true;hasMoving=true;needsFrame=true;updateCounters();stage.classList.remove("dragging");updateStatus("Ready to regrow")}
function updateCounters(){$("sliceCount").textContent=cuts;$("cloneCount").textContent=actors.length;qualityLabel();resolution()}
function resize(){
 const prevW=w,prevH=h;const r=stage.getBoundingClientRect();w=r.width;h=r.height;resolution(true);
 bf.resize(w,floor(),SOURCE.cw*targetScale());
 if(!actors.length)resetActors();else{for(const a of actors){wake(a);a.x=prevW?a.x*w/prevW:w/2;a.y=prevH?a.y*h/prevH:floor()-SOURCE.ch*targetScale()/2;a.scale=targetScale();a.y=Math.min(a.y,floor()-SOURCE.ch*a.scale/2)}}
}
new ResizeObserver(resize).observe(stage);
function updateStatus(msg){$("stageStatus").textContent=msg;clearTimeout(statusTimer);statusTimer=setTimeout(()=>{$("stageStatus").textContent=mode==="grab"?"Ready to pick up":"Ready to regrow"},1450)}
function setMode(next){if(pointer?.actor){pointer.actor.held=false;stage.classList.remove("dragging")}pointer=null;mode=next;$("sliceMode").classList.toggle("active",mode==="slice");$("grabMode").classList.toggle("active",mode==="grab");$("sliceMode").setAttribute("aria-pressed",mode==="slice");$("grabMode").setAttribute("aria-pressed",mode==="grab");stage.classList.toggle("grab",mode==="grab");$("gestureHint").textContent=mode==="grab"?"Hold to squish him · drag and release to throw":"Swipe across Peggy";$("gestureHint").classList.remove("hide");updateStatus(mode==="grab"?"Ready to pick up":"Ready to regrow")}
$("sliceMode").onclick=()=>setMode("slice");$("grabMode").onclick=()=>setMode("grab");
$("resetPos").onclick=resetActors;
$("toss").onclick=()=>{bf.setAttack(false);for(const a of actors){wake(a);a.held=false;a.vy=-Math.sqrt(2*1250*Math.max(55,Math.min(h*.26,h-39-SOURCE.ch*a.scale-12)));a.vx=(Math.random()-.5)*100;a.av=(Math.random()-.5)*1.5;a.y-=12}updateStatus("Airborne!");$("gestureHint").classList.add("hide")};
$("sound").onclick=()=>{sound=!sound;$("sound").setAttribute("aria-pressed",String(sound));$("sound").setAttribute("aria-label",sound?"Sound on":"Sound off");if(sound)beep(470)};
function beep(freq=650){if(!sound)return;try{audio||=new (window.AudioContext||window.webkitAudioContext)();if(audio.state==="suspended")audio.resume();const o=audio.createOscillator(),g=audio.createGain();o.type="sine";o.frequency.setValueAtTime(freq,audio.currentTime);o.frequency.exponentialRampToValueAtTime(freq*1.5,audio.currentTime+.11);g.gain.setValueAtTime(.055,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.15);o.connect(g).connect(audio.destination);o.start();o.stop(audio.currentTime+.16)}catch{}}
function local(a,p){const x=p.x-a.x,y=p.y-a.y,co=Math.cos(a.angle),si=Math.sin(a.angle);return{x:SOURCE.cx+(x*co+y*si)/a.scale,y:SOURCE.cy+(-x*si+y*co)/a.scale}}
function signedDistance(g,p){return g.sign*((g.q.x-g.p.x)*(p.y-g.p.y)-(g.q.y-g.p.y)*(p.x-g.p.x))/g.length}
function growthOffset(g){const t=Math.max(0,Math.min(1,(g.age-.18)/.55));return g.distance*(t*t*(3-2*t))}
function visibleAt(a,q){return !a.growth||a.growth.planes.every(g=>signedDistance(g,q)+g.offset+growthOffset(g)>=0)}
function hit(a,p){
 if(!pixels)return false;
 const q=local(a,p),x=Math.round(q.x),y=Math.round(q.y);
 return x>=0&&y>=0&&x<SOURCE.w&&y<SOURCE.h&&visibleAt(a,q)&&pixels[(y*SOURCE.w+x)*4+3]>35
}
function point(e){const r=canvas.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top,t:performance.now()}}
function segmentHits(a,p,q){
 const d=Math.hypot(q.x-p.x,q.y-p.y);if(d<18)return false;
 const r=Math.hypot(SOURCE.cw,SOURCE.ch)*a.scale/2;
 if(a.x+r<Math.min(p.x,q.x)||a.x-r>Math.max(p.x,q.x)||a.y+r<Math.min(p.y,q.y)||a.y-r>Math.max(p.y,q.y))return false;
 const lp=local(a,p),lq=local(a,q),steps=Math.ceil(d/3);let n=0;
 for(let i=0;i<=steps;i++){
  const f=i/steps,x=Math.round(lp.x+(lq.x-lp.x)*f),y=Math.round(lp.y+(lq.y-lp.y)*f);
  if(x>=0&&y>=0&&x<SOURCE.w&&y<SOURCE.h&&pixels[(y*SOURCE.w+x)*4+3]>35&&(!a.growth||visibleAt(a,{x,y}))&&++n>=4)return true;
 }
 return false;
}
function clipHalf(poly,p,q,sign,offset=0){
 const cross=r=>sign*((q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x))+offset*Math.hypot(q.x-p.x,q.y-p.y);const result=[];
 for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],fa=cross(a),fb=cross(b);if(fa>=0)result.push(a);if((fa>=0)!==(fb>=0)){const t=fa/(fa-fb);result.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t})}}return result;
}
const sourceRect=[{x:0,y:0},{x:SOURCE.w,y:0},{x:SOURCE.w,y:SOURCE.h},{x:0,y:SOURCE.h}];
function createPlane(p,q,sign,offset=0){
 const g={p:{...p},q:{...q},sign,offset,length:Math.hypot(q.x-p.x,q.y-p.y)||1,age:0,distance:0};
 g.distance=Math.max(0,...sourceRect.map(r=>-signedDistance(g,r)-offset))+3;
 return g;
}
function visiblePolygon(a){
 let poly=sourceRect;
 if(a.growth)for(const g of a.growth.planes)poly=clipHalf(poly,g.p,g.q,g.sign,g.offset+growthOffset(g));
 return poly;
}
function slice(a,p,q){
 const pa=local(a,p),qa=local(a,q),dx=q.x-p.x,dy=q.y-p.y,len=Math.hypot(dx,dy)||1,nx=-dy/len,ny=dx/len;
 // Retain the part of any previous cut that is physically present now.
 const inherited=a.growth?a.growth.planes.filter(g=>g.distance-growthOffset(g)>1).map(g=>createPlane(g.p,g.q,g.sign,g.offset+growthOffset(g))):[];
 const parts=[-1,1].map(sign=>({sign,plane:createPlane(pa,qa,sign),count:0,bounds:{minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity}}));
 function collect(samples){
  for(const p of parts){p.count=0;p.bounds={minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity}}
  for(const sample of samples){
   if(a.growth&&!visibleAt(a,sample))continue;
   const p=parts[signedDistance(parts[1].plane,sample)>=0?1:0],b=p.bounds;
   p.count++;b.minX=Math.min(b.minX,sample.x);b.minY=Math.min(b.minY,sample.y);b.maxX=Math.max(b.maxX,sample.x);b.maxY=Math.max(b.maxY,sample.y)
  }
 }
 collect(solidSamples);
 if(parts.some(p=>p.count<4))collect(fineSamples);
 if(parts.some(p=>p.count<4))return false;
 wake(a);
 // Each fragment remains the same original sprite section. It separates physically,
 // and its missing side is progressively revealed from the cut plane.
 const old={...a};const targets=[a,{...a}];
 for(let i=0;i<2;i++){
  const part=parts[i],piece=targets[i],sign=part.sign;
  const side=Math.abs(nx)<.35?sign:Math.sign(nx)*sign;
  piece.x=old.x+nx*sign*7+side*4;piece.y=old.y+ny*sign*7;
  piece.vx=old.vx+nx*sign*125+side*155;
  piece.vy=old.vy+ny*sign*165-80;
  piece.av=old.av+sign*1.25;piece.angle=old.angle;piece.held=false;piece.sleeping=false;
  piece.scale=old.scale;piece.glow=1;
  piece.growth={planes:[...inherited.map(g=>({...g})),part.plane],age:0,bounds:part.bounds};
 }
 actors.push(targets[1]);cuts++;hasMoving=true;needsFrame=true;restDirty=true;
 // Mark the cut with a few brief, non-graphic sparkle particles.
 for(let i=0;i<(actors.length<70&&!eco?12:0);i++){const t=Math.random();const px=p.x+dx*t,py=p.y+dy*t;if(!hit(old,{x:px,y:py}))continue;if(sparks.length>=250)sparks.shift();sparks.push({x:px,y:py,vx:(Math.random()-.5)*190,vy:-50-Math.random()*140,life:.4+Math.random()*.35,r:2+Math.random()*3})}
 return true;
}
function trySlice(p,q){
 if(!pointer)return false;
 let count=0;
 // An actor can be cut once per swipe. New clones become eligible on the next swipe.
 for(const a of pointer.eligible){
  if(!pointer.sliced.has(a)&&segmentHits(a,p,q)){if(slice(a,p,q)){pointer.sliced.add(a);count++}}
 }
 if(count){updateCounters();updateStatus("Regrowing…");beep();if(navigator.vibrate)try{navigator.vibrate(18)}catch{}}
 return count>0;
}
function pickActor(p,touch){
 const front=actors.slice().reverse();
 const exact=q=>front.find(a=>hit(a,q))||(bf.hit(q)?bf.b:null);
 const direct=exact(p);
 if(direct||!touch)return direct;
 // Search nearest visible pixels first so a nearby hand is easy to catch.
 for(const radius of [8,16,23])for(let i=0;i<12;i++){
   const angle=i*Math.PI/6;
   const near=exact({x:p.x+radius*Math.cos(angle),y:p.y+radius*Math.sin(angle)});
   if(near)return near;
 }
 return null;
}
canvas.addEventListener("pointerdown",e=>{
 if(!loaded||pointer)return;e.preventDefault();const p=point(e);canvas.setPointerCapture(e.pointerId);pointer={id:e.pointerId,start:p,last:p,actor:null,eligible:actors.slice(),sliced:new Set(),vx:0,vy:0};
 if(mode==="grab"){
  const a=pickActor(p,e.pointerType==="touch");if(a){wake(a);pointer.actor=a;pointer.offsetX=a.x-p.x;pointer.offsetY=a.y-p.y;a.held=true;needsFrame=true;a.vx=a.vy=a.av=0;stage.classList.add("dragging");updateStatus(a===bf.b?"Squish!":"Holding Peggy")}
 }else{trail.push({...p,life:.22});needsFrame=true;}
});
canvas.addEventListener("pointermove",e=>{
 if(!pointer||e.pointerId!==pointer.id)return;e.preventDefault();const p=point(e),dt=Math.max(.008,(p.t-pointer.last.t)/1000);
 if(mode==="grab"&&pointer.actor){const a=pointer.actor;const vx=(p.x-pointer.last.x)/dt,vy=(p.y-pointer.last.y)/dt;pointer.vx=pointer.vx*.55+vx*.45;pointer.vy=pointer.vy*.55+vy*.45;if(a===bf.b){a.vx=pointer.vx;a.vy=pointer.vy;pointer.lastMotion=p.t}a.x=p.x+pointer.offsetX;a.y=p.y+pointer.offsetY;a.angle=Math.max(-.3,Math.min(.3,pointer.vx*.00023));}
 else if(mode==="slice"){bf.swipe(pointer.last,p);trail.push({...p,life:.22});const dist=Math.hypot(p.x-pointer.start.x,p.y-pointer.start.y);if(dist>22&&trySlice(pointer.start,p))$("gestureHint").classList.add("hide")}
 pointer.last=p;needsFrame=true;
});
function finish(e,cancel=false){
 if(!pointer||e.pointerId!==pointer.id)return;e.preventDefault();const p=point(e);
 if(pointer.actor){const a=pointer.actor;a.held=false;const stale=performance.now()-pointer.last.t>100;a.vx=cancel||stale?0:Math.max(-850,Math.min(850,pointer.vx));a.vy=cancel||stale?0:Math.max(-1100,Math.min(650,pointer.vy));a.av=a.vx*.002;stage.classList.remove("dragging");updateStatus(a===bf.b?"Boing!":"Dropped Peggy");$("gestureHint").classList.add("hide")}
 else if(mode==="slice"&&!cancel&&Math.hypot(p.x-pointer.start.x,p.y-pointer.start.y)>18){if(trySlice(pointer.start,p))$("gestureHint").classList.add("hide")}
 pointer=null;
}
canvas.addEventListener("pointerup",e=>finish(e));canvas.addEventListener("pointercancel",e=>finish(e,true));canvas.addEventListener("lostpointercapture",e=>{if(pointer&&pointer.id===e.pointerId)finish(e,true)});
document.addEventListener("dblclick",e=>e.preventDefault(),{passive:false});document.addEventListener("gesturestart",e=>e.preventDefault(),{passive:false});
function paintActor(c,a){
 if(!loaded)return;
 if(!a.growth&&Math.abs(a.angle)<.015){
  c.drawImage(renderSprite,a.x-SOURCE.cx*a.scale,a.y-SOURCE.cy*a.scale,SOURCE.w*a.scale,SOURCE.h*a.scale);return;
 }
 c.save();
 c.translate(a.x,a.y);c.rotate(a.angle);c.scale(a.scale,a.scale);c.translate(-SOURCE.cx,-SOURCE.cy);
 if(a.growth){
  const poly=visiblePolygon(a);if(poly.length<3){c.restore();return}
  c.beginPath();for(let i=0;i<poly.length;i++){const p=poly[i];if(i===0)c.moveTo(p.x,p.y);else c.lineTo(p.x,p.y)}c.closePath();c.clip();
 }
 c.drawImage(renderSprite,0,0,SOURCE.w,SOURCE.h);c.restore();
}
// When characters nearly completely overlap, avoid drawing identical visible poses
// repeatedly. Every individual remains in the physics, hit tests and population.
function visualCrowd(sleeping){
 const list=actors.filter(a=>a.sleeping===sleeping);
 if(!eco&&actors.length<70)return list;
 const cell=eco?12:actors.length>=400?12:7;
 const seen=new Map();
 for(const a of list){
  if(a.held){seen.set(a,a);continue}
  const x=Math.round(a.x/cell),y=Math.round(a.y/cell),angle=Math.round(a.angle/(cell/75));
  let key=x+","+y+","+angle;
  if(a.growth){
   key+=":g"+Math.round(a.growth.age/.06);
   for(const g of a.growth.planes){
    const dx=(g.q.x-g.p.x)/g.length,dy=(g.q.y-g.p.y)/g.length;
    key+=":"+g.sign+","+Math.round(dx*12)+","+Math.round(dy*12)+","+Math.round((signedDistance(g,{x:SOURCE.cx,y:SOURCE.cy})+g.offset+growthOffset(g))/45);
   }
  }
  seen.set(key,a);
 }
 return seen.values();
}
function paintRest(){
 restCtx.setTransform(dpr,0,0,dpr,0,0);restCtx.clearRect(0,0,w,h);
 restCtx.fillStyle="#456a5340";
 restCtx.beginPath();
 for(const a of actors)if(a.sleeping){const rx=Math.max(4,SOURCE.cw*a.scale*.21);restCtx.moveTo(a.x+rx,floor()+2);restCtx.ellipse(a.x,floor()+2,rx,4,0,0,Math.PI*2)}restCtx.fill();
 for(const a of visualCrowd(true))paintActor(restCtx,a);
 restDirty=false;
}
function animate(time){
 requestAnimationFrame(animate);
 if(studioPaused){lastPaint=time;return}
 const interval=eco?1000/24:actors.length>=160?1000/30:actors.length>=70?1000/45:1000/60;
 if(lastPaint&&time-lastPaint<interval-.8)return;
 const dt=Math.min(.065,(time-(lastPaint||time))/1000);lastPaint=time;
 if(bf.step(dt,time,actors.length))needsFrame=true;
 if(!hasMoving&&!restDirty&&!needsFrame&&!sparks.length&&!trail.length)return;
 const goal=targetScale();
 hasMoving=false;
 let slot=0;
 for(const a of actors){
  if(a.sleeping)continue;
  a.scale+=(goal-a.scale)*Math.min(1,dt*8);
  if(a.growth){a.growth.age+=dt;for(const g of a.growth.planes)g.age+=dt;if(a.growth.age>=.74)a.growth=null}
  const hw=SOURCE.cw*a.scale/2,hh=SOURCE.ch*a.scale/2;
  const gr=a.growth,t=gr?Math.max(0,Math.min(1,(gr.age-.18)/.55)):1;
  const contact=gr?((gr.bounds.maxY-SOURCE.cy)*(1-t)+(SOURCE.y+SOURCE.ch-SOURCE.cy)*t)*a.scale:hh;
  const left=gr?((gr.bounds.minX-SOURCE.cx)*(1-t)+(SOURCE.x-SOURCE.cx)*t)*a.scale:-hw;
  const right=gr?((gr.bounds.maxX-SOURCE.cx)*(1-t)+(SOURCE.x+SOURCE.cw-SOURCE.cx)*t)*a.scale:hw;
  if(!a.held){
   if(bf.active){bf.rush(a,slot++,dt,hw,hh);hasMoving=true;continue}
   a.vy+=1250*dt;a.x+=a.vx*dt;a.y+=a.vy*dt;a.angle+=a.av*dt;a.av*=Math.pow(.13,dt);a.angle*=Math.pow(.22,dt);
   if(a.y+contact>=floor()){
    a.y=floor()-contact;if(a.vy>125){a.vy*=-.37;a.vx*=.78;a.av*=.4}
    else{a.vy=0;a.vx*=Math.pow(.035,dt);a.angle*=Math.pow(.006,dt);
      if(!a.growth&&Math.abs(a.vx)<5&&Math.abs(a.angle)<.025&&Math.abs(a.av)<.12){
       a.sleeping=true;a.vx=a.vy=a.av=a.angle=0;restDirty=true;
      }
    }
   }
   if(a.x+left<5){a.x=5-left;a.vx=Math.abs(a.vx)*.46}if(a.x+right>w-5){a.x=w-5-right;a.vx=-Math.abs(a.vx)*.46}if(a.y<-hh*.7){a.y=-hh*.7;a.vy=Math.abs(a.vy)*.4}
  }
  if(!a.sleeping)hasMoving=true;
 }
 // Light crowd spacing only while a small crowd is moving.
 if(!bf.active&&hasMoving&&actors.length>1&&actors.length<=20){
  const ground=actors.filter(a=>!a.growth&&!a.held&&Math.abs(a.vy)<35&&floor()-a.y-SOURCE.ch*a.scale/2<4).sort((a,b)=>a.x-b.x);
  const pad=SOURCE.cw*goal/2+6,gap=Math.max(0,Math.min(SOURCE.cw*goal*.8,(w-2*pad)/Math.max(1,ground.length-1)));
  for(let i=1;i<ground.length;i++){
   const l=ground[i-1],r=ground[i],overlap=gap-(r.x-l.x);
   if(overlap>2&&(!l.sleeping||!r.sleeping)){wake(l);wake(r);const n=overlap*Math.min(.5,dt*6);l.x=Math.max(pad,l.x-n);r.x=Math.min(w-pad,r.x+n)}
  }
 }
 if(restDirty)paintRest();
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
 ctx.fillStyle="#c0d8c4";ctx.fillRect(0,floor(),w,h-floor());
 ctx.strokeStyle="#a9c7b1";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(0,floor());ctx.lineTo(w,floor());ctx.stroke();
 bf.draw(ctx);
 ctx.drawImage(restCanvas,0,0,w,h);
 if(actors.length<70&&!eco){
  ctx.fillStyle="#456a5328";ctx.beginPath();for(const a of actors)if(!a.sleeping){const rx=Math.max(4,SOURCE.cw*a.scale*.21);ctx.moveTo(a.x+rx,floor()+2);ctx.ellipse(a.x,floor()+2,rx,4,0,0,Math.PI*2)}ctx.fill();
 }
 for(const a of visualCrowd(false))paintActor(ctx,a);
 bf.hearts(ctx);
 for(const s of sparks){s.life-=dt;s.vy+=270*dt;s.x+=s.vx*dt;s.y+=s.vy*dt;ctx.globalAlpha=Math.max(0,s.life*2);ctx.fillStyle="#f0ffdc";ctx.beginPath();ctx.arc(s.x,s.y,s.r,0,Math.PI*2);ctx.fill()}ctx.globalAlpha=1;sparks=sparks.filter(s=>s.life>0);
 for(const p of trail)p.life-=dt;
 trail=trail.filter(p=>p.life>0);
 if(trail.length>1){ctx.save();ctx.lineCap="round";ctx.lineJoin="round";ctx.lineWidth=4;ctx.strokeStyle="#8be6c5";ctx.beginPath();ctx.moveTo(trail[0].x,trail[0].y);for(let i=1;i<trail.length;i++)ctx.lineTo(trail[i].x,trail[i].y);ctx.stroke();ctx.lineWidth=2;ctx.strokeStyle="#fffef1";ctx.stroke();ctx.restore()}
 needsFrame=hasMoving||sparks.length>0||trail.length>0;
}
base.onload=()=>{if(loaded)return;try{loaded=true;rebuild();resize();setOutfit(outfitId);animate(performance.now());base.hidden=true;updateStatus("Ready to regrow")}catch(error){loaded=false;base.hidden=false;$("stageStatus").textContent="Could not initialize the game";console.error(error)}};
base.onerror=()=>{$("stageStatus").textContent="Sprite could not load"};
if(base.complete&&base.naturalWidth&&!loaded){base.onload()}
})();
