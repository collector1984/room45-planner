/* Room45 layout rules. Also runnable by Node for checks. */
(function (global) {
  'use strict';
  const specs = {
    '床': {color:'#b58ab6',w:3,d:2,h:1}, '桌': {color:'#aa784f',w:2,d:1,h:1.3},
    '櫃': {color:'#7298a9',w:2,d:1,h:2}, '門': {color:'#b69b63',w:1,d:.3,h:2.2},
    '人物': {color:'#6b9b86',w:1,d:1,h:2.5}, '牆面': {color:'#a7a7a7',w:3,d:.3,h:2.5}
  };
  const dirs = {'↑':[0,-1],'→':[1,0],'↓':[0,1],'←':[-1,0]};
  const number = n => typeof n==='number' && Number.isFinite(n);
  const floor = (s,x,y) => x>=0&&y>=0&&x<s.room[0]&&y<s.room[1]&&!s.holes.includes(`${x},${y}`);
  const overlap = (a,b) => a.x<b.x+b.w-1e-8&&b.x<a.x+a.w-1e-8&&a.y<b.y+b.d-1e-8&&b.y<a.y+a.d-1e-8;
  function allowed(a,b){
    if(!((a.name==='門'&&b.name==='牆面')||(b.name==='門'&&a.name==='牆面')))return false;
    const door=a.name==='門'?a:b,wall=a.name==='牆面'?a:b;
    return door.x>=wall.x-1e-8&&door.y>=wall.y-1e-8&&door.x+door.w<=wall.x+wall.w+1e-8&&door.y+door.d<=wall.y+wall.d+1e-8;
  }
  function canPlace(o,objects,ignore=-1){
    if(objects.some((p,i)=>i!==ignore&&overlap(o,p)&&!allowed(o,p)))return false;
    return o.name!=='門'||objects.some((p,i)=>i!==ignore&&p.name==='牆面'&&allowed(o,p));
  }
  const layer=o=>o.name==='門'?2:o.name==='牆面'?1:0;
  function order(objects){return objects.map((_,i)=>i).sort((a,b)=>layer(objects[a])-layer(objects[b])||objects[a].x+objects[a].y+objects[a].w+objects[a].d-(objects[b].x+objects[b].y+objects[b].w+objects[b].d)||a-b)}
  function validArrow(s,a){
    if(!a||!Number.isInteger(a.x)||!Number.isInteger(a.y)||!dirs[a.direction])return false;
    let [x,y]=[a.x,a.y],[dx,dy]=dirs[a.direction];
    return x>=-1&&y>=-1&&x<=s.room[0]&&y<=s.room[1]&&!floor(s,x,y)&&floor(s,x-dx,y-dy);
  }
  function normalize(raw){
    if(!raw||!Array.isArray(raw.room)||raw.room.length!==2||!raw.room.every(n=>Number.isInteger(n)&&n>=2&&n<=24))throw Error('房間須為 2–24 整格');
    const s={room:[...raw.room],objects:[],holes:[],arrows:[]};
    if(!Array.isArray(raw.objects)||raw.objects.length>500)throw Error('物件資料不正確');
    if(!Array.isArray(raw.holes||[])||(raw.holes||[]).length>s.room[0]*s.room[1])throw Error('地板資料不正確');
    for(const k of raw.holes||[]){if(typeof k!=='string'||!/^\d+,\d+$/.test(k)||s.holes.includes(k))throw Error('地板格位不正確');let [x,y]=k.split(',').map(Number);if(x>=s.room[0]||y>=s.room[1])throw Error('地板格位超出房間');s.holes.push(k)}
    for(const input of raw.objects){
      if(!input||typeof input!=='object')throw Error('物件資料不正確');
      const o={...input,name:input.name==='方塊'?'牆面':input.name};
      if(!specs[o.name]||!['x','y','w','d','h'].every(k=>number(o[k]))||o.x<0||o.y<0||o.w<=0||o.d<=0||o.h<=0||o.x+o.w>s.room[0]+1e-8||o.y+o.d>s.room[1]+1e-8)throw Error('物件尺寸或位置不正確');
      o.label=o.label==='方塊'?'牆面':(o.label||o.name);o.description=o.description||'';
      if(typeof o.label!=='string'||!o.label.trim()||o.label.length>30||typeof o.description!=='string')throw Error('物件名稱或說明不正確');
      if (!('color' in o)) o.color = specs[o.name].color;
      if (typeof o.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(o.color) || o.color.length !== 7) {
        throw Error('物件顏色不正確');
      }
      s.objects.push(o);
    }
    if(s.objects.some((o,i)=>!canPlace(o,s.objects,i)))throw Error('配置含重疊物件，或門沒有完整放在牆面上');
    if(!Array.isArray(raw.arrows||[])||(raw.arrows||[]).length>s.room[0]*s.room[1]+2*(s.room[0]+s.room[1])+4)throw Error('箭頭資料不正確');
    for(const input of raw.arrows||[]){
      let a={...input,label:input.label||'出口',description:input.description||''};
      if(!validArrow(s,a)||typeof a.label!=='string'||!a.label.trim()||a.label.length>30||typeof a.description!=='string'||s.arrows.some(v=>v.x===a.x&&v.y===a.y))throw Error('出口箭頭不正確');
      s.arrows.push(a);
    }
    return s;
  }
  const api={specs,dirs,floor,overlap,allowed,canPlace,layer,order,validArrow,normalize};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  global.Room45Model=api;
})(typeof window!=='undefined'?window:globalThis);
