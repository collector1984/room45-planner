'use strict';
const M=window.Room45Model,canvas=document.getElementById('canvas'),ctx=canvas.getContext('2d');
const el=id=>document.getElementById(id),fields=Object.fromEntries(['rw','rd','w','d','h'].map(id=>[id,el(id)]));
function makeLayer(){const layer=document.createElement('canvas');layer.width=canvas.width;layer.height=canvas.height;return layer}
const wallLayer=makeLayer(),wallCtx=wallLayer.getContext('2d'),WALL_OPACITY=0.4;
const say=message=>{el('status').textContent=message};
let state={room:[12,9],objects:[],holes:[],arrows:[],presets:[]},selected=null,kind='物件',shape='rect',newRot=0,direction=null,mode='place',drag=null,removing=false,scale=48,origin={x:550,y:110};
const a=Math.SQRT1_2,clamp=(v,min,max)=>Math.min(max,Math.max(min,v)),round1=v=>Math.round(v*10)/10,tidy=v=>Math.round(v*1e6)/1e6;
const near=(p,q)=>Math.abs(p-q)<1e-6;
const SHAPE_NAMES={rect:'矩形',circle:'圓形',semi:'半圓',rtri:'直角三角',itri:'等腰三角'};
const SHAPE_SIZE={rect:[2,1],circle:[1,1],semi:[2,1],rtri:[2,2],itri:[2,2]};
const TURN_NAMES={semi:['弧朝右上','弧朝右下','弧朝左下','弧朝左上'],rtri:['直角在上','直角在右','直角在下','直角在左'],itri:['尖朝右上','尖朝右下','尖朝左下','尖朝左上']};

/* ---------- projection and drawing ---------- */
function fit(){
 if(drag)return; // keep the view still while dragging
 const [rw,rd]=state.room;scale=Math.min(48,(canvas.width-80)/(a*(rw+rd+4)),(canvas.height-145)/(.5*(rw+rd+2)));
 for(const o of state.objects){const rise=a*M.top(o)-.5*(o.x+o.y);if(rise>0)scale=Math.min(scale,70/rise)} // keep tall stacks on screen
 origin={x:canvas.width/2+scale*a*(rd-rw)/2,y:110}
}
function project(x,y,z=0){return{x:origin.x+scale*a*(x-y),y:origin.y+scale*.5*(x+y)-scale*a*z}}
function unproject(p,z=0){const dx=(p.x-origin.x)/(scale*a),dy=(p.y+scale*a*z-origin.y)/(scale*.5);return{x:(dx+dy)/2,y:(dy-dx)/2}}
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
   if(hi-lo>EPS)out.push([lo,hi]);
  }
  return{horiz,c,i,out};
 });
}
function drawBox(c,i,exporting){
 const o=state.objects[i],color=o.color,z=o.z||0,t=z+o.h,chosen=!exporting&&selected?.type==='object'?selected.index:-1;
 const active=chosen>=0&&M.unit(state.objects,chosen).includes(i),info=edgeInfo(M.footprint(o)),n=info.length;
 for(const e of info){
  if(!visible(e.n))continue;
  const m=.68*e.n[0]*e.n[0]+.82*e.n[1]*e.n[1],f=shade(color,m);
  polygon(c,[project(e.p[0],e.p[1],z),project(e.q[0],e.q[1],z),project(e.q[0],e.q[1],t),project(e.p[0],e.p[1],t)],f,f,1);
 }
 const topPts=info.map(e=>project(e.p[0],e.p[1],t)),topFill=shade(color,1.12);
 polygon(c,topPts,topFill,topFill,1);
 const mates=o.group?state.objects.filter(p=>p!==o&&p.group===o.group&&near(p.h,o.h)&&p.color===o.color&&near(p.z||0,o.z||0)):[];
 const seam=seams(info,mates),line=(p,q,zp)=>{const s=project(p[0],p[1],zp),e=project(q[0],q[1],zp);c.moveTo(s.x,s.y);c.lineTo(e.x,e.y)};
 const at=(k,v)=>seam[k].horiz?[v,seam[k].c]:[seam[k].c,v];
 const onSeam=(k,pt)=>seam[k]&&seam[k].out.some(([s,e])=>{const v=pt[seam[k].i];return v>=s-EPS&&v<=e+EPS});
 c.strokeStyle=active?'#2465f4':'#505056';c.lineWidth=active?3:1.5;c.lineCap='round';c.lineJoin='round';c.beginPath();
 info.forEach((e,k)=>{
  for(const level of visible(e.n)?[t,z]:[t]){
   if(!seam[k]){line(e.p,e.q,level);continue}
   for(const [lo,hi] of subtract(Math.min(e.p[seam[k].i],e.q[seam[k].i]),Math.max(e.p[seam[k].i],e.q[seam[k].i]),seam[k].out))line(at(k,lo),at(k,hi),level);
  }
 });
 // upright lines: sharp corners and the outline of curved sides, but not along joints
 const posts=[];
 info.forEach((e,k)=>{
  const prev=info[(k+n-1)%n];
  if(visible(prev.n)||visible(e.n)){const sharp=visible(prev.n)!==visible(e.n)||prev.n[0]*e.n[0]+prev.n[1]*e.n[1]<.9;if(sharp&&!onSeam(k,e.p)&&!onSeam((k+n-1)%n,e.p))posts.push(e.p)}
  if(visible(e.n)&&seam[k]&&seam[k].out.length){
   const lo=Math.min(e.p[seam[k].i],e.q[seam[k].i]),hi=Math.max(e.p[seam[k].i],e.q[seam[k].i]);
   for(const [p,q] of subtract(lo,hi,seam[k].out)){if(p>lo+EPS)posts.push(at(k,p));if(q<hi-EPS)posts.push(at(k,q))}
  }
 });
 for(const p of posts)line(p,p,z),c.lineTo(project(p[0],p[1],t).x,project(p[0],p[1],t).y);
 c.stroke();c.lineCap='butt';
 if(i===chosen&&o.group){c.save();c.setLineDash([6,4]);trace(c,topPts);c.lineWidth=2;c.strokeStyle='#2465f4';c.stroke();c.restore()}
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
function draw(exporting=false,target=ctx){
 const ctx=target;
 fit();
 ctx.clearRect(0,0,canvas.width,canvas.height);
 if(!exporting){ctx.fillStyle='#f7f6f0';ctx.fillRect(0,0,canvas.width,canvas.height)}
 const [rw,rd]=state.room;
 for(let y=-1;y<=rd;y++)for(let x=-1;x<=rw;x++){const pts=[project(x,y),project(x+1,y),project(x+1,y+1),project(x,y+1)],candidate=!exporting&&mode==='arrow'&&direction&&M.validArrow(state,{x,y,direction});if(M.floor(state,x,y))polygon(ctx,pts,'#ebe4d0','#ada89b',1);else if(!exporting)polygon(ctx,pts,candidate?'#ffdb8f':'#e0e2db',candidate?'#ba6b1e':'#c5c7c0',candidate?2:1)}
 const ordered=M.order(state.objects),wall=i=>state.objects[i].name==='牆面';
 wallCtx.clearRect(0,0,wallLayer.width,wallLayer.height);
 drawSolids(wallCtx,ordered.filter(wall),exporting);
 ctx.save();ctx.globalAlpha=WALL_OPACITY;ctx.drawImage(wallLayer,0,0);ctx.restore();
 drawSolids(ctx,ordered.filter(i=>!wall(i)),exporting);
 for(let i=0;i<state.arrows.length;i++)drawArrow(ctx,state.arrows[i],!exporting&&selected?.type==='arrow'&&selected.index===i,!exporting);
 if(!exporting){ctx.textAlign='left';ctx.font='17px sans-serif';ctx.fillStyle='#24282b';ctx.fillText(`45° 俯角 / 45° 水平轉角 · 房間 ${rw} × ${rd} 格`,15,28)}
}

/* ---------- panels ---------- */
const current=()=>selected?(selected.type==='object'?state.objects[selected.index]:state.arrows[selected.index]):null;
function render(){
 const item=selected?.type==='object'?state.objects[selected.index]:null;
 el('object-color').disabled=!item;el('object-color').value=item?item.color.toLowerCase():'#000000';
 for(const [id,k] of [['ew','w'],['ed','d'],['eh','h']]){el(id).disabled=!item;el(id).value=item?item[k]:''}
 el('resize').disabled=!item;el('rotate').disabled=!item||!M.turnable(M.shapeOf(item));el('unmerge').disabled=!item?.group;
 draw();
 const ul=el('items');ul.replaceChildren();const groups=[];
 state.objects.forEach((o,i)=>{
  let tag='';if(o.group){if(!groups.includes(o.group))groups.push(o.group);tag=`｜合併 ${groups.indexOf(o.group)+1}`}
  if(o.shape&&o.shape!=='rect')tag=`｜${SHAPE_NAMES[o.shape]}${tag}`;
  listItem(`${i+1}. ${o.label}${o.name==='物件'?'':`［${o.name}］`}｜(${o.x}, ${o.y})${o.z?` 高度 ${o.z}`:''}｜${o.w} × ${o.d} × ${o.h}${tag}`,{type:'object',index:i},ul)
 });
 state.arrows.forEach((o,i)=>listItem(`出口 ${i+1}. ${o.label||'出口'} ${o.direction}｜(${o.x}, ${o.y})`,{type:'arrow',index:i},ul));
 renderPresets();
}
function listItem(label,ref,ul){const li=document.createElement('li'),b=document.createElement('button');b.textContent=label;b.className=selected?.type===ref.type&&selected.index===ref.index?'active':'';b.onclick=()=>select(ref);li.append(b);ul.append(li)}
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
function select(ref){selected=ref;const o=current();el('label').value=o?.label||'';el('description').value=o?.description||'';render();if(o)say(`已選取「${o.label||'出口'}」。可在圖下方修改或刪除。`)}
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
  if(kind==='門')area=surface(base,M.top(under));
  else{z=M.top(under);area=surface(base,z);if(z+h>24)return say('疊起來的總高度不能超過 24。')}
  if(w>area.w+1e-6||d>area.d+1e-6)return say(kind==='門'?'門的尺寸須完整放進這段牆面。':'下層頂面太小，放不下這個尺寸。');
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
  const members=M.unit(state.objects,selected.index),carried=[...M.moveSet(state.objects,[selected.index])].filter(i=>!members.includes(i));
  if(carried.length)return say(state.objects[carried[0]].name==='門'?'牆面上還有門，請先刪除門。':'上面還有物件，請先移開或刪除。');
  state.objects=state.objects.filter((_,i)=>!members.includes(i));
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
 const [w,d,h]=size,i=selected.index,old=state.objects[i],[rw,rd]=state.room;
 if(w===old.w&&d===old.d&&h===old.h)return say('尺寸沒有變動。');
 let list=state.objects.map(o=>({...o}));
 // whatever rests on this part rises or drops with it
 const riders=state.objects.map((_,j)=>j).filter(j=>j!==i&&near(state.objects[j].z||0,M.top(old))&&M.overlap(old,state.objects[j])&&state.objects[j].name==='物件');
 if(riders.length)for(const j of M.moveSet(state.objects,riders))list[j].z=tidy(list[j].z+h-old.h);
 Object.assign(list[i],{w,d,h,x:Math.min(old.x,tidy(rw-w)),y:Math.min(old.y,tidy(rd-d))});
 list=M.split(list);
 const reason=M.problem(list,state.room);
 if(reason){render();return say(`無法修改尺寸：${reason}。`)}
 state.objects=M.merge(list,[i]);state.presets=M.remember(state.presets,state.objects[i]);
 render();persist();say('已更新尺寸。')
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
 const item=state.objects[selected.index];item.color=event.target.value;
 state.presets=M.remember(state.presets,item);
 render();persist();say(`已更新「${item.label}」的顏色。`)
};
document.addEventListener('keydown',e=>{if(e.key==='Delete'&&!['INPUT','TEXTAREA'].includes(document.activeElement.tagName))remove()});

/* ---------- pointer ---------- */
function hitFace(p){
 for(const i of M.order(state.objects).reverse()){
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
 let z=o.z||0,q=unproject(p,z+o.h),area=null;
 if(drag.lift){ // an object that was stacked may move to another top or back to the floor
  z=0;
  const tops=[...new Set(start.filter((v,j)=>!set.includes(j)&&v.name==='物件'&&M.shapeOf(v)==='rect').map(M.top))].sort((m,n)=>n-m);
  for(const t of tops){
   const r=unproject(p,t+o.h),cx=r.x+drag.ox+o.w/2,cy=r.y+drag.oy+o.d/2;
   const under=start.findIndex((v,j)=>!set.includes(j)&&v.name==='物件'&&M.shapeOf(v)==='rect'&&near(M.top(v),t)&&cx>=v.x&&cx<=v.x+v.w&&cy>=v.y&&cy<=v.y+v.d);
   if(under>=0){z=t;const parts=M.unit(start,under).map(j=>start[j]).filter(v=>near(M.top(v),t)&&M.shapeOf(v)==='rect');area={x0:Math.min(...parts.map(v=>v.x)),y0:Math.min(...parts.map(v=>v.y)),x1:Math.max(...parts.map(v=>v.x+v.w)),y1:Math.max(...parts.map(v=>v.y+v.d))};break}
  }
  q=unproject(p,z+o.h);
 }
 const dz=tidy(z-(o.z||0));
 const limit=(v,axis,len,max)=>clamp(v,-Math.min(...set.map(j=>start[j][axis])),max-Math.max(...set.map(j=>start[j][axis]+start[j][len])));
 let nx=round1(q.x+drag.ox),ny=round1(q.y+drag.oy);
 if(area){nx=clamp(nx,area.x0,Math.max(area.x0,area.x1-o.w));ny=clamp(ny,area.y0,Math.max(area.y0,area.y1-o.d))}
 const dx=tidy(limit(nx-o.x,'x','w',rw)),dy=tidy(limit(ny-o.y,'y','d',rd));
 const shifted=(mx,my,mz)=>start.map((v,j)=>set.includes(j)?{...v,x:tidy(v.x+mx),y:tidy(v.y+my),z:tidy((v.z||0)+mz)}:v);
 const last={x:tidy(state.objects[i].x-o.x),y:tidy(state.objects[i].y-o.y),z:tidy((state.objects[i].z||0)-(o.z||0))};
 const base=shifted(dx,dy,dz);
 const tries=M.snapOffsets(base,unit,.3).map(s=>[tidy(dx+s.dx),tidy(dy+s.dy),dz]);
 tries.push([dx,dy,dz]);
 if(near(last.z,dz))tries.push([dx,last.y,dz],[last.x,dy,dz]); // slide along an obstacle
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
  if(!hit)return select(null);
  select({type:'object',index:hit.i});startDrag(hit.i,p);return
 }
 if(hit){
  const o=state.objects[hit.i];
  if(kind==='門'&&o.name==='牆面')return add(unproject(p,M.top(o)),hit.i);
  if(kind==='物件'&&o.name==='物件'&&hit.face===2){if(M.shapeOf(o)!=='rect'){select({type:'object',index:hit.i});return say('只有矩形物件的頂面可以往上疊。')}return add(unproject(p,M.top(o)),hit.i)}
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
el('png').onclick=()=>{const output=makeLayer();draw(true,output.getContext('2d'));output.toBlob(blob=>{if(blob)download(blob,'room45-a1111.png');else say('PNG 匯出失敗。')},'image/png')};
function persist(){try{localStorage.setItem('room45-v4',JSON.stringify(state))}catch(_){say('無法自動儲存，請下載 JSON 備份。')}}
try{const saved=localStorage.getItem('room45-v4')||localStorage.getItem('room45-v3')||localStorage.getItem('room45-v1');if(saved){state=M.normalize(JSON.parse(saved));fields.rw.value=state.room[0];fields.rd.value=state.room[1]}}catch(err){say(`舊配置無法自動讀取：${err.message}。請備份原 JSON。`)}
choose('物件');render();if(!el('status').textContent)say('配置自動保存在本裝置瀏覽器；跨裝置請匯出、匯入 JSON。');
