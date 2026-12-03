'use strict';
const M=window.Room45Model,canvas=document.getElementById('canvas'),ctx=canvas.getContext('2d');
const el=id=>document.getElementById(id),fields=Object.fromEntries(['rw','rd','w','d','h'].map(id=>[id,el(id)]));
function makeLayer() {
 const layer = document.createElement('canvas');
 layer.width = canvas.width;
 layer.height = canvas.height;
 return layer;
}
const wallLayer = makeLayer();
const wallCtx = wallLayer.getContext('2d');
const WALL_OPACITY = 0.4;
const say=message=>{el('status').textContent=message};
let state={room:[12,9],objects:[],holes:[],arrows:[]},selected=null,kind='床',direction=null,mode='place',drag=null,scale=48,origin={x:550,y:110};
const a=Math.SQRT1_2,clamp=(v,min,max)=>Math.min(max,Math.max(min,v)),round1=v=>Math.round(v*10)/10;
function fit(){let [rw,rd]=state.room;scale=Math.min(48,(canvas.width-80)/(a*(rw+rd+4)),(canvas.height-145)/(.5*(rw+rd+2)));origin={x:canvas.width/2+scale*a*(rd-rw)/2,y:110}}
function project(x,y,z=0){return{x:origin.x+scale*a*(x-y),y:origin.y+scale*.5*(x+y)-scale*a*z}}
function unproject(p){let dx=(p.x-origin.x)/(scale*a),dy=(p.y-origin.y)/(scale*.5);return{x:(dx+dy)/2,y:(dy-dx)/2}}
function point(e){let r=canvas.getBoundingClientRect();return{x:(e.clientX-r.left)*canvas.width/r.width,y:(e.clientY-r.top)*canvas.height/r.height}}
function polygon(c,pts,fill,stroke='#555',width=1){c.beginPath();c.moveTo(pts[0].x,pts[0].y);for(const p of pts.slice(1))c.lineTo(p.x,p.y);c.closePath();c.fillStyle=fill;c.fill();c.lineWidth=width;c.strokeStyle=stroke;c.stroke()}
function facePoints(o){let {x,y,w,d,h}=o,p1=project(x+w,y),p2=project(x+w,y+d),p3=project(x,y+d),t0=project(x,y,h),t1=project(x+w,y,h),t2=project(x+w,y+d,h),t3=project(x,y+d,h);return[[p1,p2,t2,t1],[p3,p2,t2,t3],[t0,t1,t2,t3]]}
function shade(hex,m){let rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));return `rgb(${rgb.map(v=>clamp(Math.round(v*m),0,255)).join(',')})`}
function drawArrow(c,arrow,active,showLabel=true){let [dx,dy]=M.dirs[arrow.direction],x=arrow.x+.5,y=arrow.y+.5,tail=project(x-dx*.55,y-dy*.55),tip=project(x+dx*.6,y+dy*.6),vx=tip.x-tail.x,vy=tip.y-tail.y,len=Math.hypot(vx,vy)||1,px=-vy/len*17,py=vx/len*17;
 let head=[tip,{x:tip.x-vx*.43+px,y:tip.y-vy*.43+py},{x:tip.x-vx*.43-px,y:tip.y-vy*.43-py}];c.lineCap='round';c.strokeStyle='#262626';c.lineWidth=17;c.beginPath();c.moveTo(tail.x,tail.y);c.lineTo(tip.x,tip.y);c.stroke();polygon(c,head,'#262626','#262626',2);c.lineWidth=11;c.strokeStyle=active?'#2465f4':'#e3441d';c.beginPath();c.moveTo(tail.x,tail.y);c.lineTo(tip.x,tip.y);c.stroke();polygon(c,head,active?'#2465f4':'#e3441d','#262626',3);c.lineCap='butt';
 if(showLabel){let label=arrow.label||'出口',mid=project(x,y);c.font='bold 16px sans-serif';let tw=c.measureText(label).width;c.fillStyle='#fffef2';c.fillRect(mid.x+8,mid.y-39,tw+10,24);c.strokeStyle='#777';c.lineWidth=1;c.strokeRect(mid.x+8,mid.y-39,tw+10,24);c.fillStyle='#1a2527';c.textAlign='left';c.fillText(label,mid.x+13,mid.y-21)}}
function draw(exporting=false, target=ctx){
 const ctx = target;
 fit();
 ctx.clearRect(0, 0, canvas.width, canvas.height);
 if (!exporting) {
  ctx.fillStyle = '#f7f6f0';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
 }
 let [rw,rd]=state.room;
 for(let y=-1;y<=rd;y++)for(let x=-1;x<=rw;x++){let pts=[project(x,y),project(x+1,y),project(x+1,y+1),project(x,y+1)],candidate=!exporting&&mode==='arrow'&&direction&&M.validArrow(state,{x,y,direction});if(M.floor(state,x,y))polygon(ctx,pts,'#ebe4d0','#ada89b',1);else if(!exporting)polygon(ctx,pts,candidate?'#ffdb8f':'#e0e2db',candidate?'#ba6b1e':'#c5c7c0',candidate?2:1)}
 const ordered=M.order(state.objects);
 wallCtx.clearRect(0, 0, wallLayer.width, wallLayer.height);
 for(const i of ordered){let o=state.objects[i];if(o.name!=='牆面')continue;let faces=facePoints(o),color=o.color || M.specs[o.name].color,active=!exporting&&selected?.type==='object'&&selected.index===i;polygon(wallCtx,faces[0],shade(color,.68),active?'#2465f4':'#505056',active?3:1.5);polygon(wallCtx,faces[1],shade(color,.82),active?'#2465f4':'#505056',active?3:1.5);polygon(wallCtx,faces[2],shade(color,1.12),active?'#2465f4':'#505056',active?3:1.5);if(!exporting){let top=project(o.x+o.w/2,o.y+o.d/2,o.h);wallCtx.font='bold 16px sans-serif';wallCtx.fillStyle='#222';wallCtx.textAlign='center';wallCtx.fillText(o.label||o.name,top.x,top.y+5)}}
 ctx.save();
 ctx.globalAlpha = WALL_OPACITY;
 ctx.drawImage(wallLayer, 0, 0);
 ctx.restore();
 for(const i of ordered){let o=state.objects[i];if(o.name==='牆面')continue;let faces=facePoints(o),color=o.color || M.specs[o.name].color,active=!exporting&&selected?.type==='object'&&selected.index===i,edge=active?'#2465f4':'#505056',width=active?3:1.5;polygon(ctx,faces[0],shade(color,.68),edge,width);polygon(ctx,faces[1],shade(color,.82),edge,width);polygon(ctx,faces[2],shade(color,1.12),edge,width);if(!exporting){let top=project(o.x+o.w/2,o.y+o.d/2,o.h);ctx.font='bold 16px sans-serif';ctx.fillStyle='#222';ctx.textAlign='center';ctx.fillText(o.label||o.name,top.x,top.y+5)}}
 for(let i=0;i<state.arrows.length;i++)drawArrow(ctx,state.arrows[i],!exporting&&selected?.type==='arrow'&&selected.index===i,!exporting);
 if(!exporting){ctx.textAlign='left';ctx.font='17px sans-serif';ctx.fillStyle='#24282b';ctx.fillText(`45° 俯角 / 45° 水平轉角 · 房間 ${rw} × ${rd} 格`,15,28)}}
function render(){
 const item = selected?.type === 'object' ? state.objects[selected.index] : null;
 const picker = el('object-color');
 picker.disabled = !item;
 picker.value = item ? (item.color || M.specs[item.name].color).toLowerCase() : '#000000';
 draw();let ul=el('items');ul.replaceChildren();state.objects.forEach((o,i)=>listItem(`${i+1}. ${o.label||o.name}［${o.name}］｜(${o.x}, ${o.y})｜${o.w} × ${o.d} × ${o.h}`,{type:'object',index:i},ul));state.arrows.forEach((o,i)=>listItem(`出口 ${i+1}. ${o.label||'出口'} ${o.direction}｜(${o.x}, ${o.y})`,{type:'arrow',index:i},ul))}
function listItem(label,ref,ul){let li=document.createElement('li'),b=document.createElement('button');b.textContent=label;b.className=selected?.type===ref.type&&selected.index===ref.index?'active':'';b.onclick=()=>select(ref);li.append(b);ul.append(li)}
function select(ref){selected=ref;let o=ref?(ref.type==='object'?state.objects[ref.index]:state.arrows[ref.index]):null;el('label').value=o?.label||'';el('description').value=o?.description||'';render();if(o)say(`已選取「${o.label||o.name||'出口'}」。可更改名稱與說明，或刪除。`)}
function setMode(next){mode=next;for(const id of ['place','select','erase','restore'])el(id).setAttribute('aria-pressed',String(next===id));for(const b of el('arrows').querySelectorAll('button'))b.setAttribute('aria-pressed',String(next==='arrow'&&b.dataset.direction===direction));draw()}
for(const id of ['place','select','erase','restore'])el(id).onclick=()=>setMode(id);
function choose(name){
 if (name !== kind) el('new-color').value = M.specs[name].color;
 kind=name;direction=null;let spec=M.specs[name];for(const k of ['w','d','h'])fields[k].value=spec[k];for(const b of el('palette').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.kind===kind));setMode('place')}
for(const [name,spec] of Object.entries(M.specs)){let b=document.createElement('button');b.textContent=name;b.dataset.kind=name;b.style.background=spec.color;b.onclick=()=>choose(name);el('palette').append(b)}
for(const d of Object.keys(M.dirs)){let b=document.createElement('button');b.textContent=d;b.dataset.direction=d;b.onclick=()=>{direction=d;setMode('arrow');say(`已選 ${d}：點橘色地面，或點它旁邊的邊緣地板。`)};el('arrows').append(b)}choose('床');
function roomChanged(){let rw=Number(fields.rw.value),rd=Number(fields.rd.value);if(!Number.isInteger(rw)||!Number.isInteger(rd)||rw<2||rw>24||rd<2||rd>24){say('房間須為 2–24 整格。');fields.rw.value=state.room[0];fields.rd.value=state.room[1];return}
 let next={...state,room:[rw,rd],holes:state.holes.filter(k=>{let [x,y]=k.split(',').map(Number);return x<rw&&y<rd}),objects:state.objects.map(o=>({...o,x:round1(clamp(o.x,0,rw-o.w)),y:round1(clamp(o.y,0,rd-o.d))}))};
 if(next.objects.some((o,i)=>o.w>rw||o.d>rd||!M.canPlace(o,next.objects,i))||state.arrows.some(o=>!M.validArrow(next,o))){say('新尺寸會使物件或出口超出範圍或重疊，已保留舊尺寸。');fields.rw.value=state.room[0];fields.rd.value=state.room[1];return}state=next;persist();render()}
fields.rw.onchange=fields.rd.onchange=roomChanged;
function add(at,wall=null){let [rw,rd]=state.room,w=Number(fields.w.value),d=Number(fields.d.value),h=Number(fields.h.value);if(![w,d,h].every(Number.isFinite)||![w,d,h].every(v=>Math.abs(v*10-Math.round(v*10))<1e-8)||w<.1||d<.1||h<.1||w>rw||d>rd){say('寬、深、高須大於零且最多一位小數，寬深不能超過房間。');return}
 let x=at?at.x-w/2:(rw-w)/2,y=at?at.y-d/2:(rd-d)/2;if(wall){if(w>wall.w||d>wall.d){say('門的尺寸須完整放進這段牆面。');return}x=clamp(x,wall.x,wall.x+wall.w-w);y=clamp(y,wall.y,wall.y+wall.d-d)}
 let o={name:kind,label:kind,description:'',color:el('new-color').value,x:round1(clamp(x,0,rw-w)),y:round1(clamp(y,0,rd-d)),w,d,h};if(!M.canPlace(o,state.objects)){say('此處與物件重疊；門須完整疊在牆面且不能與其他門重疊。');return}state.objects.push(o);select({type:'object',index:state.objects.length-1});persist()}
function addArrow(x,y){if(!direction){say('請先選箭頭方向。');return}let o={x,y,direction,label:'出口',description:''};if(!M.validArrow(state,o)){say('請點橘色候選格，或它相鄰的邊緣地板。');return}if(state.arrows.some(v=>v.x===x&&v.y===y)){say('此格已有箭頭。');return}state.arrows.push(o);select({type:'arrow',index:state.arrows.length-1});persist();say(`已放置 ${direction} 出口。`)}
function remove(){if(!selected){say('請先選取物件或出口。');return}if(selected.type==='object'){let o=state.objects[selected.index];if(o.name==='牆面'&&state.objects.some(v=>v.name==='門'&&M.allowed(v,o))){say('牆面上還有門，請先刪除門。');return}state.objects.splice(selected.index,1)}else state.arrows.splice(selected.index,1);select(null);persist();say('已刪除。')}
el('add').onclick=()=>add();el('delete').onclick=remove;
el('rename').onclick=()=>{if(!selected){say('請先選取物件或出口。');return}let label=el('label').value.trim(),description=el('description').value.trim();if(!label||label.length>30){say('名稱須為 1–30 字。');return}let o=selected.type==='object'?state.objects[selected.index]:state.arrows[selected.index];o.label=label;o.description=description.slice(0,300);render();persist();say(`已更新「${label}」的名稱與說明。`)};
el('object-color').onchange = event => {
 if (selected?.type !== 'object') return;
 const item = state.objects[selected.index];
 item.color = event.target.value;
 render();
 persist();
 say(`已更新「${item.label}」的顏色。`);
};
document.addEventListener('keydown',e=>{if(e.key==='Delete'&&!['INPUT','TEXTAREA'].includes(document.activeElement.tagName))remove()});
function hit(p){for(const i of M.order(state.objects).reverse())for(const face of facePoints(state.objects[i])){let path=new Path2D();path.moveTo(face[0].x,face[0].y);face.slice(1).forEach(v=>path.lineTo(v.x,v.y));path.closePath();if(ctx.isPointInPath(path,p.x,p.y))return i}return -1}
function hitArrow(p){let q=unproject(p),x=Math.floor(q.x),y=Math.floor(q.y);return state.arrows.findIndex(v=>v.x===x&&v.y===y)}
function tile(p){let q=unproject(p);return[Math.floor(q.x),Math.floor(q.y)]}
canvas.addEventListener('pointerdown',e=>{e.preventDefault();canvas.setPointerCapture(e.pointerId);let p=point(e),[x,y]=tile(p);
 if(mode==='arrow'){if(!direction)return say('請先選箭頭方向。');if(M.floor(state,x,y)){let [dx,dy]=M.dirs[direction];x+=dx;y+=dy}addArrow(x,y);return}
 if(mode==='erase'||mode==='restore'){if(x<0||y<0||x>=state.room[0]||y>=state.room[1])return say('請點房間內的一格地板');let key=`${x},${y}`;if(mode==='erase'&&state.arrows.some(o=>{let [dx,dy]=M.dirs[o.direction];return o.x-dx===x&&o.y-dy===y}))return say('此格連著出口，請先刪除出口箭頭');state.holes=state.holes.filter(k=>k!==key);if(mode==='erase')state.holes.push(key);render();persist();say(mode==='erase'?'已擦除地板':'已補回地板');return}
 if(mode==='select'){let ai=hitArrow(p);if(ai>=0){select({type:'arrow',index:ai});return}let i=hit(p);if(i<0){select(null);return}select({type:'object',index:i});let o=state.objects[i],q=unproject({x:p.x,y:p.y+scale*a*o.h});drag={i,ox:o.x-q.x,oy:o.y-q.y};return}
 let i=hit(p);if(kind==='門'&&i>=0&&state.objects[i].name==='牆面'){let wall=state.objects[i],q=unproject({x:p.x,y:p.y+scale*a*wall.h});add(q,wall);return}if(i>=0){select({type:'object',index:i});return}if(M.floor(state,x,y))add(unproject(p));else say('此處沒有可放置物件的地板。')});
canvas.addEventListener('pointermove',e=>{if(!drag)return;let p=point(e),o=state.objects[drag.i],q=unproject({x:p.x,y:p.y+scale*a*o.h}),[rw,rd]=state.room,old=[o.x,o.y];o.x=round1(clamp(q.x+drag.ox,0,rw-o.w));o.y=round1(clamp(q.y+drag.oy,0,rd-o.d));if(!M.canPlace(o,state.objects,drag.i)){[o.x,o.y]=old;say('物件不能疊加；已保留原位置。')}render()});
for(const type of ['pointerup','pointercancel'])canvas.addEventListener(type,()=>{if(drag){drag=null;persist()}});
function download(blob,name){let url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
el('save').onclick=()=>download(new Blob([JSON.stringify(state,null,2)],{type:'application/json'}),'room45-layout.json');
el('load').onchange=async e=>{let file=e.target.files[0];if(!file)return;try{state=M.normalize(JSON.parse(await file.text()));selected=null;fields.rw.value=state.room[0];fields.rd.value=state.room[1];el('label').value='';el('description').value='';render();persist();say('已讀取配置。')}catch(err){say(`讀取失敗：${err.message}`)}e.target.value=''};
el('png').onclick = () => {
 const output = makeLayer();
 draw(true, output.getContext('2d'));
 output.toBlob(blob => {
  if (blob) download(blob, 'room45-a1111.png');
  else say('PNG 匯出失敗。');
 }, 'image/png');
};
function persist(){try{localStorage.setItem('room45-v3',JSON.stringify(state))}catch(_){say('無法自動儲存，請下載 JSON 備份。')}}
try{let saved=localStorage.getItem('room45-v3')||localStorage.getItem('room45-v1');if(saved){state=M.normalize(JSON.parse(saved));fields.rw.value=state.room[0];fields.rd.value=state.room[1]}}catch(err){say(`舊配置無法自動讀取：${err.message}。請備份原 JSON。`)}render();if(!el('status').textContent)say('配置自動保存在本裝置瀏覽器；跨裝置請匯出、匯入 JSON。');
