'use strict';
// Separate from the sliceable actor list. Coordinates are in stage pixels.
function createBoyfriend(ui, notify, redraw) {
 const b={x:0,y:0,vx:0,vy:0,held:false};
 let r, width, ground, attack=false, age=0, squash=0, speed=0, count=0;
 const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
 const original='#fed770', picker=ui('bfColor'), mode=ui('bfMode');
 let color=original, previous=original, fade=1, next=0;
 function choose(){
   previous=color;
   fade=mode.value==='random'?0:1;
   const hue=(parseInt(previous.slice(4))||0)+45+Math.floor(Math.random()*270);
   color=mode.value==='random' ? 'hsl('+(hue%360)+' 80% 73%)'
     : mode.value==='custom'?picker.value:original;
   next=performance.now()+5000;
   redraw();
 }
 mode.onchange=choose;
 picker.oninput=()=>{mode.value='custom';choose()};
 function setAttack(on){
   attack=on; age=0;
   ui('attack').disabled=on;
   ui('escape').disabled=!on;
   redraw();
 }
 function resize(w,f,size){
   r=size*.598;
   b.x=width?b.x*w/width:w*.73;
   b.y=ground?f-(ground-b.y)*r/(b.r||r):f-r;
   width=w;ground=f;b.r=r;
 }
 function reset(){
   setAttack(false);
   Object.assign(b,{x:width*.73,y:ground-r,vx:0,vy:0,held:false});
   squash=speed=0;
 }
 function launch(list,wake){
   setAttack(false);
   speed=-7;
   for(const a of list){
     if(a.held)continue;
     wake(a);
     const side=a.x===b.x?(Math.random()<.5?-1:1):Math.sign(a.x-b.x);
     a.vx=side*(240+Math.random()*530);
     a.vy=-Math.sqrt(2500*ground)*(.48+Math.random()*.38);
     a.av=side*5;
   }
   notify('Escape!');
 }

 const baseArt=new Image(), clothes=new Image(), portrait=document.createElement("canvas"), outfit=document.createElement("canvas"), mask=document.createElement('canvas'), tint=document.createElement('canvas');
 picker.value=original;
 let alpha, lastColor;
 const prior=document.createElement("canvas");

 let selected="outfit1", design=null, designId=null;
 const briefs=ui("briefColor"), briefLayer=document.createElement("canvas");
 try{
   const saved=localStorage.getItem("boyfriend_outfit");
   if(["outfit1","custom","base"].includes(saved))selected=saved;
   briefs.value=localStorage.getItem("boyfriend_briefs")||"#ffffff";
 }catch{}
 function wear(type){
   selected=type;
   try{localStorage.setItem("boyfriend_outfit",type)}catch{}
   for(const key of ["base","outfit1"]){
     const button=ui(key==="base"?"bf-baseOutfit":"bf-outfit1");
     button.classList.toggle("active",type===key);
     button.setAttribute("aria-pressed",type===key);
   }
   compose();
   if(window.dispatchEvent)window.dispatchEvent(new CustomEvent("boyfriend:outfit",{detail:{type}}));
 }
 ui("bf-baseOutfit").onclick=()=>wear("base");
 ui("bf-outfit1").onclick=()=>wear("outfit1");
 window.BoyfriendWardrobe={
   base:baseArt,
   drawGuide(c){c.drawImage(baseArt,45,47);if(briefLayer.width===1044)c.drawImage(briefLayer,45,47)},
   getActive:()=>({type:selected,customId:designId}),
   setCustomLayer(source,activate,id){
     design=document.createElement("canvas");design.width=1134;design.height=1500;
     design.getContext("2d").drawImage(source,0,0);
     designId=id;if(activate)wear("custom");
   },
   deleteCustomLayer(id){
     if(id&&id!==designId)return;
     design=null;designId=null;if(selected==="custom")wear("base");
   }
 };
 function colorBriefs(){
   try{localStorage.setItem("boyfriend_briefs",briefs.value)}catch{}
   if(!briefLayer.width||briefLayer.width!==1044)return;
   const c=briefLayer.getContext("2d");
   c.globalCompositeOperation="source-in";c.fillStyle=briefs.value;
   c.fillRect(0,0,briefLayer.width,briefLayer.height);
   c.globalCompositeOperation="source-over";redraw();
 }
 briefs.oninput=colorBriefs;
 ui("resetBrief").onclick=()=>{briefs.value="#ffffff";colorBriefs()};
 wear(selected);
 function compose(){
   if(!baseArt.naturalWidth)return;
   // Crop origins on the shared canvas are (45,47) and (139,439).
   const custom=selected==="custom"&&design;
   const extra=selected==="outfit1"&&clothes.naturalWidth?21:0;
   portrait.width=outfit.width=baseArt.naturalWidth;
   portrait.height=outfit.height=baseArt.naturalHeight+extra;
   portrait.getContext("2d").drawImage(baseArt,0,0);
   mask.width=tint.width=portrait.width;
   mask.height=tint.height=portrait.height;
   const m=mask.getContext('2d');
   m.drawImage(portrait,0,0);
   const pixels=m.getImageData(0,0,mask.width,mask.height), data=pixels.data;
   briefLayer.width=mask.width;briefLayer.height=mask.height;
   const briefCtx=briefLayer.getContext("2d");
   const white=briefCtx.createImageData(mask.width,mask.height);
   alpha=new Uint8Array(mask.width*mask.height);
   for(let i=0;i<data.length;i+=4){
     alpha[i/4]=data[i+3];
     // Coverage of the gold fill, including antialiased edges against ink.
     const red=data[i], green=data[i+1], blue=data[i+2];
     // Isolate neutral underwear pixels inside the original shorts bounds.
     const x=i/4%mask.width, y=Math.floor(i/4/mask.width);
     if(x>=405&&x<638&&y>=820&&y<956&&Math.max(red,green,blue)-Math.min(red,green,blue)<12){
       white.data[i+3]=red*data[i+3]/255;
       data[i+3]=0;
     }
     const error=Math.abs(green-red*215/254)+Math.abs(blue-red*112/254);
     data[i+3]*=red/254*clamp(1-error/35,0,1);
   }
   briefCtx.putImageData(white,0,0);
   colorBriefs();
   m.putImageData(pixels,0,0);
   if(extra||custom){
     const layer=outfit.getContext("2d");
     if(custom)layer.drawImage(design,-45,-47);else layer.drawImage(clothes,94,392);
     const coverage=layer.getImageData(0,0,outfit.width,outfit.height).data;
     for(let i=0;i<alpha.length;i++)alpha[i]=Math.max(alpha[i],coverage[i*4+3]);
   }
   lastColor=null;
   redraw();
 };
 baseArt.onload=clothes.onload=compose;
 clothes.src="assets/Outfit1_1b.png";
 baseArt.src='assets/Peggy_bfb.png';
 function hit(p){
   if(!alpha)return false;
   const x=Math.floor(mask.width/2+(p.x-b.x)*mask.height/(2*r*(1+squash*.65)));
   const y=Math.floor(mask.height/2+(p.y-b.y)*mask.height/(2*r*(1-squash)));
   return x>=0&&x<mask.width&&y>=0&&y<mask.height&&alpha[y*mask.width+x]>30;
 }
 function swipe(p,q){
   const dx=q.x-p.x,dy=q.y-p.y;
   const t=clamp(((b.x-p.x)*dx+(b.y-p.y)*dy)/(dx*dx+dy*dy||1),0,1);
   if(hit({x:p.x+t*dx,y:p.y+t*dy})){speed=4;redraw()}
 }
 function step(dt,time,n){
   if(mode.value==='random'&&time>=next)choose();
   if(fade<1){fade=Math.min(1,fade+dt*3);redraw()}
   count=n;
   if(attack)age+=dt;
   const target=b.held?clamp(.48-Math.hypot(b.vx,b.vy)/1200,-.25,.48):
     attack&&age>.4?Math.min(.55,.08+Math.log2(n)*.095):0;
   const moving=b.held||attack||Math.abs(speed)+Math.abs(squash)>0||b.vx||b.vy||b.y<ground-r-.1;
   if(!moving)return false;
   const steps=Math.max(1,Math.ceil(dt*100)),d=dt/steps;
   for(let i=0;i<steps;i++){
     speed+=((target-squash)*280-speed*12)*d;
     squash=clamp(squash+speed*d,-.32,.58);
     if(!target&&Math.abs(speed)+Math.abs(squash)<.003)speed=squash=0;
     const rx=r*(1+squash*.65)*(alpha?mask.width/mask.height:1044/1300), ry=r*(1-squash);
     if(!b.held){
       b.vy+=1350*d;b.x+=b.vx*d;b.y+=b.vy*d;
       if(b.y>=ground-ry){
         if(b.vy>105){speed=Math.min(7,b.vy*.009);b.vy*=-.76}
         else {b.vy=0;b.vx*=Math.exp(-5*d);if(Math.abs(b.vx)<2)b.vx=0}
       }
       if(b.y<ry&&b.vy<0)b.vy*=-.75;
       if((b.x<rx&&b.vx<0)||(b.x>width-rx&&b.vx>0)){b.vx*=-.82;speed=-4}
     }
     b.x=clamp(b.x,rx,width-rx);b.y=clamp(b.y,ry,ground-ry);
   }
   return true;
 }
 function rush(a,i,dt,hw,hh){
   const side=i%2?1:-1;
   const offset=count===1?(b.x>width/2?-1:1)*r*1.43:
     count<=5?side*r*.78:Math.sin(i*2.4)*r*Math.min(1.65,count*.09);
   const x=clamp(b.x+offset,hw,width-hw);
   const jump=Math.sin(Math.PI*clamp((age-.18-(i%7)*.03)/.48,0,1));
   const y=clamp(b.y+r-hh-r*(jump+(count>5?(i%5)*.17:0)),hh,ground-hh);
   const dx=x-a.x;
   a.x+=clamp(dx,-width*dt*2,width*dt*2);
   a.y+=(y-a.y)*Math.min(1,dt*14);
   a.angle=Math.abs(dx)>4?Math.sin(age*26)*.18:-side*.12;
   a.vx=a.vy=a.av=0;
 }
 function draw(c){
   if(!alpha)return;
   if(color!==original&&color!==lastColor){
     if(fade<1&&previous===lastColor){prior.width=tint.width;prior.height=tint.height;prior.getContext("2d").drawImage(tint,0,0)}
     const t=tint.getContext('2d');
     t.globalCompositeOperation='copy';
     t.drawImage(mask,0,0);
     t.globalCompositeOperation='source-in';
     t.fillStyle=color;
     t.fillRect(0,0,tint.width,tint.height);
     lastColor=color;
   }
   const halfW=r*(1+squash*.65)*mask.width/mask.height, halfH=r*(1-squash);
   const paint=image=>c.drawImage(image,b.x-halfW,b.y-halfH,halfW*2,halfH*2);
   paint(portrait);
   if(color!==original){
     c.save();if(fade<1&&previous!==original&&prior.width===mask.width)paint(prior);c.globalAlpha=fade;paint(tint);c.restore();
   }
   if(briefs.value!=="#ffffff")paint(briefLayer);
   // Keep all custom strokes, including hats and accessories outside the body.
   if(selected==="custom"&&design){
     const sx=halfW*2/mask.width,sy=halfH*2/mask.height;
     c.drawImage(design,b.x-halfW-45*sx,b.y-halfH-47*sy,1134*sx,1500*sy);
   }else paint(outfit);
 }
 function hearts(c){
   if(!attack)return;
   c.save();c.fillStyle='#ef527d';c.textAlign='center';
   c.font='bold '+Math.max(16,r*.36)+'px sans-serif';
   for(let i=0;i<Math.min(count+2,12);i++){
     const t=(age+i*.31)%1;
     c.globalAlpha=1-t*t;
     c.fillText('♥',b.x+Math.sin(i*4+age)*r*1.65,Math.max(26,b.y-r*(1.9+t*1.6)));
   }
   c.restore();
 }
 return {b,resize,reset,hit,swipe,step,rush,draw,hearts,setAttack,launch,get active(){return attack}};
}
