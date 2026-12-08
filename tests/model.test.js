'use strict';
const assert=require('node:assert/strict'),M=require('../model.js');
const box=(label,x,y,extra={})=>({name:'物件',label,description:'',color:'#b58ab6',x,y,z:0,w:2,d:1,h:1,...extra});
const wall={name:'牆面',label:'牆面',description:'',color:'#a7a7a7',x:2,y:5,z:0,w:3,d:.3,h:2.5};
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
console.log('Room45 layout rules: passed');
