"use strict";
(() => {
const $=id=>document.getElementById(id);
const studio=$("clothingStudio"),layer=$("drawingCanvas"),guide=$("guideCanvas");
const W=1134,H=1500,ctx=layer.getContext("2d",{willReadFrequently:true}),guideCtx=guide.getContext("2d");
const backup=document.createElement("canvas");backup.width=W;backup.height=H;
const backupCtx=backup.getContext("2d",{willReadFrequently:true});
const colors=["#315e8a","#eebf77","#f8f2dd","#22272d","#dd8d98","#91b9a2","#a995d5","#ffffff"];
let tool="pencil",active=null,lastPen=-Infinity,dirty=false,opened=false,undo=[],redo=[],dbPromise=null,savedLoaded=false,restoreEpoch=0,storageSource=null;
const MAX_HISTORY=36*1024*1024;
const status=message=>{$("studioStatus").textContent=message};

function paintGuide(){
 const base=window.PeggyWardrobe.base;
 if(!base.naturalWidth)return;
 guideCtx.clearRect(0,0,W,H);
 guideCtx.drawImage(base,47,100,1040,1242);
}
window.PeggyWardrobe.base.addEventListener("load",()=>{if(opened)paintGuide()});
function openStudio(){
 if(opened)return;opened=true;paintGuide();studio.hidden=false;
 document.body.classList.add("studio-open");
 window.PeggyWardrobe.pause(true);
 $("closeStudio").focus();
}
function closeStudio(){
 if(!opened)return;
 if(active)finishStroke(false);
 opened=false;studio.hidden=true;document.body.classList.remove("studio-open");
 window.PeggyWardrobe.pause(false);$("openStudio").focus();
}
$("openStudio").onclick=openStudio;$("closeStudio").onclick=closeStudio;
$("showGuide").onchange=()=>guide.classList.toggle("guide-hidden",!$("showGuide").checked);
$("penOnly").onchange=()=>status($("penOnly").checked?"Pen only is on. Finger touches will not draw.":"Finger, mouse and pen drawing enabled.");

function setTool(next){
 tool=next;
 for(const name of ["pencil","eraser","bucket"]){const b=$(name+"Tool");b.classList.toggle("selected",name===next);b.setAttribute("aria-pressed",name===next)}
 status(next==="bucket"?"Fill a closed outline or recolor a filled area.":next==="eraser"?"Erase your clothing layer without affecting Peggy.":"Draw on the transparent clothing layer.");
}
for(const name of ["pencil","eraser","bucket"])$(name+"Tool").onclick=()=>setTool(name);

function updatePalette(){
 for(const b of $("studioPalette").children)b.classList.toggle("selected",b.dataset.color===$("brushColor").value);
}
for(const color of colors){
 const b=document.createElement("button");b.className="studio-swatch";b.dataset.color=color;b.style.backgroundColor=color;
 b.title=color;b.setAttribute("aria-label","Color "+color);
 b.onclick=()=>{$("brushColor").value=color;updatePalette()};$("studioPalette").append(b);
}
$("brushColor").oninput=updatePalette;updatePalette();
$("brushSize").oninput=()=>{$("sizeValue").textContent=$("brushSize").value+" px"};
function snapshot(){backupCtx.clearRect(0,0,W,H);backupCtx.drawImage(layer,0,0)}
function historyState(){$("undoStroke").disabled=!undo.length;$("redoStroke").disabled=!redo.length}
function patch(rect){
 if(!rect||rect.w<=0||rect.h<=0)return;
 const before=backupCtx.getImageData(rect.x,rect.y,rect.w,rect.h);
 const after=ctx.getImageData(rect.x,rect.y,rect.w,rect.h);
 undo.push({x:rect.x,y:rect.y,before,after,bytes:before.data.byteLength+after.data.byteLength});
 redo=[];
 let bytes=undo.reduce((sum,p)=>sum+p.bytes,0);
 while(undo.length>1&&(bytes>MAX_HISTORY||undo.length>24)){bytes-=undo.shift().bytes}
 dirty=true;historyState();
}
function undoStroke(){
 if(active||!undo.length)return;
 const change=undo.pop();ctx.putImageData(change.before,change.x,change.y);redo.push(change);dirty=true;historyState();status("Undid last edit.");
}
function redoStroke(){
 if(active||!redo.length)return;
 const change=redo.pop();ctx.putImageData(change.after,change.x,change.y);undo.push(change);dirty=true;historyState();status("Redid last edit.");
}
$("undoStroke").onclick=undoStroke;$("redoStroke").onclick=redoStroke;
$("clearDrawing").onclick=()=>{if(active)return;snapshot();ctx.clearRect(0,0,W,H);patch({x:0,y:0,w:W,h:H});status("Clothing layer cleared. Undo to restore.")};

function point(e){
 const r=active?.rect||layer.getBoundingClientRect();
 let pressure=e.pointerType==="pen"?Math.max(.15,Math.min(1,e.pressure>0?e.pressure:.45)):1;
 return {x:(e.clientX-r.left)*W/r.width,y:(e.clientY-r.top)*H/r.height,p:pressure};
}
function radius(p){return Math.max(.7,Number($("brushSize").value)*(.25+.75*p.p)/2)}
function expandBounds(stroke,p,r){
 const pad=r+4;stroke.minX=Math.min(stroke.minX,p.x-pad);stroke.minY=Math.min(stroke.minY,p.y-pad);
 stroke.maxX=Math.max(stroke.maxX,p.x+pad);stroke.maxY=Math.max(stroke.maxY,p.y+pad);
}
function dot(p){
 const r=radius(p);ctx.globalCompositeOperation=tool==="eraser"?"destination-out":"source-over";
 ctx.fillStyle=tool==="eraser"?"#000":$("brushColor").value;ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.fill();expandBounds(active,p,r);
}
function strokeTo(p){
 const prev=active.last,r0=radius(prev),r1=radius(p);
 ctx.globalCompositeOperation=tool==="eraser"?"destination-out":"source-over";
 ctx.strokeStyle=ctx.fillStyle=tool==="eraser"?"#000":$("brushColor").value;
 ctx.lineCap="round";ctx.lineJoin="round";
 const distance=Math.hypot(p.x-prev.x,p.y-prev.y);
 // Interpolated pressure gives a smooth tapered stroke with real stylus events.
 const steps=Math.max(1,Math.ceil(distance/Math.max(1,Math.min(r0,r1)*.65)));
 for(let i=1;i<=steps;i++){const t=i/steps;ctx.beginPath();ctx.arc(prev.x+(p.x-prev.x)*t,prev.y+(p.y-prev.y)*t,r0+(r1-r0)*t,0,Math.PI*2);ctx.fill()}
 expandBounds(active,p,Math.max(r0,r1));active.last=p;
}
function strokeRect(stroke){
 const x=Math.max(0,Math.floor(stroke.minX)),y=Math.max(0,Math.floor(stroke.minY));
 const x1=Math.min(W,Math.ceil(stroke.maxX)),y1=Math.min(H,Math.ceil(stroke.maxY));
 return {x,y,w:x1-x,h:y1-y};
}
function finishStroke(cancel=false){
 if(!active)return;
 const s=active;active=null;ctx.globalCompositeOperation="source-over";
 if(s.kind==="pen")lastPen=performance.now();
 if(cancel){ctx.clearRect(0,0,W,H);ctx.drawImage(backup,0,0)}
 else{patch(strokeRect(s));status(tool==="eraser"?"Erased clothing.":"Clothing drawing updated.")}
 // releasePointerCapture can dispatch lostpointercapture; active is already null.
 try{if(layer.hasPointerCapture?.(s.id))layer.releasePointerCapture(s.id)}catch{}
}
function allowInput(e){
 if(e.pointerType==="pen"){lastPen=performance.now();return true}
 if(e.pointerType==="touch"&&($("penOnly").checked||performance.now()-lastPen<500))return false;
 if($("penOnly").checked&&e.pointerType!=="pen")return false;
 return e.button===undefined||e.button===0;
}

let fillQueue=null,fillSeen=null;
function hexRgb(hex){const n=parseInt(hex.slice(1),16);return[(n>>16)&255,(n>>8)&255,n&255,255]}
function floodFill(x,y){
 x=Math.floor(x);y=Math.floor(y);if(x<0||x>=W||y<0||y>=H)return false;
 const image=ctx.getImageData(0,0,W,H),data=image.data,seed=y*W+x,at=seed*4;
 const target=[data[at],data[at+1],data[at+2],data[at+3]],replacement=hexRgb($("brushColor").value);
 const transparent=target[3]<28;
 if(!transparent&&target.every((v,i)=>v===replacement[i]))return false;
 fillQueue||=new Int32Array(W*H);fillSeen||=new Uint8Array(W*H);fillSeen.fill(0);
 let head=0,tail=0,minX=x,minY=y,maxX=x,maxY=y;
 function append(index){
  if(fillSeen[index])return;fillSeen[index]=1;
  const p=index*4,match=transparent?data[p+3]<28:Math.abs(data[p+3]-target[3])<=28&&Math.abs(data[p]-target[0])<=20&&Math.abs(data[p+1]-target[1])<=20&&Math.abs(data[p+2]-target[2])<=20;
  if(match)fillQueue[tail++]=index;
 }
 append(seed);
 while(head<tail){
  const i=fillQueue[head++],xx=i%W,yy=(i-xx)/W;
  // Keep the blank background transparent: only closed transparent regions can be filled.
  if(transparent&&(xx===0||xx===W-1||yy===0||yy===H-1)){status("Close your outline first, then tap inside it.");return false}
  const p=i*4;data[p]=replacement[0];data[p+1]=replacement[1];data[p+2]=replacement[2];data[p+3]=255;
  if(xx<minX)minX=xx;if(xx>maxX)maxX=xx;if(yy<minY)minY=yy;if(yy>maxY)maxY=yy;
  if(xx>0)append(i-1);if(xx<W-1)append(i+1);if(yy>0)append(i-W);if(yy<H-1)append(i+W);
 }
 if(!tail)return false;
 const rect={x:minX,y:minY,w:maxX-minX+1,h:maxY-minY+1};
 snapshot();ctx.putImageData(image,0,0,rect.x,rect.y,rect.w,rect.h);patch(rect);status("Filled area.");return true;
}
layer.addEventListener("pointerdown",e=>{
 e.preventDefault();if(!allowInput(e))return;
 if(active){if(e.pointerType==="pen"&&active.kind!=="pen")finishStroke(true);else return}
 const p=point(e);
 if(tool==="bucket"){floodFill(p.x,p.y);return}
 snapshot();active={id:e.pointerId,kind:e.pointerType,rect:layer.getBoundingClientRect(),last:p,minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
 try{layer.setPointerCapture(e.pointerId)}catch{}
 dot(p);
},{passive:false});
layer.addEventListener("pointermove",e=>{
 if(!active||active.id!==e.pointerId)return;e.preventDefault();
 let events;try{events=e.getCoalescedEvents?.()}catch{}
 if(!events||!events.length)events=[e];
 for(const event of events){const p=point(event);strokeTo(p)}
},{passive:false});
layer.addEventListener("pointerup",e=>{if(!active||active.id!==e.pointerId)return;e.preventDefault();if(Math.hypot(point(e).x-active.last.x,point(e).y-active.last.y)>.1)strokeTo(point(e));finishStroke()},{passive:false});
layer.addEventListener("pointercancel",e=>{if(active?.id===e.pointerId)finishStroke()});
layer.addEventListener("lostpointercapture",e=>{if(active?.id===e.pointerId)finishStroke()});
document.addEventListener("keydown",e=>{
 if(!opened)return;
 if(e.key==="Escape"){closeStudio();return}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z"){e.preventDefault();e.shiftKey?redoStroke():undoStroke()}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="y"){e.preventDefault();redoStroke()}
});

function getDb(){
 if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
  try{
   const request=indexedDB.open("peggy-clothing-v1",1);
   request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains("outfits"))request.result.createObjectStore("outfits")};
   request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);request.onblocked=()=>reject(new Error("Storage unavailable"));
  }catch(e){reject(e)}
 });
 return dbPromise;
}
function pngBlob(){return new Promise((resolve,reject)=>layer.toBlob(blob=>blob?resolve(blob):reject(new Error("PNG export failed")),"image/png"))}
async function persist(){
 try{
  const blob=await pngBlob(),db=await getDb();
  await new Promise((resolve,reject)=>{const tx=db.transaction("outfits","readwrite");tx.objectStore("outfits").put(blob,"custom");tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});
  storageSource="idb";try{localStorage.removeItem("peggy_custom_png")}catch{}
  return true;
 }catch(e){
  try{localStorage.setItem("peggy_custom_png",layer.toDataURL("image/png"));storageSource="local";return true}catch{return false}
 }
}
async function readPersisted(){
 try{
  const db=await getDb();
  const blob=await new Promise((resolve,reject)=>{const req=db.transaction("outfits").objectStore("outfits").get("custom");req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
  if(blob){storageSource="idb";return blob}
 }catch{}
 try{const image=localStorage.getItem("peggy_custom_png");if(image)storageSource="local";return image}catch{return null}
}
async function restoreSaved(){
 const epoch=restoreEpoch;
 try{
  const source=await readPersisted();if(!source)return;
  const url=typeof source==="string"?source:URL.createObjectURL(source);
  const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url});
  if(typeof source!=="string")URL.revokeObjectURL(url);
  if(epoch!==restoreEpoch)return;
  if(!dirty){ctx.clearRect(0,0,W,H);ctx.drawImage(img,0,0,W,H)}
  window.PeggyWardrobe.setCustomLayer(img,false);savedLoaded=true;status("Saved custom outfit loaded.");
 }catch{status("Could not restore the saved outfit. You can create a new one.")}
}
async function deletePersisted(){
 const prior=storageSource;let localOK=false,idbOK=false;
 try{localStorage.removeItem("peggy_custom_png");localOK=true}catch{}
 try{
  const db=await getDb();
  await new Promise((resolve,reject)=>{const tx=db.transaction("outfits","readwrite");tx.objectStore("outfits").delete("custom");tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});
  idbOK=true;
 }catch{}
 storageSource=null;
 return (prior!=="local"||localOK)&&(prior!=="idb"||idbOK)&&(localOK||idbOK);
}
$("deleteOutfit").onclick=async()=>{
 if(active)finishStroke();
 if(!window.confirm("Delete your custom outfit and clear its drawing? This cannot be undone."))return;
 restoreEpoch++;
 $("deleteOutfit").disabled=true;$("saveOutfit").disabled=true;status("Deleting custom outfit…");
 try{
  const removed=await deletePersisted();
  window.PeggyWardrobe.deleteCustomLayer();
  ctx.globalCompositeOperation="source-over";ctx.clearRect(0,0,W,H);
  undo=[];redo=[];dirty=false;savedLoaded=false;historyState();
  status(removed?"Custom outfit deleted. You can draw a new one.":"Outfit removed from this session, but device storage could not be fully cleared.");
 }catch{status("Could not delete the outfit.")}
 finally{$("deleteOutfit").disabled=false;$("saveOutfit").disabled=false}
};
$("saveOutfit").onclick=async()=>{
 if(active)finishStroke();
 $("saveOutfit").disabled=true;$("deleteOutfit").disabled=true;status("Saving clothing…");
 try{
  window.PeggyWardrobe.setCustomLayer(layer,true);
  const saved=await persist();savedLoaded=saved;
  if(saved){status("Outfit saved on this device.");closeStudio()}
  else status("Wearing your outfit, but local storage is full or unavailable. Export your PNG to keep a copy.");
 }catch{status("Could not apply the clothing. Try exporting your PNG.")}
 finally{$("saveOutfit").disabled=false;$("deleteOutfit").disabled=false}
};
$("exportClothes").onclick=async()=>{
 try{
  const blob=await pngBlob(),url=URL.createObjectURL(blob);
  const a=document.createElement("a");a.href=url;a.download="Peggy-custom-outfit.png";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
  status("Transparent clothing PNG ready.");
 }catch{status("Could not export the PNG.")}
};
restoreSaved();
})();
