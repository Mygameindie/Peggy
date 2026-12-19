"use strict";
function mountStudio(wardrobe, prefix, owner) {
const $=id=>document.getElementById(prefix+id);
const studio=$("clothingStudio"),layer=$("drawingCanvas"),guide=$("guideCanvas");
const W=1134,H=1500,ctx=layer.getContext("2d",{willReadFrequently:true}),guideCtx=guide.getContext("2d");
const backup=document.createElement("canvas");backup.width=W;backup.height=H;
const backupCtx=backup.getContext("2d",{willReadFrequently:true});
const colors=["#315e8a","#eebf77","#f8f2dd","#22272d","#dd8d98","#91b9a2","#a995d5","#ffffff"];
let tool="pencil",active=null,lastPen=-Infinity,dirty=false,opened=false,undo=[],redo=[],dbPromise=null,records=[],currentId=null,revision=0,busy=false,pendingAction=null,loadTicket=0,wearTicket=0,restoreFinished=false,persistQueue=Promise.resolve();
const MAX_HISTORY=36*1024*1024;
const status=message=>{$("studioStatus").textContent=message};

function paintGuide(){
 const base=wardrobe.base;
 if(!base.naturalWidth)return;
 guideCtx.clearRect(0,0,W,H);
 if(wardrobe.drawGuide)wardrobe.drawGuide(guideCtx);else guideCtx.drawImage(base,47,100,1040,1242);
}
wardrobe.base.addEventListener("load",()=>{if(opened)paintGuide()});
function openStudio(){
 if(opened)return;opened=true;paintGuide();studio.hidden=false;
 const chosen=wardrobe.getActive();
 if(!dirty&&chosen.type==="custom"&&chosen.customId&&chosen.customId!==currentId)loadDesign(chosen.customId);
 renderGallery();
 document.body.classList.add("studio-open");
 window.PeggyWardrobe.pause(true);
 $("closeStudio").focus();
}
function closeStudio(){
 if(!opened)return;
 if(active)finishStroke(false);
 cancelConfirmation();opened=false;studio.hidden=true;document.body.classList.remove("studio-open");
 window.PeggyWardrobe.pause(false);$("openStudio").focus();
}
$("openStudio").onclick=openStudio;$("closeStudio").onclick=closeStudio;
$("showGuide").onchange=()=>guide.classList.toggle("guide-hidden",!$("showGuide").checked);
$("penOnly").onchange=()=>status($("penOnly").checked?"Pen only is on. Finger touches will not draw.":"Finger, mouse and pen drawing enabled.");

function setTool(next){
 tool=next;
 for(const name of ["pencil","eraser","bucket"]){const b=$(name+"Tool");b.classList.toggle("selected",name===next);b.setAttribute("aria-pressed",name===next)}
 status(next==="bucket"?"Fill a closed outline or recolor a filled area.":next==="eraser"?"Erase your clothing layer without affecting the character.":"Draw on the transparent clothing layer.");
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
 if(busy||pendingAction)return false;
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
 if(e.key==="Escape"){if(pendingAction)cancelConfirmation();else closeStudio();return}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z"){e.preventDefault();e.shiftKey?redoStroke():undoStroke()}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="y"){e.preventDefault();redoStroke()}
});

// Multiple independent designs. Store a revisioned catalog so a deleted outfit
// cannot be resurrected by an old fallback copy on reload.
const DB_KEY="gallery-v2",LOCAL_KEY=owner+"_gallery_v2",ACTIVE_KEY=owner+"_custom_active";
function getDb(){
 if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
  try{
   const request=indexedDB.open(owner+"-clothing-v1",1);
   request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains("outfits"))request.result.createObjectStore("outfits")};
   request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);request.onblocked=()=>reject(new Error("Storage unavailable"));
  }catch(e){reject(e)}
 });
 return dbPromise;
}
function timed(promise,ms=3000){
 return new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error("Storage timed out")),ms);Promise.resolve(promise).then(v=>{clearTimeout(timeout);resolve(v)},e=>{clearTimeout(timeout);reject(e)})})
}
function pngBlob(){return new Promise((resolve,reject)=>layer.toBlob(blob=>blob?resolve(blob):reject(new Error("PNG export failed")),"image/png"))}
function idbRead(key){
 return getDb().then(db=>new Promise((resolve,reject)=>{const req=db.transaction("outfits").objectStore("outfits").get(key);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)}))
}
function readLocal(key){try{return localStorage.getItem(key)}catch{return null}}
function writeLocal(key,value){try{localStorage.setItem(key,value);return true}catch{return false}}
function removeLocal(key){try{localStorage.removeItem(key)}catch{}}
function validCatalog(value){
 return value&&value.version===2&&Number.isFinite(value.revision)&&Array.isArray(value.items)&&value.items.every(r=>typeof r.id==="string"&&typeof r.name==="string"&&typeof r.png==="string"&&r.png.startsWith("data:image/png"))
}
function localCatalog(){try{const v=JSON.parse(readLocal(LOCAL_KEY)||"null");return validCatalog(v)?v:null}catch{return null}}
function persistCatalog(){
 revision=Math.max(Date.now(),revision+1);
 const snapshot={version:2,revision,items:records.map(r=>({...r}))};
 // Local mirror is immediate; it also acts as a durable deletion record if IndexedDB
 // is blocked in a browser preview. All IndexedDB writes are sent in order.
 const localOK=writeLocal(LOCAL_KEY,JSON.stringify(snapshot));
 if(localOK)removeLocal(owner+"_custom_png");
 const operation=async()=>{
   try{
    const db=await timed(getDb());
    await timed(new Promise((resolve,reject)=>{const tx=db.transaction("outfits","readwrite");const store=tx.objectStore("outfits");store.put(snapshot,DB_KEY);store.delete("custom");tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)}));
    removeLocal(owner+"_custom_png");return true;
   }catch{return localOK}
 };
 persistQueue=persistQueue.catch(()=>false).then(operation);
 return persistQueue;
}
function decodePNG(src){
 return new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(new Error("PNG could not be opened"));image.src=src})
}
function readBlob(blob){
 return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob)})
}
function nextName(){let n=1,names=new Set(records.map(x=>x.name.toLowerCase()));while(names.has(("Custom "+n).toLowerCase()))n++;return "Custom "+n}
function newId(){return typeof crypto!=="undefined"&&typeof crypto.randomUUID==="function"?crypto.randomUUID():"custom-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,10)}
function findRecord(id){return records.find(r=>r.id===id)}
function setBusy(value){busy=value;$("saveOutfit").disabled=busy;$("deleteOutfit").disabled=busy||!currentId;$("newOutfit").disabled=busy;$("studioOutfits").disabled=busy}
function renderGallery(){
 const active=wardrobe.getActive();
 const main=$("customOutfitList"),select=$("studioOutfits");
 main.replaceChildren();select.replaceChildren();
 const blank=document.createElement("option");blank.value="";blank.textContent="New design";select.append(blank);
 for(const r of records){
  const opt=document.createElement("option");opt.value=r.id;opt.textContent=r.name;select.append(opt);
  const b=document.createElement("button");b.className="outfit-chip";b.textContent=r.name;b.title="Wear "+r.name;
  const chosen=active.type==="custom"&&active.customId===r.id;b.classList.toggle("active",chosen);b.setAttribute("aria-pressed",chosen);
  b.onclick=()=>wearRecord(r.id,true);main.append(b);
 }
 select.value=currentId||"";$("deleteOutfit").disabled=busy||!currentId||!findRecord(currentId);
}
if(typeof window.addEventListener==="function")window.addEventListener(owner+":outfit",e=>{if(e.detail?.type!=="custom")wearTicket++;renderGallery()});
function cancelConfirmation(){
 pendingAction=null;$("outfitConfirm").hidden=true;
}
function askConfirmation(message,button,action){
 pendingAction=action;$("confirmMessage").textContent=message;$("confirmOutfitAction").textContent=button;
 $("outfitConfirm").hidden=false;$("confirmOutfitAction").focus();$("outfitConfirm").scrollIntoView?.({block:"nearest"});
}
$("cancelOutfitAction").onclick=()=>{cancelConfirmation();renderGallery();status("Cancelled.")};
$("confirmOutfitAction").onclick=()=>{const action=pendingAction;cancelConfirmation();if(action)action()};
function initDraft(){
 ctx.globalCompositeOperation="source-over";ctx.clearRect(0,0,W,H);
 undo=[];redo=[];dirty=false;historyState();
}
function newDesign(){
 loadTicket++;currentId=null;initDraft();$("outfitName").value=nextName();renderGallery();status("New design. Draw on the guide, then save it.");
}
async function loadDesign(id){
 if(!id){newDesign();return}
 const record=findRecord(id);if(!record)return;
 const token=++loadTicket;setBusy(true);status("Loading "+record.name+"…");
 try{
  const image=await decodePNG(record.png);
  if(token!==loadTicket||!findRecord(id))return;
  currentId=id;initDraft();ctx.drawImage(image,0,0,W,H);$("outfitName").value=record.name;status("Editing "+record.name+".");
 }catch{status("Could not open this outfit.")}
 finally{if(token===loadTicket){setBusy(false);renderGallery()}}
}
function requestSwitch(id){
 if(busy||id===currentId&&id!==null){renderGallery();return}
 if(active)finishStroke();
 if(dirty){renderGallery();askConfirmation("Discard unsaved changes to this drawing?","Discard",()=>loadDesign(id));return}
 loadDesign(id);
}
$("newOutfit").onclick=()=>requestSwitch(null);
$("studioOutfits").onchange=()=>requestSwitch($("studioOutfits").value||null);
$("outfitName").oninput=()=>{dirty=true};

async function wearRecord(id,activate=true){
 const r=findRecord(id);if(!r)return;
 const ticket=++wearTicket;
 try{
  const img=await decodePNG(r.png);
  if(ticket!==wearTicket||!findRecord(id))return;
  wardrobe.setCustomLayer(img,activate,id);
  writeLocal(ACTIVE_KEY,id);renderGallery();
 }catch{status("Could not wear "+r.name+".")}
}
async function restoreGallery(){
 const fromLocal=localCatalog();let fromDB=null;
 try{const value=await timed(idbRead(DB_KEY));if(validCatalog(value))fromDB=value}catch{}
 const catalog=fromDB&&(!fromLocal||fromDB.revision>fromLocal.revision)?fromDB:fromLocal;
 if(catalog){records=catalog.items;revision=catalog.revision;}
 else{
  // Migrate the earlier single saved outfit without overwriting a v2 catalog.
  let legacy=readLocal(owner+"_custom_png");
  if(!legacy){try{const blob=await timed(idbRead("custom"),1200);if(blob)legacy=typeof blob==="string"?blob:await readBlob(blob)}catch{}}
  if(typeof legacy==="string"&&legacy.startsWith("data:image/png")){
   records=[{id:"legacy-custom",name:"My outfit",png:legacy}];persistCatalog();
  }
 }
 restoreFinished=true;renderGallery();
 const active=wardrobe.getActive();
 const remembered=findRecord(readLocal(ACTIVE_KEY))||records[0];
 if(active.type==="custom"){
  if(remembered)await wearRecord(remembered.id,true);
  else wardrobe.deleteCustomLayer();
 }
 if(!busy&&!dirty&&currentId===null&&remembered&&opened)loadDesign(remembered.id);
}
const ready=restoreGallery();
$("deleteOutfit").onclick=()=>{
 if(!currentId||busy)return;
 if(active)finishStroke();
 const id=currentId,r=findRecord(id);if(!r)return;
 askConfirmation("Delete “"+r.name+"” permanently? Your other outfits will stay saved.","Delete",()=>{
  records=records.filter(x=>x.id!==id);wearTicket++;wardrobe.deleteCustomLayer(id);
  if(readLocal(ACTIVE_KEY)===id)removeLocal(ACTIVE_KEY);
  newDesign();renderGallery();status(r.name+" deleted.");
  persistCatalog().then(ok=>{if(!ok)status(r.name+" removed in this session, but device storage could not be updated.")});
 });
};
$("saveOutfit").onclick=async()=>{
 if(busy||pendingAction)return;
 if(active)finishStroke();
 setBusy(true);status("Saving clothing…");
 try{
  if(!restoreFinished)await ready;
  const id=currentId||newId(),name=$("outfitName").value.trim().slice(0,40)||nextName();
  const record={id,name,png:layer.toDataURL("image/png")};
  const at=records.findIndex(x=>x.id===id);if(at>=0)records[at]=record;else records.push(record);
  currentId=id;dirty=false;wearTicket++;
  wardrobe.setCustomLayer(layer,true,id);writeLocal(ACTIVE_KEY,id);
  renderGallery();status(name+" is ready to wear.");
  const saved=await persistCatalog();
  if(saved){status(name+" saved on this device.");closeStudio()}
  else status("Wearing "+name+", but storage is full or unavailable. Export the PNG to keep it.");
 }catch{status("Could not save the clothing. Try exporting your PNG.")}
 finally{setBusy(false);renderGallery()}
};
$("exportClothes").onclick=async()=>{
 try{
  const blob=await pngBlob(),url=URL.createObjectURL(blob);
  const a=document.createElement("a");a.href=url;a.download=($("outfitName").value.trim()||owner+"-custom-outfit").replace(/[^A-Za-z0-9_-]+/g,"-")+".png";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
  status("Transparent clothing PNG ready.");
 }catch{status("Could not export the PNG.")}
};
newDesign();
}
// Copy the empty template before mounting either independent editor.
const copy=document.getElementById("clothingStudio").cloneNode(true);
for(const el of [copy,...copy.querySelectorAll("*")]){
 for(const attr of ["id","for","aria-labelledby"])if(el.hasAttribute(attr))el.setAttribute(attr,"bf-"+el.getAttribute(attr));
}
copy.querySelector("h1").textContent="Boyfriend";
copy.querySelector(".studio-heading p").textContent="Draw clothes on his base.";
copy.querySelector("canvas:last-child").setAttribute("aria-label","Draw clothing for boyfriend");
document.body.append(copy);
mountStudio(window.PeggyWardrobe,"","peggy");
mountStudio(window.BoyfriendWardrobe,"bf-","boyfriend");
