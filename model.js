/* Room45 layout rules. Also runnable by Node for checks. */
(function (global) {
  'use strict';
  const specs = {
    '物件': {color:'#b58ab6',w:2,d:1,h:1},
    '牆面': {color:'#a7a7a7',w:3,d:.3,h:2.5},
    '門': {color:'#b69b63',w:1,d:.3,h:2.2}
  };
  const legacy = {'床':'#b58ab6','桌':'#aa784f','櫃':'#7298a9','人物':'#6b9b86'};
  const dirs = {'↑':[0,-1],'→':[1,0],'↓':[0,1],'←':[-1,0]};
  const EPS = 1e-6;
  // Camera: the yaw is always 45 degrees; the pitch is 45 or 30. a = horizontal factor, K = floor depth factor, C = height factor.
  // screen x = a*(x-y), screen y = K*(x+y) - C*z, all multiplied by the scale (pixels per grid unit).
  const ANGLES = [45,30];
  const view = angle => angle===30?{angle:30,a:Math.SQRT1_2,K:Math.SQRT1_2*.5,C:Math.sqrt(.75)}:{angle:45,a:Math.SQRT1_2,K:.5,C:Math.SQRT1_2};
  const number = n => typeof n==='number' && Number.isFinite(n);
  const color = c => typeof c==='string' && c.length===7 && /^#[0-9a-f]{6}$/i.test(c);
  const near = (a,b) => Math.abs(a-b)<EPS;
  const tidy = n => Math.round(n*1e6)/1e6;
  const top = o => tidy((o.z||0)+o.h);
  const floor = (s,x,y) => x>=0&&y>=0&&x<s.room[0]&&y<s.room[1]&&!s.holes.includes(`${x},${y}`);
  const span = (a,al,b,bl) => Math.min(a+al,b+bl)-Math.max(a,b);
  const area = (a,b) => Math.max(0,span(a.x,a.w,b.x,b.w))*Math.max(0,span(a.y,a.d,b.y,b.d));
  const overlap = (a,b) => span(a.x,a.w,b.x,b.w)>EPS && span(a.y,a.d,b.y,b.d)>EPS;
  const overlap3 = (a,b) => overlap(a,b) && span(a.z||0,a.h,b.z||0,b.h)>EPS && shapesOverlap(a,b);

  // ---- shapes: every object keeps a bounding box (x,y,w,d); shape and rot describe what is inside it ----
  const SHAPES = ['rect','circle','semi','rtri','itri'];
  const shapeOf = o => o.shape||'rect';
  const turnable = s => s==='semi'||s==='rtri'||s==='itri';
  const area2 = P => P.reduce((sum,p,i)=>{const q=P[(i+1)%P.length];return sum+p[0]*q[1]-q[0]*p[1]},0);
  // Footprint polygon in grid coordinates, always counter-clockwise (positive area).
  function footprint(o){
    const {x,y,w,d}=o, s=shapeOf(o), r=(o.rot||0)%4;
    let P;
    if(s==='circle'){P=[];for(let k=0;k<32;k++){const t=2*Math.PI*k/32;P.push([x+w/2+w/2*Math.cos(t),y+d/2+d/2*Math.sin(t)])}}
    else if(s==='semi'){ // arc toward: 0 = -y, 1 = +x, 2 = +y, 3 = -x
      const F=[[x+w/2,y+d],[x,y+d/2],[x+w/2,y],[x+w,y+d/2]][r], U=[[0,-1],[1,0],[0,1],[-1,0]][r];
      const horizontal=r%2===0, a=horizontal?w/2:d/2, b=horizontal?d:w, V=horizontal?[1,0]:[0,1];
      P=[];for(let k=0;k<=24;k++){const t=Math.PI*k/24,c=a*Math.cos(t),e=b*Math.sin(t);P.push([F[0]+c*V[0]+e*U[0],F[1]+c*V[1]+e*U[1]])}
    }
    else if(s==='rtri') P=[[[x,y],[x+w,y],[x,y+d]],[[x+w,y],[x+w,y+d],[x,y]],[[x+w,y+d],[x,y+d],[x+w,y]],[[x,y+d],[x,y],[x+w,y+d]]][r];
    else if(s==='itri') P=[[[x,y+d],[x+w,y+d],[x+w/2,y]],[[x,y],[x,y+d],[x+w,y+d/2]],[[x,y],[x+w,y],[x+w/2,y+d]],[[x+w,y],[x+w,y+d],[x,y+d/2]]][r];
    else P=[[x,y],[x+w,y],[x+w,y+d],[x,y+d]];
    return area2(P)<0?P.slice().reverse():P;
  }
  // The straight (diameter) side of a semicircle: outward normal, position, and extent along the side.
  function flat(o){
    const {x,y,w,d}=o;
    return [{n:[0,1],c:y+d,lo:x,hi:x+w},{n:[-1,0],c:x,lo:y,hi:y+d},{n:[0,-1],c:y,lo:x,hi:x+w},{n:[1,0],c:x+w,lo:y,hi:y+d}][(o.rot||0)%4];
  }
  function centroid(P){
    let a=0,cx=0,cy=0;
    P.forEach((p,i)=>{const q=P[(i+1)%P.length],c=p[0]*q[1]-q[0]*p[1];a+=c;cx+=(p[0]+q[0])*c;cy+=(p[1]+q[1])*c});
    return a?[cx/(3*a),cy/(3*a)]:P[0];
  }
  const rotate = o => turnable(shapeOf(o))?{...o,rot:((o.rot||0)+1)%4,w:o.d,d:o.w}:o;
  // Convex polygons overlap when no separating axis exists (touching edges do not count).
  function polyOverlap(A,B){
    for(const P of [A,B]) for(let i=0;i<P.length;i++){
      const p=P[i], q=P[(i+1)%P.length], nx=q[1]-p[1], ny=p[0]-q[0], len=Math.hypot(nx,ny);
      if(len<1e-12) continue;
      const range=S=>{let lo=Infinity,hi=-Infinity;for(const v of S){const t=(v[0]*nx+v[1]*ny)/len;lo=Math.min(lo,t);hi=Math.max(hi,t)}return[lo,hi]};
      const [a0,a1]=range(A), [b0,b1]=range(B);
      if(Math.min(a1,b1)-Math.max(a0,b0)<=EPS) return false;
    }
    return true;
  }
  // Semicircles are checked exactly against rectangles and other semicircles; everything else by its bounding box.
  function shapesOverlap(a,b){
    if(!overlap(a,b)) return false;
    const sa=shapeOf(a), sb=shapeOf(b), exact=s=>s==='rect'||s==='semi';
    return (sa==='semi'||sb==='semi')&&exact(sa)&&exact(sb)?polyOverlap(footprint(a),footprint(b)):true;
  }
  const key = (list,i) => list[i].group ? `g${list[i].group}` : `i${i}`;
  const unit = (list,i) => list[i].group ? list.map((_,j)=>j).filter(j=>list[j].group===list[i].group) : [i];

  // The single unit (merged object) among candidates that covers all of o's footprint.
  function coverUnit(list,i,candidate){
    const o=list[i], sums=new Map();
    list.forEach((p,j)=>{if(j!==i&&candidate(p)&&overlap(o,p))sums.set(key(list,j),(sums.get(key(list,j))||0)+area(o,p))});
    for(const [k,v] of sums) if(v>=o.w*o.d-EPS) return k;
    return null;
  }
  // Something rests on another when its underside is at that object's top and their footprints really overlap.
  function contactOverlap(a,b){
    if(!overlap(a,b)) return false;
    return shapeOf(a)==='rect'&&shapeOf(b)==='rect'?true:polyOverlap(footprint(a),footprint(b));
  }
  function supports(list,i){
    const z=list[i].z||0;
    if(z<EPS) return [];
    return list.map((_,j)=>j).filter(j=>j!==i&&list[j].name==='物件'&&near(top(list[j]),z)&&contactOverlap(list[i],list[j]));
  }
  const doorUnit = (list,i) => coverUnit(list,i,p=>p.name==='牆面');

  // Returns '' when the arrangement is legal, otherwise the reason.
  function problem(list,room){
    for(let i=0;i<list.length;i++){
      const o=list[i];
      if(o.x<-EPS||o.y<-EPS||(room&&(o.x+o.w>room[0]+EPS||o.y+o.d>room[1]+EPS))) return '超出房間範圍';
      if((o.z||0)>EPS&&o.name!=='物件') return '牆面和門只能放在地板上';
      if((o.z||0)>EPS&&supports(list,i).length===0) return '上層物件下方沒有支撐';
      if((o.z||0)<-EPS) return '物件高度不能小於 0';
      if(o.name==='門'&&doorUnit(list,i)===null) return '門須完整放在牆面內';
      for(let j=i+1;j<list.length;j++){
        const p=list[j];
        if(!overlap3(o,p)) continue;
        const di=o.name==='門'&&p.name==='牆面'?i:p.name==='門'&&o.name==='牆面'?j:-1;
        if(di<0||doorUnit(list,di)!==key(list,di===i?j:i)) return '物件重疊';
      }
    }
    return '';
  }

  // Objects that would be left without any support if the given ones went away (doors follow their wall).
  function dependents(list,removed){
    const gone=new Set(removed), out=new Set();
    for(let size=-1;size!==out.size;){
      size=out.size;
      list.forEach((o,i)=>{
        if(gone.has(i)||out.has(i)) return;
        if(o.name==='門'){const u=doorUnit(list,i);if(u!==null&&[...gone,...out].some(j=>key(list,j)===u))out.add(i);return}
        const sup=supports(list,i);
        if(sup.length&&sup.every(j=>gone.has(j)||out.has(j)))out.add(i);
      });
    }
    return out;
  }
  // Everything that has to move together with the given objects: joined parts, assembly mates, and whatever rests only on them.
  function moveSet(list,start){
    const set=new Set();
    const add=i=>{
      const queue=[i];
      while(queue.length){
        const k=queue.pop();
        if(set.has(k)) continue;
        set.add(k);
        list.forEach((p,j)=>{if(!set.has(j)&&((list[k].group&&p.group===list[k].group)||(list[k].link&&p.link===list[k].link)))queue.push(j)});
      }
    };
    start.forEach(add);
    for(let size=-1;size!==set.size;){
      size=set.size;
      for(const j of dependents(list,[...set])) add(j);
    }
    return set;
  }
  // Drop assembly ids that no longer tie two or more objects together.
  function tidyLinks(list){
    const count=new Map();
    list.forEach(o=>{if(o.link)count.set(o.link,(count.get(o.link)||0)+1)});
    return list.map(o=>{if(o.link&&count.get(o.link)<2){const {link,...rest}=o;return rest}return o});
  }
  // Is the point inside the object's footprint?
  const contains=(o,x,y)=>{const P=footprint(o);return P.every((p,i)=>{const q=P[(i+1)%P.length];return (q[0]-p[0])*(y-p[1])-(q[1]-p[1])*(x-p[0])>=-EPS})};

  function touching(a,b){
    if(!near(a.z||0,b.z||0)) return false;
    const x=near(a.x+a.w,b.x)||near(b.x+b.w,a.x), y=near(a.y+a.d,b.y)||near(b.y+b.d,a.y);
    return (x&&span(a.y,a.d,b.y,b.d)>EPS)||(y&&span(a.x,a.w,b.x,b.w)>EPS);
  }
  // Only rectangles and semicircles join; the straight side of a semicircle must lie on the joint.
  const joinable = new Set(['rect','semi']);
  const mergeable = (a,b) => a.name===b.name && a.name!=='門' && a.label===b.label && joinable.has(shapeOf(a)) && joinable.has(shapeOf(b));
  // Same-named objects also join when one stands on the other (steps of a staircase, say).
  const stacked = (a,b) => (near(a.z||0,top(b))||near(b.z||0,top(a))) && contactOverlap(a,b);
  function contact(a,b){
    if(!near(a.z||0,b.z||0)) return false;
    const sa=shapeOf(a), sb=shapeOf(b);
    if(sa==='rect'&&sb==='rect') return touching(a,b);
    if(sa==='semi'&&sb==='semi'){const f=flat(a),g=flat(b);return f.n[0]===-g.n[0]&&f.n[1]===-g.n[1]&&near(f.c,g.c)&&near(f.lo,g.lo)&&near(f.hi,g.hi)}
    const s=sa==='semi'?a:b, r=sa==='semi'?b:a, f=flat(s);
    const side=f.n[1]===1?r.y:f.n[1]===-1?r.y+r.d:f.n[0]===1?r.x:r.x+r.w;
    const from=f.n[1]!==0?r.x:r.y, len=f.n[1]!==0?r.w:r.d;
    return near(side,f.c)&&f.lo>=from-EPS&&f.hi<=from+len+EPS;
  }
  const joined = (a,b) => mergeable(a,b)&&(contact(a,b)||stacked(a,b));
  const nextGroup = list => list.reduce((m,o)=>Math.max(m,o.group||0),0)+1;

  // Merge the given objects with every same-named neighbour they touch.
  function merge(input,indices){
    const list=input.map(o=>({...o})), queue=[...indices];
    while(queue.length){
      const i=queue.shift();
      for(let j=0;j<list.length;j++){
        const a=list[i], b=list[j];
        if(i===j||(a.group&&a.group===b.group)||!joined(a,b)) continue;
        const id=a.group||b.group||nextGroup(list), members=[...unit(list,i),...unit(list,j)];
        members.forEach(k=>{list[k].group=id;list[k].color=b.color});
        queue.push(...members);
      }
    }
    return list;
  }

  // Break groups whose parts no longer touch each other.
  function split(input){
    const list=input.map(o=>({...o})), seen=new Set();
    let id=1; // every group is renumbered, so ids stay small and stable
    for(let i=0;i<list.length;i++){
      const old=input[i].group;
      if(!old||seen.has(i)) continue;
      const part=[i]; seen.add(i);
      for(let n=0;n<part.length;n++) input.forEach((o,j)=>{
        if(!seen.has(j)&&o.group===old&&joined(input[part[n]],o)){seen.add(j);part.push(j)}
      });
      if(part.length<2) delete list[i].group;
      else {part.forEach(k=>{list[k].group=id});id++}
    }
    return list;
  }

  // Candidate shifts that would put a moving part flush against a same-named one.
  function snapOffsets(list,moving,limit){
    const out=[];
    for(const i of moving) list.forEach((p,j)=>{
      const m=list[i];
      if(moving.includes(j)||!mergeable(m,p)) return;
      for(const [axis,len,other,olen] of [['x','w','y','d'],['y','d','x','w']]){
        if(span(m[other],m[olen],p[other],p[olen])<=EPS) continue;
        for(const gap of [p[axis]-(m[axis]+m[len]),p[axis]+p[len]-m[axis]]){
          if(Math.abs(gap)>limit+EPS) continue;
          const align=[p[other]-m[other],p[other]+p[olen]-(m[other]+m[olen])].filter(v=>Math.abs(v)<=.3+EPS).sort((a,b)=>Math.abs(a)-Math.abs(b));
          for(const side of [...align.slice(0,1),0]){
            const v={x:0,y:0};v[axis]=tidy(gap);v[other]=tidy(side);
            if(!joined({...m,x:tidy(m.x+v.x),y:tidy(m.y+v.y)},p)) continue;
            out.push({dx:v.x,dy:v.y,cost:Math.abs(gap)-(side?.001:0)});
          }
        }
      }
    });
    return out.sort((a,b)=>a.cost-b.cost);
  }

  // Painter's order: walls first, then back-to-front / bottom-to-top.
  function hexagon(o,v){
    const {a,K,C}=v, p=(x,y,z)=>[a*(x-y),K*(x+y)-C*z], {x,y,w,d,h}=o, z=o.z||0;
    return [p(x,y,z+h),p(x+w,y,z+h),p(x+w,y,z),p(x+w,y+d,z),p(x,y+d,z),p(x,y+d,z+h)];
  }
  function screenOverlap(a,b){
    for(const shape of [a,b]) for(let i=0;i<shape.length;i++){
      const p=shape[i], q=shape[(i+1)%shape.length], n=[q[1]-p[1],p[0]-q[0]];
      const range=s=>s.map(v=>v[0]*n[0]+v[1]*n[1]), ra=range(a), rb=range(b);
      if(Math.min(Math.max(...ra),Math.max(...rb))-Math.max(Math.min(...ra),Math.min(...rb))<EPS) return false;
    }
    return true;
  }
  function behind(a,b){
    return a.x+a.w<=b.x+EPS||a.y+a.d<=b.y+EPS||(a.z||0)+a.h<=(b.z||0)+EPS;
  }
  function sortSolids(list,ids,v){
    const hex=ids.map(i=>hexagon(list[i],v)), after=ids.map(()=>[]), waiting=ids.map(()=>0);
    for(let m=0;m<ids.length;m++) for(let n=m+1;n<ids.length;n++){
      if(!screenOverlap(hex[m],hex[n])) continue;
      const a=list[ids[m]], b=list[ids[n]];
      if(behind(a,b)){after[m].push(n);waiting[n]++}
      else if(behind(b,a)){after[n].push(m);waiting[m]++}
    }
    const depth=m=>{const o=list[ids[m]];return o.x+o.w+o.y+o.d+(o.z||0)};
    const left=new Set(ids.map((_,m)=>m)), result=[];
    while(left.size){
      const ready=[...left].filter(m=>waiting[m]===0);
      const m=(ready.length?ready:[...left]).sort((a,b)=>depth(a)-depth(b)||a-b)[0];
      left.delete(m);result.push(ids[m]);after[m].forEach(n=>waiting[n]--);
    }
    return result;
  }
  function order(list,angle){
    const v=view(angle), ids=wall=>list.map((_,i)=>i).filter(i=>(list[i].name==='牆面')===wall);
    return [...sortSolids(list,ids(true),v),...sortSolids(list,ids(false),v)];
  }

  // Name shortcuts: one entry per name, holding its latest settings.
  function remember(presets,o){
    const entry={label:o.label,name:o.name,w:o.w,d:o.d,h:o.h,color:o.color,shape:shapeOf(o),rot:o.rot||0};
    const i=presets.findIndex(p=>p.label===o.label);
    if(i<0) return [...presets,entry].slice(-100);
    return presets.map((p,j)=>j===i?entry:p);
  }
  const validPreset = p => p&&typeof p.label==='string'&&p.label.trim()&&p.label.length<=30&&specs[p.name]&&['w','d','h'].every(k=>number(p[k])&&p[k]>0&&p[k]<=24)&&color(p.color)&&(p.shape===undefined||SHAPES.includes(p.shape))&&(p.rot===undefined||(Number.isInteger(p.rot)&&p.rot>=0&&p.rot<4));

  function validArrow(s,a){
    if(!a||!Number.isInteger(a.x)||!Number.isInteger(a.y)||!dirs[a.direction])return false;
    let [x,y]=[a.x,a.y],[dx,dy]=dirs[a.direction];
    return x>=-1&&y>=-1&&x<=s.room[0]&&y<=s.room[1]&&!floor(s,x,y)&&floor(s,x-dx,y-dy);
  }
  function normalize(raw){
    if(!raw||!Array.isArray(raw.room)||raw.room.length!==2||!raw.room.every(n=>Number.isInteger(n)&&n>=2&&n<=24))throw Error('房間須為 2–24 整格');
    if(raw.angle!==undefined&&!ANGLES.includes(raw.angle))throw Error('角度只能是 45 或 30');
    const s={room:[...raw.room],angle:raw.angle||45,objects:[],holes:[],arrows:[],presets:[]};
    if(!Array.isArray(raw.objects)||raw.objects.length>500)throw Error('物件資料不正確');
    if(!Array.isArray(raw.holes||[])||(raw.holes||[]).length>s.room[0]*s.room[1])throw Error('地板資料不正確');
    for(const k of raw.holes||[]){if(typeof k!=='string'||!/^\d+,\d+$/.test(k)||s.holes.includes(k))throw Error('地板格位不正確');let [x,y]=k.split(',').map(Number);if(x>=s.room[0]||y>=s.room[1])throw Error('地板格位超出房間');s.holes.push(k)}
    for(const input of raw.objects){
      if(!input||typeof input!=='object')throw Error('物件資料不正確');
      const o={...input};
      let label=o.label;
      if(o.name==='方塊'){o.name='牆面';if(label==='方塊')label='牆面'}
      if(legacy[o.name]){label=label||o.name;if(!('color' in o))o.color=legacy[o.name];o.name='物件'}
      o.z=o.z===undefined?0:o.z;
      if(!specs[o.name]||!['x','y','z','w','d','h'].every(k=>number(o[k]))||o.x<0||o.y<0||o.z<0||o.w<=0||o.d<=0||o.h<=0)throw Error('物件尺寸或位置不正確');
      o.label=label||o.name;o.description=o.description||'';
      if(typeof o.label!=='string'||!o.label.trim()||o.label.length>30||typeof o.description!=='string')throw Error('物件名稱或說明不正確');
      if(!('color' in o))o.color=specs[o.name].color;
      if(!color(o.color))throw Error('物件顏色不正確');
      if(o.shape===undefined)o.shape='rect';
      if(!SHAPES.includes(o.shape)||(o.name!=='物件'&&o.shape!=='rect'))throw Error('物件形狀不正確');
      if(o.rot===undefined)o.rot=0;
      if(!Number.isInteger(o.rot)||o.rot<0||o.rot>3)throw Error('物件方向不正確');
      if(!turnable(o.shape))o.rot=0;
      if(!Number.isInteger(o.group)||o.group<1)delete o.group;
      if(!Number.isInteger(o.link)||o.link<1)delete o.link;
      s.objects.push(o);
    }
    s.objects=tidyLinks(split(s.objects));
    for(const o of s.objects) if(o.group) o.color=s.objects.find(p=>p.group===o.group).color;
    const reason=problem(s.objects,s.room);
    if(reason)throw Error(`配置不正確：${reason}`);
    if(!Array.isArray(raw.arrows||[])||(raw.arrows||[]).length>s.room[0]*s.room[1]+2*(s.room[0]+s.room[1])+4)throw Error('箭頭資料不正確');
    for(const input of raw.arrows||[]){
      let a={...input,label:input.label||'出口',description:input.description||''};
      if(!validArrow(s,a)||typeof a.label!=='string'||!a.label.trim()||a.label.length>30||typeof a.description!=='string'||s.arrows.some(v=>v.x===a.x&&v.y===a.y))throw Error('出口箭頭不正確');
      s.arrows.push(a);
    }
    if(Array.isArray(raw.presets)) s.presets=raw.presets.filter(validPreset).slice(0,100);
    else s.objects.forEach(o=>{s.presets=remember(s.presets,o)});
    return s;
  }
  const api={ANGLES,view,specs,dirs,floor,top,overlap,supports,dependents,tidyLinks,contains,SHAPES,shapeOf,turnable,footprint,flat,centroid,rotate,shapesOverlap,mergeable,joined,unit,doorUnit,problem,moveSet,touching,merge,split,snapOffsets,order,remember,validArrow,normalize};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  global.Room45Model=api;
})(typeof window!=='undefined'?window:globalThis);
