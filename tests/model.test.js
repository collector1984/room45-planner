'use strict';
const assert=require('node:assert/strict'),M=require('../model.js');
const box=(label,x,y,extra={})=>({name:'物件',label,description:'',color:'#b58ab6',shape:'rect',rot:0,x,y,z:0,w:2,d:1,h:1,...extra});
const wall={name:'牆面',label:'牆面',description:'',color:'#a7a7a7',shape:'rect',rot:0,x:2,y:5,z:0,w:3,d:.3,h:2.5};
const door={...wall,name:'門',label:'門',x:3,w:1,h:2.2};
const room=[12,9],ok=list=>assert.equal(M.problem(list,room),'');
const bad=list=>assert.notEqual(M.problem(list,room),'');

// doors and overlap
ok([wall,door]);bad([door]);bad([wall,{...door,x:4.5}]);bad([box('a',2,5),wall]);
bad([box('a',1,1),box('b',2,1)]);

// merging: same name, shared edge, same level
let list=M.merge([box('沙發',1,1),box('沙發',3,1),box('桌',5,1)],[1]);
assert.equal(list[0].group,list[1].group);assert(list[0].group);assert(!list[2].group);
assert(!M.merge([box('a',1,1),box('a',3,2)],[0])[0].group,'corner contact does not merge');
assert(!M.merge([box('a',1,1),box('a',3.1,1)],[0])[0].group,'a gap does not merge');
// a door spanning the seam of two merged walls is legal, but not once unmerged
const walls=M.merge([{...wall,w:1.5},{...wall,x:3.5,w:1.5}],[0]);
ok([...walls,door]);bad([...walls.map(({group,...o})=>o),door]);
// splitting parts that no longer touch
list=M.split(list.map((o,i)=>i===1?{...o,x:7,y:4}:o));assert(!list[0].group&&!list[1].group);

// stacking
const desk=box('桌',1,1,{w:3,d:2}),lamp=box('燈',2,1,{z:1,w:1,d:1}),hat=box('帽',2,1,{z:2,w:1,d:1,h:.3});
ok([desk,lamp,hat]);
bad([desk,{...lamp,x:3.5}]);bad([lamp]);bad([wall,box('a',2,5,{z:2.5,w:1,d:.3})]);
assert.deepEqual([...M.moveSet([desk,lamp,hat],[0])].sort(),[0,1,2]);
assert.deepEqual([...M.moveSet([desk,lamp,hat],[1])].sort(),[1,2]);
assert.deepEqual(M.order([hat,lamp,desk]),[2,1,0],'bottom is painted first');
// draw order: a long low object in front of a tall one at the back
assert.deepEqual(M.order([box('front',0,3,{w:8}),box('back',3,1,{w:1,h:3})]),[1,0]);
assert.deepEqual([...M.moveSet([wall,door],[0])].sort(),[0,1],'doors follow their wall');

// snapping
const s=M.snapOffsets([box('a',1,1),box('a',3.2,1.1)],[1],.3)[0];
assert(Math.abs(s.dx+.2)<1e-9&&Math.abs(s.dy+.1)<1e-9);

// shortcuts
let presets=M.remember([],box('沙發',0,0));presets=M.remember(presets,box('沙發',0,0,{w:4}));
assert.equal(presets.length,1);assert.equal(presets[0].w,4);

// old files
const old=M.normalize({room,objects:[{name:'床',x:1,y:1,w:2,d:1,h:1},{name:'床',x:3,y:1,w:2,d:1,h:1},{name:'方塊',x:1,y:4,w:2,d:1,h:1}]});
assert.deepEqual(old.objects.map(o=>[o.name,o.label,o.z,o.group]),[['物件','床',0,undefined],['物件','床',0,undefined],['牆面','牆面',0,undefined]]);
assert.deepEqual(old.presets.map(p=>p.label),['床','牆面']);
assert.equal(old.objects[0].color,'#b58ab6');
// round trip keeps groups, heights and shortcuts
const saved={room,objects:[...M.merge([box('a',1,1),box('a',3,1)],[0]),box('b',1,1,{z:1})],presets};
assert.deepEqual(M.normalize(JSON.parse(JSON.stringify(saved))).objects,saved.objects);
assert.throws(()=>M.normalize({room,objects:[box('a',1,1),box('b',1,1)]}),/重疊/);
assert.throws(()=>M.normalize({room,objects:[],arrows:[{x:4,y:0,direction:'↑'}]}),/箭頭/);

// ---- shapes ----
const semi=(label,x,y,rot,extra={})=>box(label,x,y,{shape:'semi',rot,w:rot%2?1:2,d:rot%2?2:1,...extra});
// two semicircles, flat sides together, make a circle; a gap or a wrong side does not join
let halves=M.merge([semi('圓桌',2,2,0),semi('圓桌',2,3,2)],[0]);
assert(halves[0].group&&halves[0].group===halves[1].group,'semi + semi');ok(halves);
assert(!M.merge([semi('圓桌',2,2,0),semi('圓桌',2,3.1,2)],[0])[0].group);
assert(!M.merge([semi('圓桌',2,2,0),semi('圓桌',2,3,0,{y:3})],[0])[0].group,'same direction does not join');
assert(!M.merge([semi('圓桌',2,2,2),semi('圓桌',2,3,0)],[0])[0].group,'arcs touching does not join');
assert(!M.merge([semi('圓桌',2,2,0),semi('圓桌',2.5,3,2)],[0])[0].group,'offset halves do not join');
// the arcs may not overlap the other half
bad([semi('a',2,2,0),semi('a',2,2.5,0)]);bad([semi('a',2,2,0),box('b',2.5,2.2,{w:1,d:.5})]);
// a rectangle may sit against the straight side; the dome is solid
ok([semi('桌',2,2,0),box('桌',2,3)]);
assert(M.merge([semi('桌',2,2,0),box('桌',2,3)],[0])[0].group,'semi + rect');
assert(!M.merge([semi('桌',2,2,0),box('桌',2,1)],[0])[0].group,'rect on the arc side does not join');
assert(M.merge([semi('桌',2,2,0),box('桌',1.5,3,{w:3})],[0])[0].group,'semi inside a longer edge');
assert(!M.merge([semi('桌',2,2,0),box('桌',2.5,3,{w:1.5})],[0])[0].group,'semi hanging off the edge');
assert(M.merge([semi('桌',2,2,1),box('桌',1,2,{w:1,d:2})],[0])[0].group,'sideways semi');
// circles and triangles never join, and use their bounding box
const disc=box('圓',2,2,{shape:'circle',w:2,d:2}),tri=box('三角',4,2,{shape:'rtri',w:2,d:2});
assert(!M.merge([disc,box('圓',4,2,{shape:'circle',w:2,d:2})],[0])[0].group);
bad([disc,box('x',3,3)]);ok([disc,tri]);
// nothing stands on top of a non-rectangle, but a circle can stand on a table
bad([disc,box('x',2.5,2.5,{z:1,w:1,d:1})]);
ok([box('桌',1,1,{w:3,d:3}),box('杯',2,2,{z:1,w:1,d:1,shape:'circle'})]);
// rotating swaps the box and turns the shape; circles and rectangles stay put
const turned=M.rotate(semi('a',2,2,0));
assert.deepEqual([turned.rot,turned.w,turned.d],[1,1,2]);assert.equal(M.rotate(semi('a',2,2,3)).rot,0);assert.equal(M.rotate(disc),disc);
// footprints stay inside the box and have the right size
for(const shape of ['semi','rtri','itri']) for(let rot=0;rot<4;rot++){
  const o=box('s',1,1,{shape,rot,w:rot%2?1:3,d:rot%2?3:1}),P=M.footprint(o);
  assert(P.every(([x,y])=>x>=o.x-1e-9&&x<=o.x+o.w+1e-9&&y>=o.y-1e-9&&y<=o.y+o.d+1e-9),shape+rot);
  const a=P.reduce((t,p,i)=>{const q=P[(i+1)%P.length];return t+p[0]*q[1]-q[0]*p[1]},0)/2;
  assert(a>0,'counter-clockwise');
}
const full=M.footprint(semi('a',0,0,0,{w:2,d:1})),pa=full.reduce((t,p,i)=>{const q=full[(i+1)%full.length];return t+p[0]*q[1]-q[0]*p[1]},0)/2;
assert(Math.abs(pa-Math.PI/2)<.01,'semicircle of radius 1 has area pi/2');
// save and load
const shapes={room,objects:[...halves,{...disc,x:6,y:0},{...tri,x:8,y:0},box('桌',6,6)],presets:M.remember([],semi('半圓桌',0,0,1))};
const back=M.normalize(JSON.parse(JSON.stringify(shapes)));
assert.deepEqual(back.objects,shapes.objects);assert.deepEqual(back.presets,shapes.presets);
assert.throws(()=>M.normalize({room,objects:[box('x',1,1,{shape:'star'})]}),/形狀/);
assert.throws(()=>M.normalize({room,objects:[{...wall,shape:'circle'}]}),/形狀/);
assert.throws(()=>M.normalize({room,objects:[box('x',1,1,{shape:'semi',rot:5})]}),/方向/);
// snapping brings the second half to the first and respects the flat side
const near2=M.snapOffsets([semi('o',2,2,0),semi('o',2.1,3.2,2)],[1],.3)[0];
assert(Math.abs(near2.dx+.1)<1e-9&&Math.abs(near2.dy+.2)<1e-9,'halves snap');
assert.equal(M.snapOffsets([semi('o',2,2,0),semi('o',2.1,3.2,0)],[1],.3).length,0,'no snap onto an arc');
console.log('Room45 layout rules: passed');
