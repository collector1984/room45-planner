'use strict';
const M=window.Room45Model,canvas=document.getElementById('canvas'),ctx=canvas.getContext('2d');
const el=id=>document.getElementById(id),fields=Object.fromEntries(['rw','rd','w','d','h'].map(id=>[id,el(id)]));
function makeLayer(w=canvas.width,h=canvas.height){const layer=document.createElement('canvas');layer.width=w;layer.height=h;return layer}
const wallLayer=makeLayer(),WALL_OPACITY=0.4;
const say=message=>{el('status').textContent=message};
let state={room:[12,9],angle:45,objects:[],holes:[],arrows:[],presets:[]},selected=null,kind='物件',shape='rect',newRot=0,direction=null,mode='place',drag=null,removing=false,picked=new Set(),pickMode=false,scale=48,origin={x:550,y:110};
let V=M.view(45);
const a=Math.SQRT1_2,clamp=(v,min,max)=>Math.min(max,Math.max(min,v)),round1=v=>Math.round(v*10)/10,tidy=v=>Math.round(v*1e6)/1e6;
const near=(p,q)=>Math.abs(p-q)<1e-6;
const SHAPE_NAMES={rect:'矩形',circle:'圓形',semi:'半圓',rtri:'直角三角',itri:'等腰三角'};
const SHAPE_SIZE={rect:[2,1],circle:[1,1],semi:[2,1],rtri:[2,2],itri:[2,2]};
const TURN_NAMES={semi:['弧朝右上','弧朝右下','弧朝左下','弧朝左上'],rtri:['直角在上','直角在右','直角在下','直角在左'],itri:['尖朝右上','尖朝右下','尖朝左下','尖朝左上']};

/* ---------- projection and drawing ---------- */
function fit(){
 if(drag)return; // keep the view still while dragging
 V=M.view(state.angle);
 const [rw,rd]=state.room;scale=Math.min(48,(canvas.width-80)/(a*(rw+rd+4)),(canvas.height-145)/(V.K*(rw+rd+2)));
 for(const o of state.objects){const rise=V.C*M.top(o)-V.K*(o.x+o.y);if(rise>0)scale=Math.min(scale,70/rise)} // keep tall stacks on screen
 origin={x:canvas.width/2+scale*a*(rd-rw)/2,y:110}
}
function project(x,y,z=0){return{x:origin.x+scale*a*(x-y),y:origin.y+scale*V.K*(x+y)-scale*V.C*z}}
function unproject(p,z=0){const dx=(p.x-origin.x)/(scale*a),dy=(p.y+scale*V.C*z-origin.y)/(scale*V.K);return{x:(dx+dy)/2,y:(dy-dx)/2}}
function point(e){const r=canvas.getBoundingClientRect();return{x:(e.clientX-r.left)*canvas.width/r.width,y:(e.clientY-r.top)*canvas.height/r.height}}
function trace(c,pts){c.beginPath();c.moveTo(pts[0].x,pts[0].y);for(const p of pts.slice(1))c.lineTo(p.x,p.y);c.closePath()}
function polygon(c,pts,fill,stroke='#555',width=1){trace(c,pts);c.fillStyle=fill;c.fill();c.lineWidth=width;c.strokeStyle=stroke;c.stroke()}
const EPS=1e-6,visible=n=>n[0]+n[1]>EPS;
function shade(hex,m){const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));return `rgb(${rgb.map(v=>clamp(Math.round(v*m),0,255)).join(',')})`}
// Footprint edges with their outward unit normals.
function edgeInfo(P){return P.map((p,k)=>{const q=P[(k+1)%P.length],dx=q[0]-p[0],dy=q[1]-p[1],len=Math.hypot(dx,dy)||1;return{p,q,n:[dy/len,-dx/len]}})}
// Screen outlines of the faces the camera can see: the top and every side whose outward normal points toward it.
function faces(o){
 const z=o.z||0,t=z+o.h,info=edgeInfo(M.footprint(o));
 return{top:info.map(e=>project(e.p[0],e.p[1],t)),sides:info.filter(e=>visible(e.n)).map(e=>[project(e.p[0],e.p[1],z),project(e.q[0],e.q[1],z),project(e.q[0],e.q[1],t),project(e.p[0],e.p[1],t)])}
}
function subtract(lo,hi,cuts){let parts=[[lo,hi]];for(const [s,e] of cuts)parts=parts.flatMap(([p,q])=>e<=p||s>=q?[[p,q]]:[[p,s],[e,q]].filter(([m,n])=>n-m>EPS));return parts}
// Stretches of each straight edge that lie against a joined neighbour (no line is drawn there).
function seams(info,mates){
 return info.map(e=>{
  const horiz=Math.abs(e.p[1]-e.q[1])<EPS,vert=Math.abs(e.p[0]-e.q[0])<EPS;
  if(!horiz&&!vert)return null;
  const i=horiz?0:1,c=horiz?e.p[1]:e.p[0],out=[];
  for(const m of mates)for(const f of edgeInfo(M.footprint(m))){
   if(horiz?Math.abs(f.p[1]-f.q[1])>=EPS:Math.abs(f.p[0]-f.q[0])>=EPS)continue;
   if(Math.abs((horiz?f.p[1]:f.p[0])-c)>EPS||e.n[0]*f.n[0]+e.n[1]*f.n[1]>-.9)continue;
   const lo=Math.max(Math.min(e.p[i],e.q[i]),Math.min(f.p[i],f.q[i])),hi=Math.min(Math.max(e.p[i],e.q[i]),Math.max(f.p[i],f.q[i]));
   if(hi-lo>EPS)out.push([lo,hi,M.top(m)]); // [from, to, height of the neighbour there]
  }
  return{horiz,c,i,out};
 });
}
// Lines inside a joined object are left out; only its outer outline is drawn. Where a neighbour is shorter, the
// exposed upper part keeps its edge, and the step itself is shown only by light and shade.
function drawBox(c,i,exporting){
 const o=state.objects[i],color=o.color,z=o.z||0,t=z+o.h,chosen=!exporting&&selected?.type==='object'?selected.index:-1;
 const active=(chosen>=0&&M.unit(state.objects,chosen).includes(i))||(!exporting&&picked.has(i)),info=edgeInfo(M.footprint(o)),n=info.length;
 const sel=chosen>=0?state.objects[chosen]:null,tied=!active&&sel&&sel.link&&o.link===sel.link;
 for(const e of info){
  if(!visible(e.n))continue;
  const m=.68*e.n[0]*e.n[0]+.82*e.n[1]*e.n[1],f=shade(color,m);
  polygon(c,[project(e.p[0],e.p[1],z),project(e.q[0],e.q[1],z),project(e.q[0],e.q[1],t),project(e.p[0],e.p[1],t)],f,f,1);
 }
 const topPts=info.map(e=>project(e.p[0],e.p[1],t)),topFill=shade(color,1.12);
 const mates=o.group?state.objects.filter(p=>p!==o&&p.group===o.group):[];
 // a top completely covered by a joined object standing on it is not drawn, so no light line shows between them
 const covered=mates.some(m=>near(m.z||0,t)&&info.every(e=>M.contains(m,e.p[0],e.p[1])));
 if(!covered)polygon(c,topPts,topFill,topFill,1);
 const seam=seams(info,mates),line=(p,q,zp)=>{const s=project(p[0],p[1],zp),e=project(q[0],q[1],zp);c.moveTo(s.x,s.y);c.lineTo(e.x,e.y)};
 const at=(k,v)=>seam[k].horiz?[v,seam[k].c]:[seam[k].c,v];
 const span=k=>[Math.min(info[k].p[seam[k].i],info[k].q[seam[k].i]),Math.max(info[k].p[seam[k].i],info[k].q[seam[k].i])];
 const onSeam=(k,pt)=>seam[k]&&seam[k].out.some(([s,e])=>{const v=pt[seam[k].i];return v>=s-EPS&&v<=e+EPS});
 const taller=(k)=>seam[k].out.filter(m=>m[2]>=t-EPS); // neighbour at least as tall: the top edge there is not drawn
 // cover the hairline where two equal-height top faces meet
 c.save();c.strokeStyle=topFill;c.lineWidth=2;c.beginPath();
 info.forEach((e,k)=>{if(seam[k])for(const [lo,hi,mt] of seam[k].out)if(Math.abs(mt-t)<EPS)line(at(k,lo),at(k,hi),t)});
 c.stroke();c.restore();
 if(o.group&&!active&&!tied)return; // a joined object is drawn without any lines; only light and shade show its shape
 c.strokeStyle=active?'#2465f4':tied?'#e07b00':'#505056';c.lineWidth=active?3:tied?2.5:1.5;c.lineCap='round';c.lineJoin='round';c.beginPath();
 info.forEach((e,k)=>{
  for(const level of visible(e.n)?[t,z]:[t]){
   if(!seam[k]){line(e.p,e.q,level);continue}
   const [lo,hi]=span(k);
   for(const [a,b] of subtract(lo,hi,level===t?taller(k):seam[k].out))line(at(k,a),at(k,b),level);
  }
 });
 // upright lines: sharp corners and the outline of curved sides; beside a joined neighbour only the part above it
 const posts=[],cover=(k,pt)=>{let m=-1;if(seam[k])for(const [s,e,mt] of seam[k].out){const v=pt[seam[k].i];if(v>=s-EPS&&v<=e+EPS)m=Math.max(m,mt)}return m};
 info.forEach((e,k)=>{
  const kp=(k+n-1)%n,prev=info[kp];
  if(visible(prev.n)||visible(e.n)){
   const sharp=visible(prev.n)!==visible(e.n)||prev.n[0]*e.n[0]+prev.n[1]*e.n[1]<.9;
   if(sharp){const cv=Math.max(cover(k,e.p),cover(kp,e.p));if(cv<0)posts.push([e.p,z,t]);else if(t>cv+EPS)posts.push([e.p,cv,t])}
  }
  if(visible(e.n)&&seam[k]&&seam[k].out.length){
   const [lo,hi]=span(k),tops=(v,side)=>Math.max(...seam[k].out.filter(m=>Math.abs(m[side]-v)<EPS).map(m=>m[2]));
   for(const [p,q] of subtract(lo,hi,seam[k].out)){
    if(p>lo+EPS)posts.push([at(k,p),z,Math.min(t,tops(p,1))]);
    if(q<hi-EPS)posts.push([at(k,q),z,Math.min(t,tops(q,0))]);
   }
  }
 });
 for(const [p,from,to] of posts)if(to>from+EPS){const a=project(p[0],p[1],from),b=project(p[0],p[1],to);c.moveTo(a.x,a.y);c.lineTo(b.x,b.y)}
 c.stroke();c.lineCap='butt';
 if(i===chosen&&o.group){ // dashed mark of the part you tapped, not along the joints
  c.save();c.setLineDash([6,4]);c.lineWidth=2;c.strokeStyle='#2465f4';c.beginPath();
  info.forEach((e,k)=>{if(!seam[k]){line(e.p,e.q,t);return}const [lo,hi]=span(k);for(const [a,b] of subtract(lo,hi,seam[k].out))line(at(k,a),at(k,b),t)});
  c.stroke();c.restore();
 }
}
function drawLabel(c,members){
 const o=members.map(i=>state.objects[i]).sort((p,q)=>q.w*q.d-p.w*p.d)[0],[cx,cy]=M.centroid(M.footprint(o)),at=project(cx,cy,M.top(o));
 c.font='bold 16px sans-serif';c.fillStyle='#222';c.textAlign='center';c.fillText(o.label,at.x,at.y+5);
}
function drawSolids(c,ids,exporting){
 const drawn=new Set(),labels=[];
 for(const i of ids){
  drawBox(c,i,exporting);drawn.add(i);
  const members=M.unit(state.objects,i);
  if(members.every(j=>drawn.has(j)))labels.push(members);
 }
 // A label is hidden when something stands on that object.
 if(!exporting)for(const members of labels){
  const covered=state.objects.some((p,j)=>!members.includes(j)&&members.some(i=>{const o=state.objects[i];return near(p.z||0,M.top(o))&&M.overlap(o,p)}));
  if(!covered)drawLabel(c,members);
 }
}
function drawArrow(c,arrow,active,showLabel=true){
 const [dx,dy]=M.dirs[arrow.direction],x=arrow.x+.5,y=arrow.y+.5;
 // flat arrow lying on the floor: [distance along direction, distance sideways]
 const shape=[[-.42,-.18],[0,-.18],[0,-.42],[.44,0],[0,.42],[0,.18],[-.42,.18]].map(([f,s])=>project(x+dx*f-dy*s,y+dy*f+dx*s));
 polygon(c,shape,active?'#2465f4':'#2e9e5b',active?'#143a8f':'#17512f',2);
 if(showLabel){const label=arrow.label||'出口',mid=project(x,y);c.font='bold 16px sans-serif';const tw=c.measureText(label).width;c.fillStyle='#fffef2';c.fillRect(mid.x+8,mid.y-39,tw+10,24);c.strokeStyle='#777';c.lineWidth=1;c.strokeRect(mid.x+8,mid.y-39,tw+10,24);c.fillStyle='#1a2527';c.textAlign='left';c.fillText(label,mid.x+13,mid.y-21)}
}
// cam (optional): a fixed camera for exports {w,h,scale,origin,clean}; without it the view is fitted to the screen canvas.
function draw(exporting=false,target=ctx,cam=null){
 const ctx=target,W=cam?cam.w:canvas.width,H=cam?cam.h:canvas.height;
 if(cam){scale=cam.scale;origin=cam.origin;V=M.view(state.angle)}else fit();
 const layer=cam?makeLayer(W,H):wallLayer,layerCtx=layer.getContext('2d');
 ctx.clearRect(0,0,W,H);
 if(!exporting){ctx.fillStyle='#f7f6f0';ctx.fillRect(0,0,W,H)}
 const [rw,rd]=state.room;
 for(let y=-1;y<=rd;y++)for(let x=-1;x<=rw;x++){const pts=[project(x,y),project(x+1,y),project(x+1,y+1),project(x,y+1)],candidate=!exporting&&mode==='arrow'&&direction&&M.validArrow(state,{x,y,direction});if(M.floor(state,x,y))polygon(ctx,pts,'#ebe4d0','#ada89b',1);else if(!exporting)polygon(ctx,pts,candidate?'#ffdb8f':'#e0e2db',candidate?'#ba6b1e':'#c5c7c0',candidate?2:1)}
 const ordered=M.order(state.objects,state.angle),wall=i=>state.objects[i].name==='牆面';
 layerCtx.clearRect(0,0,layer.width,layer.height);
 drawSolids(layerCtx,ordered.filter(wall),exporting);
 ctx.save();ctx.globalAlpha=WALL_OPACITY;ctx.drawImage(layer,0,0);ctx.restore();
 drawSolids(ctx,ordered.filter(i=>!wall(i)),exporting);
 if(!cam?.clean)for(let i=0;i<state.arrows.length;i++)drawArrow(ctx,state.arrows[i],!exporting&&selected?.type==='arrow'&&selected.index===i,!exporting);
 if(!exporting){ctx.textAlign='left';ctx.font='17px sans-serif';ctx.fillStyle='#24282b';ctx.fillText(`${state.angle}° 俯角 / 45° 水平轉角 · 房間 ${rw} × ${rd} 格`,15,28)}
}

/* ---------- panels ---------- */
const current=()=>selected?(selected.type==='object'?state.objects[selected.index]:state.arrows[selected.index]):null;
function render(){
 const item=selected?.type==='object'?state.objects[selected.index]:null;
 el('object-color').disabled=!item;el('object-color').value=item?item.color.toLowerCase():'#000000';
 for(const [id,k] of [['ew','w'],['ed','d'],['eh','h']]){el(id).disabled=!item;el(id).value=item?item[k]:''}
 el('resize').disabled=!item;el('ez').disabled=!item;el('ez').value=item?(item.z||0):'';el('pick').setAttribute('aria-pressed',String(pickMode));el('assemble').disabled=picked.size<2;el('disassemble').disabled=!item?.link;el('rotate').disabled=!item||!M.turnable(M.shapeOf(item));el('unmerge').disabled=!item?.group;
 for(const n of [45,30])el(`angle${n}`).setAttribute('aria-pressed',String(state.angle===n));
 draw();
 const ul=el('items');ul.replaceChildren();const groups=[],links=[];
 state.objects.forEach((o,i)=>{
  let tag='';if(o.group){if(!groups.includes(o.group))groups.push(o.group);tag=`｜合併 ${groups.indexOf(o.group)+1}`}
  if(o.link){if(!links.includes(o.link))links.push(o.link);tag+=`｜組合 ${links.indexOf(o.link)+1}`}
  if(o.shape&&o.shape!=='rect')tag=`｜${SHAPE_NAMES[o.shape]}${tag}`;
  listItem(`${i+1}. ${o.label}${o.name==='物件'?'':`［${o.name}］`}｜(${o.x}, ${o.y})${o.z?` 高度 ${o.z}`:''}｜${o.w} × ${o.d} × ${o.h}${tag}`,{type:'object',index:i},ul)
 });
 state.arrows.forEach((o,i)=>listItem(`出口 ${i+1}. ${o.label||'出口'} ${o.direction}｜(${o.x}, ${o.y})`,{type:'arrow',index:i},ul));
 renderPresets();
}
function listItem(label,ref,ul){const li=document.createElement('li'),b=document.createElement('button');b.textContent=label;b.className=selected?.type===ref.type&&selected.index===ref.index?'active':'';b.onclick=()=>{if(pickMode&&ref.type==='object'){togglePick(ref.index);return}select(ref)};li.append(b);ul.append(li)}
function renderPresets(){
 const box=el('presets');box.replaceChildren();
 for(const p of state.presets){
  const b=document.createElement('button');b.textContent=removing?`✕ ${p.label}`:p.label;b.style.background=p.color;
  b.setAttribute('aria-pressed',String(!removing&&el('name').value===p.label&&kind===p.name));
  b.onclick=()=>{
   if(removing){state.presets=state.presets.filter(v=>v.label!==p.label);persist();renderPresets();say(`已移除快捷「${p.label}」，已放置的物件不受影響。`);return}
   setKind(p.name);setShape(p.shape||'rect',p.rot||0);el('name').value=p.label;for(const k of ['w','d','h'])fields[k].value=p[k];el('new-color').value=p.color;renderPresets();say(`已套用「${p.label}」，點地板或物件頂面放置。`)
  };
  box.append(b);
 }
 el('manage').disabled=!state.presets.length&&!removing;
 el('manage').textContent=removing?'完成移除':'移除快捷';
}
function togglePick(i){if(picked.has(i))picked.delete(i);else picked.add(i);render();say(`已加選 ${picked.size} 件。${picked.size>=2?'可以按「組合」。':'再加選至少一件。'}`)}
function select(ref){selected=ref;const o=current();el('label').value=o?.label||'';el('description').value=o?.description||'';render();if(o){const n=o.link?state.objects.filter(v=>v.link===o.link).length:0;say(`已選取「${o.label||'出口'}」${n?`（屬於 ${n} 件的組合）`:''}。可在圖下方修改或刪除。`)}}
function setMode(next){mode=next;for(const id of ['place','select','erase','restore'])el(id).setAttribute('aria-pressed',String(next===id));for(const b of el('arrows').querySelectorAll('button'))b.setAttribute('aria-pressed',String(next==='arrow'&&b.dataset.direction===direction));draw()}
for(const id of ['place','select','erase','restore'])el(id).onclick=()=>setMode(id);
function setKind(name){kind=name;direction=null;shape='rect';newRot=0;el('shapes').style.display=name==='物件'?'':'none';showShape();for(const b of el('palette').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.kind===kind));setMode('place')}
function showShape(){
 for(const b of el('shapes').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.shape===shape));
 el('newrotate').style.display=M.turnable(shape)?'':'none';el('rotlabel').textContent=M.turnable(shape)?TURN_NAMES[shape][newRot]:'';
}
function setShape(next,rot=0){shape=next;newRot=rot;showShape()}
for(const name of Object.keys(SHAPE_NAMES)){const b=document.createElement('button');b.textContent=SHAPE_NAMES[name];b.dataset.shape=name;b.onclick=()=>{setShape(name);const [w,d]=SHAPE_SIZE[name];fields.w.value=w;fields.d.value=d;renderPresets();say(`形狀：${SHAPE_NAMES[name]}。`)};el('shapes').append(b)}
el('newrotate').onclick=()=>{if(!M.turnable(shape))return;newRot=(newRot+1)%4;[fields.w.value,fields.d.value]=[fields.d.value,fields.w.value];showShape()};
function choose(name){
 const spec=M.specs[name];setKind(name);el('name').value=name==='物件'?'':name;
 for(const k of ['w','d','h'])fields[k].value=spec[k];el('new-color').value=spec.color;renderPresets();
}
for(const name of Object.keys(M.specs)){const b=document.createElement('button');b.textContent=name==='物件'?'一般物件':name;b.dataset.kind=name;b.onclick=()=>choose(name);el('palette').append(b)}
for(const d of Object.keys(M.dirs)){const b=document.createElement('button');b.textContent=d;b.dataset.direction=d;b.onclick=()=>{direction=d;setMode('arrow');say(`已選 ${d}：點橘色地面，或點它旁邊的邊緣地板。`)};el('arrows').append(b)}
el('name').oninput=()=>renderPresets();
el('manage').onclick=()=>{removing=!removing;renderPresets()};

/* ---------- editing ---------- */
function roomChanged(){
 const rw=Number(fields.rw.value),rd=Number(fields.rd.value),back=message=>{say(message);fields.rw.value=state.room[0];fields.rd.value=state.room[1]};
 if(!Number.isInteger(rw)||!Number.isInteger(rd)||rw<2||rw>24||rd<2||rd>24)return back('房間須為 2–24 整格。');
 // push each floor-level object (with everything it carries) back inside together
 const objects=state.objects.map(o=>({...o})),done=new Set();
 state.objects.forEach((o,i)=>{
  if(o.z||o.name==='門'||done.has(i))return;
  const set=[...M.moveSet(state.objects,[i])];set.forEach(j=>done.add(j));
  const dx=Math.min(0,rw-Math.max(...set.map(j=>objects[j].x+objects[j].w))),dy=Math.min(0,rd-Math.max(...set.map(j=>objects[j].y+objects[j].d)));
  set.forEach(j=>{objects[j].x=tidy(objects[j].x+dx);objects[j].y=tidy(objects[j].y+dy)})
 });
 const next={...state,room:[rw,rd],holes:state.holes.filter(k=>{const [x,y]=k.split(',').map(Number);return x<rw&&y<rd}),objects};
 if(M.problem(objects,next.room)||state.arrows.some(o=>!M.validArrow(next,o)))return back('新尺寸會使物件或出口超出範圍或重疊，已保留舊尺寸。');
 state=next;persist();render()
}
fields.rw.onchange=fields.rd.onchange=roomChanged;
function readSize(source){
 const size=source.map(f=>Number(f.value));
 if(!size.every(v=>Number.isFinite(v)&&v>=.1&&v<=24&&Math.abs(v*10-Math.round(v*10))<1e-8)){say('寬、深、高須為 0.1–24，最多一位小數。');return null}
 if(size[0]>state.room[0]||size[1]>state.room[1]){say('寬、深不能超過房間。');return null}
 return size;
}
// Smallest rectangle around the faces of one merged object that sit at height z.
function surface(index,z){
 const parts=M.unit(state.objects,index).map(i=>state.objects[i]).filter(o=>near(M.top(o),z)&&M.shapeOf(o)==='rect');
 const x=Math.min(...parts.map(o=>o.x)),y=Math.min(...parts.map(o=>o.y));
 return{x,y,w:Math.max(...parts.map(o=>o.x+o.w))-x,d:Math.max(...parts.map(o=>o.y+o.d))-y};
}
// at: tapped ground position; base: index of the object (or wall) to put it on
function add(at,base=null){
 const size=readSize([fields.w,fields.d,fields.h]);if(!size)return;
 const [w,d,h]=size,[rw,rd]=state.room,label=el('name').value.trim()||(kind==='物件'?'':kind);
 if(!label)return say('請先輸入名稱，或點一個快捷名稱。');
 let x=at?at.x-w/2:(rw-w)/2,y=at?at.y-d/2:(rd-d)/2,z=0,area={x:0,y:0,w:rw,d:rd};
 if(base!==null){
  const under=state.objects[base];
  if(kind==='門'){area=surface(base,M.top(under));if(w>area.w+1e-6||d>area.d+1e-6)return say('門的尺寸須完整放進這段牆面。')}
  else{z=M.top(under);if(z+h>24)return say('疊起來的總高度不能超過 24。')}
 }
 x=tidy(round1(clamp(x,area.x,area.x+area.w-w)));y=tidy(round1(clamp(y,area.y,area.y+area.d-d)));
 x=clamp(x,area.x,tidy(area.x+area.w-w));y=clamp(y,area.y,tidy(area.y+area.d-d));
 const sh=kind==='物件'?shape:'rect',o={name:kind,label,description:'',color:el('new-color').value,shape:sh,rot:M.turnable(sh)?newRot:0,x,y,z,w,d,h};
 const list=[...state.objects,o],n=list.length-1;
 const blocked=M.problem(list,state.room);
 let placed=null;
 for(const s of M.snapOffsets(list,[n],blocked?1.5:.3)){
  const trial=[...state.objects,{...o,x:tidy(o.x+s.dx),y:tidy(o.y+s.dy)}];
  if(!M.problem(trial,state.room)){placed=trial;break}
 }
 if(!placed&&!blocked)placed=list;
 if(!placed)return say(`無法放置：${blocked}。`);
 state.objects=M.merge(placed,[n]);
 state.presets=M.remember(state.presets,state.objects[n]);
 select({type:'object',index:n});persist();
 if(state.objects[n].group)say(`「${label}」已合併。`);
}
function addArrow(x,y){if(!direction){say('請先選箭頭方向。');return}const o={x,y,direction,label:'出口',description:''};if(!M.validArrow(state,o)){say('請點橘色候選格，或它相鄰的邊緣地板。');return}if(state.arrows.some(v=>v.x===x&&v.y===y)){say('此格已有箭頭。');return}state.arrows.push(o);select({type:'arrow',index:state.arrows.length-1});persist();say(`已放置 ${direction} 出口。`)}
function remove(){
 if(!selected)return say('請先選取物件或出口。');
 if(selected.type==='object'){
  const members=M.unit(state.objects,selected.index),left=[...M.dependents(state.objects,members)];
  if(left.length)return say(state.objects[left[0]].name==='門'?'牆面上還有門，請先刪除門。':'上面的物件會失去支撐，請先移開或刪除。');
  state.objects=M.tidyLinks(state.objects.filter((_,i)=>!members.includes(i)));
 }else state.arrows.splice(selected.index,1);
 select(null);persist();say('已刪除。')
}
el('add').onclick=()=>add();el('delete').onclick=remove;
el('rename').onclick=()=>{
 if(!selected)return say('請先選取物件或出口。');
 const label=el('label').value.trim(),description=el('description').value.trim().slice(0,300);
 if(!label||label.length>30)return say('名稱須為 1–30 字。');
 if(selected.type==='arrow'){Object.assign(current(),{label,description});render();persist();return say(`已更新「${label}」的名稱與說明。`)}
 const renamed=current().label!==label,members=M.unit(state.objects,selected.index);
 members.forEach(i=>Object.assign(state.objects[i],{label,description}));
 if(renamed){state.objects=M.merge(state.objects,members);state.presets=M.remember(state.presets,current())}
 render();persist();say(`已更新「${label}」的名稱與說明。`)
};
el('resize').onclick=()=>{
 if(selected?.type!=='object')return;
 const size=readSize([el('ew'),el('ed'),el('eh')]);if(!size)return;
 const z=Number(el('ez').value);
 if(!Number.isFinite(z)||z<0||z>24||Math.abs(z*10-Math.round(z*10))>1e-8)return say('離地高度須為 0–24，最多一位小數。');
 const [w,d,h]=size,i=selected.index,old=state.objects[i],[rw,rd]=state.room;
 if(w===old.w&&d===old.d&&h===old.h&&z===(old.z||0))return say('沒有變動。');
 let list=state.objects.map(o=>({...o}));
 // whatever rests only on this object rises or drops with its top
 const rise=tidy(z+h-M.top(old));
 if(rise)for(const j of M.dependents(state.objects,[i]))if(list[j].name==='物件')list[j].z=tidy(list[j].z+rise);
 Object.assign(list[i],{w,d,h,z,x:Math.min(old.x,tidy(rw-w)),y:Math.min(old.y,tidy(rd-d))});
 list=M.split(list);
 const reason=M.problem(list,state.room);
 if(reason){render();return say(`無法修改：${reason}。`)}
 state.objects=M.merge(list,[i]);state.presets=M.remember(state.presets,state.objects[i]);
 render();persist();say('已更新尺寸。')
};
el('pick').onclick=()=>{
 pickMode=!pickMode;picked=new Set();
 if(pickMode){if(selected?.type==='object')picked.add(selected.index);setMode('select');say('加選：點物件加入或取消（下方清單也可以點），選好後按「組合」。')}
 else say('已結束加選。');
 render();
};
el('assemble').onclick=()=>{
 const idx=new Set(picked);
 for(let grow=true;grow;){grow=false;state.objects.forEach((o,j)=>{if(!idx.has(j)&&[...idx].some(k=>(o.group&&o.group===state.objects[k].group)||(o.link&&o.link===state.objects[k].link))){idx.add(j);grow=true}})}
 if(idx.size<2)return say('請先加選至少兩件物件。');
 const id=state.objects.reduce((m,o)=>Math.max(m,o.link||0),0)+1,first=Math.min(...idx);
 state.objects=state.objects.map((o,j)=>idx.has(j)?{...o,link:id}:o);
 persist();select({type:'object',index:first});say(`已組合 ${idx.size} 件，拖動其中一件會整組一起移動。`)
};
el('disassemble').onclick=()=>{
 if(selected?.type!=='object'||!current().link)return;
 const id=current().link;
 state.objects=state.objects.map(o=>{if(o.link!==id)return o;const {link,...rest}=o;return rest});
 render();persist();say('已拆開組合。')
};
el('rotate').onclick=()=>{
 if(selected?.type!=='object')return;
 const i=selected.index,old=state.objects[i];if(!M.turnable(M.shapeOf(old)))return;
 const [rw,rd]=state.room,turned=M.rotate(old);
 let list=state.objects.map(o=>({...o}));
 list[i]={...turned,x:Math.min(old.x,tidy(rw-turned.w)),y:Math.min(old.y,tidy(rd-turned.d))};
 list=M.split(list);
 const reason=M.problem(list,state.room);
 if(reason)return say(`無法旋轉：${reason}。`);
 state.objects=M.merge(list,[i]);state.presets=M.remember(state.presets,state.objects[i]);
 render();persist();say(`已旋轉：${TURN_NAMES[M.shapeOf(old)][turned.rot]}。`)
};
el('unmerge').onclick=()=>{
 if(selected?.type!=='object'||!current().group)return;
 const id=current().group,list=state.objects.map(o=>{const p={...o};if(p.group===id)delete p.group;return p});
 if(M.problem(list,state.room))return say('有物件或門跨在接縫上，請先移開再解除合併。');
 state.objects=list;render();persist();say('已解除合併。')
};
el('object-color').onchange=event=>{
 if(selected?.type!=='object')return;
 const item=state.objects[selected.index];M.unit(state.objects,selected.index).forEach(i=>{state.objects[i].color=event.target.value});
 state.presets=M.remember(state.presets,item);
 render();persist();say(`已更新「${item.label}」的顏色。`)
};
document.addEventListener('keydown',e=>{if(e.key==='Delete'&&!['INPUT','TEXTAREA'].includes(document.activeElement.tagName))remove()});

/* ---------- pointer ---------- */
function hitFace(p){
 for(const i of M.order(state.objects,state.angle).reverse()){
  const f=faces(state.objects[i]);
  trace(ctx,f.top);if(ctx.isPointInPath(p.x,p.y))return{i,face:2};
  for(const side of f.sides){trace(ctx,side);if(ctx.isPointInPath(p.x,p.y))return{i,face:0}}
 }
 return null;
}
function hitArrow(p){const q=unproject(p),x=Math.floor(q.x),y=Math.floor(q.y);return state.arrows.findIndex(v=>v.x===x&&v.y===y)}
function tile(p){const q=unproject(p);return[Math.floor(q.x),Math.floor(q.y)]}
function startDrag(i,p){
 const o=state.objects[i],q=unproject(p,M.top(o));
 drag={i,start:state.objects.map(v=>({...v})),set:[...M.moveSet(state.objects,[i])],unit:M.unit(state.objects,i),ox:o.x-q.x,oy:o.y-q.y,from:p,moved:false,lift:(o.z||0)>0};
}
function moveDrag(p){
 if(!drag.moved&&Math.hypot(p.x-drag.from.x,p.y-drag.from.y)<8)return; // a tap is not a drag
 drag.moved=true;
 const {i,start,set,unit}=drag,o=start[i],[rw,rd]=state.room;
 // heights to try: where it is now; for a lifted object also the top of whatever is under its centre, then the floor
 const heights=[tidy(o.z||0)];
 if((o.z||0)>0&&!o.link&&set.every(j=>(start[j].z||0)>0)){
  const tops=[...new Set(start.filter((v,j)=>!set.includes(j)&&v.name==='物件').map(M.top))].sort((m,n)=>n-m);
  for(const t of tops){
   const r=unproject(p,t+o.h),cx=r.x+drag.ox+o.w/2,cy=r.y+drag.oy+o.d/2;
   if(!heights.some(h=>near(h,t))&&start.some((v,j)=>!set.includes(j)&&v.name==='物件'&&near(M.top(v),t)&&M.contains(v,cx,cy)))heights.push(t);
  }
  if(!heights.some(h=>near(h,0)))heights.push(0);
 }
 const limit=(v,axis,len,max)=>clamp(v,-Math.min(...set.map(j=>start[j][axis])),max-Math.max(...set.map(j=>start[j][axis]+start[j][len])));
 const shifted=(mx,my,mz)=>start.map((v,j)=>set.includes(j)?{...v,x:tidy(v.x+mx),y:tidy(v.y+my),z:tidy((v.z||0)+mz)}:v);
 const plans=heights.map(z=>{
  const q=unproject(p,z+o.h),dz=tidy(z-(o.z||0));
  const dx=tidy(limit(round1(q.x+drag.ox)-o.x,'x','w',rw)),dy=tidy(limit(round1(q.y+drag.oy)-o.y,'y','d',rd));
  const last={x:tidy(state.objects[i].x-o.x),y:tidy(state.objects[i].y-o.y),z:tidy((state.objects[i].z||0)-(o.z||0))};
  return{dz,main:[...M.snapOffsets(shifted(dx,dy,dz),unit,.3).map(s=>[tidy(dx+s.dx),tidy(dy+s.dy),dz]),[dx,dy,dz]],slide:near(last.z,dz)?[[dx,last.y,dz],[last.x,dy,dz]]:[]}; // slide along an obstacle
 });
 // the full move at any height first, sliding along an obstacle only when nothing else fits
 for(const tries of [...plans.map(v=>v.main),...plans.map(v=>v.slide)])
  for(const [mx,my,mz] of tries){
   const list=shifted(mx,my,mz);
   if(!M.problem(list,state.room)){state.objects=list;render();return}
  }
 say('那裡放不下；已保留可放置的位置。');
}
function endDrag(){
 if(!drag)return;
 const {unit,moved}=drag;drag=null;
 if(!moved)return;
 const before=state.objects.filter(o=>o.group).length;
 state.objects=M.merge(state.objects,unit);
 render();persist();
 if(state.objects.filter(o=>o.group).length>before)say('同名物件已合併。');
}
canvas.addEventListener('pointerdown',e=>{
 e.preventDefault();canvas.setPointerCapture(e.pointerId);
 const p=point(e);let [x,y]=tile(p);
 if(mode==='arrow'){if(!direction)return say('請先選箭頭方向。');if(M.floor(state,x,y)){const [dx,dy]=M.dirs[direction];x+=dx;y+=dy}addArrow(x,y);return}
 if(mode==='erase'||mode==='restore'){if(x<0||y<0||x>=state.room[0]||y>=state.room[1])return say('請點房間內的一格地板');const key=`${x},${y}`;if(mode==='erase'&&state.arrows.some(o=>{const [dx,dy]=M.dirs[o.direction];return o.x-dx===x&&o.y-dy===y}))return say('此格連著出口，請先刪除出口箭頭');state.holes=state.holes.filter(k=>k!==key);if(mode==='erase')state.holes.push(key);render();persist();say(mode==='erase'?'已擦除地板':'已補回地板');return}
 const hit=hitFace(p);
 if(mode==='select'){
  const ai=hitArrow(p);if(ai>=0)return select({type:'arrow',index:ai});
  if(pickMode){if(hit)togglePick(hit.i);return}
  if(!hit)return select(null);
  select({type:'object',index:hit.i});startDrag(hit.i,p);return
 }
 if(hit){
  const o=state.objects[hit.i];
  if(kind==='門'&&o.name==='牆面')return add(unproject(p,M.top(o)),hit.i);
  if(kind==='物件'&&o.name==='物件'&&hit.face===2)return add(unproject(p,M.top(o)),hit.i);
  return select({type:'object',index:hit.i});
 }
 if(M.floor(state,x,y))add(unproject(p));else say('此處沒有可放置物件的地板。')
});
canvas.addEventListener('pointermove',e=>{if(drag)moveDrag(point(e))});
for(const type of ['pointerup','pointercancel'])canvas.addEventListener(type,endDrag);

/* ---------- files ---------- */
function download(blob,name){const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
el('save').onclick=()=>download(new Blob([JSON.stringify(state,null,2)],{type:'application/json'}),'room45-layout.json');
el('load').onchange=async e=>{
 const file=e.target.files[0];if(!file)return;
 try{
  const next=M.normalize(JSON.parse(await file.text()));
  // keep shortcuts already on this device; the file wins for the same name
  next.presets=next.presets.reduce(M.remember,state.presets);
  state=next;selected=null;fields.rw.value=state.room[0];fields.rd.value=state.room[1];el('label').value='';el('description').value='';render();persist();say('已讀取配置。')
 }catch(err){say(`讀取失敗：${err.message}`)}
 e.target.value=''
};
for(const n of [45,30])el(`angle${n}`).onclick=()=>{if(state.angle===n)return;state.angle=n;persist();render();say(`已切換為 ${n}° 俯角。物件的格座標與尺寸不變。`)};
const pad2=n=>String(n).padStart(2,'0');
function exportId(){const t=new Date();return `${t.getFullYear()}${pad2(t.getMonth()+1)}${pad2(t.getDate())}-${pad2(t.getHours())}${pad2(t.getMinutes())}${pad2(t.getSeconds())}`}
// Bounding box of everything drawn (floor and objects) under the current camera.
function contentBounds(){
 const pts=[],[rw,rd]=state.room;
 for(let y=0;y<rd;y++)for(let x=0;x<rw;x++)if(M.floor(state,x,y))for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]])pts.push(project(x+u,y+v));
 for(const o of state.objects){const f=faces(o);pts.push(...f.top,...f.sides.flat())}
 const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y);
 return{minx:Math.min(...xs)-3,maxx:Math.max(...xs)+3,miny:Math.min(...ys)-3,maxy:Math.max(...ys)+3};
}
// Clean 1600x900 transparent base image plus the projection data that belongs to exactly this image.
function cleanExport(){
 const cell=Number(el('cellpx').value);
 if(!Number.isFinite(cell)||cell<16||cell>256)return say('每格寬須為 16–256 px。');
 const W=1600,H=900,unit=cell/(2*a),keep={scale,origin:{...origin}};
 scale=unit;origin={x:0,y:0};V=M.view(state.angle);
 const b=contentBounds(),bw=b.maxx-b.minx,bh=b.maxy-b.miny,f=Math.min(1,W/bw,H/bh);
 const cam={w:W,h:H,scale:unit*f,origin:{x:(W-bw*f)/2-b.minx*f,y:(H-bh*f)/2-b.miny*f},clean:true};
 const out=makeLayer(W,H);draw(true,out.getContext('2d'),cam);
 const k=cam.scale,id=exportId(),pngName=`room45-clean-${id}.png`,jsonName=`room45-clean-${id}.json`;
 const projection={
  note:'screen pixel = origin + x*axisX + y*axisY + z*axisZ, in grid units (x,y,z). Floor cell (cx,cy) centre = (cx+0.5, cy+0.5, 0). Pixel positions refer to the PNG of the same exportId.',
  yaw:45,pitch:state.angle,
  canvas:{width:W,height:H},
  cellWidthPx:2*a*k,cellHeightPx:2*V.K*k,requestedCellWidthPx:cell,exportScale:f,
  origin:{x:cam.origin.x,y:cam.origin.y},
  axisX:[a*k,V.K*k],axisY:[-a*k,V.K*k],axisZ:[0,-V.C*k],
  crop:{x:b.minx*f+cam.origin.x,y:b.miny*f+cam.origin.y,width:bw*f,height:bh*f},
  game:{screen:[1280,720],imageScale:.5,imageSize:[800,450],imagePosition:[240,80]}
 };
 scale=keep.scale;origin=keep.origin;render();
 {
  out.toBlob(blob=>{
   if(!blob)return say('PNG 匯出失敗。');
   download(blob,pngName);
   setTimeout(()=>download(new Blob([JSON.stringify({...state,exportId:id,pngFile:pngName,projection},null,2)],{type:'application/json'}),jsonName),400);
   say(`已匯出編號 ${id}：${pngName} 與 ${jsonName}。兩個檔案要一起使用。${f<1?`（內容超出 1600×900，已縮小為 ${Math.round(f*100)}%，實際每格寬 ${Math.round(2*a*k)} px。）`:''}`);
  },'image/png');
 }
}
el('clean').onclick=cleanExport;
el('png').onclick=()=>{const output=makeLayer();draw(true,output.getContext('2d'));output.toBlob(blob=>{if(blob)download(blob,'room45-a1111.png');else say('PNG 匯出失敗。')},'image/png')};
function persist(){picked.clear();pickMode=false;try{localStorage.setItem('room45-v4',JSON.stringify(state))}catch(_){say('無法自動儲存，請下載 JSON 備份。')}}
try{const saved=localStorage.getItem('room45-v4')||localStorage.getItem('room45-v3')||localStorage.getItem('room45-v1');if(saved){state=M.normalize(JSON.parse(saved));fields.rw.value=state.room[0];fields.rd.value=state.room[1]}}catch(err){say(`舊配置無法自動讀取：${err.message}。請備份原 JSON。`)}
choose('物件');render();if(!el('status').textContent)say('配置自動保存在本裝置瀏覽器；跨裝置請匯出、匯入 JSON。');
