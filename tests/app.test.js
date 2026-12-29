'use strict';
// Real-browser interaction test. Needs Playwright: npm i playwright
const assert=require('node:assert/strict'),path=require('node:path'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch(),page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const url='file://'+path.join(__dirname,'..','index.html');
 await page.goto(url);
 const objects=()=>page.evaluate(()=>state.objects);
 const status=()=>page.textContent('#status');
 // screen position of a point given in grid coordinates
 const at=async(x,y,z=0)=>{
  await page.locator('#canvas').scrollIntoViewIfNeeded();
  return page.evaluate(([x,y,z])=>{const p=project(x,y,z),r=canvas.getBoundingClientRect();return{x:r.left+p.x*r.width/canvas.width,y:r.top+p.y*r.height/canvas.height}},[x,y,z]);
 };
 const tap=async(...g)=>{const p=await at(...g);await page.mouse.click(p.x,p.y)};
 const drag=async(from,to)=>{const p=await at(...from);await page.mouse.move(p.x,p.y);await page.mouse.down();const q=await at(...to);await page.mouse.move(q.x,q.y,{steps:12});await page.mouse.up()};
 const create=async(name,w,d,h)=>{await page.click('#place');await page.fill('#name',name);for(const [id,v] of [['w',w],['d',d],['h',h]])await page.fill('#'+id,String(v))};

 // new name becomes a shortcut; same-named neighbours snap and merge
 await create('沙發',2,1,1);await tap(2,2);await tap(4.1,2.1);
 let o=await objects();assert.equal(o.length,2);assert(o[0].group&&o[0].group===o[1].group,'merged on placement');
 assert.deepEqual(await page.locator('#presets button').allTextContents(),['沙發']);
 // merged parts drag together
 await page.click('#select');await drag([2,2,1],[2,6,1]);
 o=await objects();assert.equal(o[0].y,5.5);assert.equal(o[1].y,5.5);assert.equal(o[1].x-o[0].x,2);

 // stacking on a top face, then the stack follows the base
 await create('桌',3,2,1);await tap(7.5,2);
 await create('燈',1,1,1);await tap(7.5,2,1);
 o=await objects();assert.equal(o.length,4);assert.equal(o[3].z,1);
 await page.click('#select');await drag([8.7,2.8,1],[9.7,3.8,1]);
 o=await objects();assert.deepEqual([o[2].x,o[2].y,o[3].x,o[3].y,o[3].z],[7,2,8,2.5,1]);
 // changing the colour of one part recolours the whole joined object
 await page.locator('#items button').nth(0).click();await page.$eval('#object-color',e=>{e.value='#00aa44';e.dispatchEvent(new Event('change'))});
 o=await objects();assert.deepEqual([o[0].color,o[1].color],['#00aa44','#00aa44']);assert.notEqual(o[2].color,'#00aa44');
 // base with something on it cannot be deleted
 await tap(9.7,3.8,1);await page.click('#delete');assert.match(await status(),/失去支撐/);assert.equal((await objects()).length,4);
 // changing base height moves the rider
 await page.fill('#eh','1.5');await page.click('#resize');
 o=await objects();assert.equal(o[2].h,1.5);assert.equal(o[3].z,1.5);
 // shrinking the base too far is refused
 await page.fill('#ew','0.5');await page.click('#resize');assert.match(await status(),/無法修改/);assert.equal((await objects())[2].w,3);
 // a stacked object can be dragged down to the floor
 await drag([8.5,3,2.5],[3,3,1]);
 o=await objects();assert.equal(o[3].z,0,'lamp back on floor');

 // resize one merged part so it detaches; unmerge button
 await page.locator('#items button').nth(0).click();
 assert.equal(await page.isDisabled('#unmerge'),false);
 await page.fill('#ew','1');await page.click('#resize');
 o=await objects();assert(!o[0].group&&!o[1].group,'split after shrinking');
 await page.fill('#ew','2');await page.click('#resize');
 o=await objects();assert(o[0].group,'touching again merges');
 await page.click('#unmerge');o=await objects();assert(!o[0].group&&!o[1].group);
 // a plain tap must not merge them again
 await page.click('#select');await tap(1.5,6,1);assert(!(await objects())[0].group);

 // shortcut restores size and colour; it can be removed
 await create('x',9,9,9);await page.click('#presets button:text-is("桌")');
 assert.deepEqual(await page.evaluate(()=>[el('name').value,el('w').value,el('d').value,el('h').value]),['桌','3','2','1.5']);
 await page.click('#manage');await page.click('#presets button:text-is("✕ 燈")');await page.click('#manage');
 assert.deepEqual(await page.locator('#presets button').allTextContents(),['沙發','桌']);

 // walls and doors, exits
 await page.click('#palette button[data-kind="牆面"]');await tap(10,7);
 await page.click('#palette button[data-kind="門"]');await tap(10,7,2.5);
 o=await objects();assert.equal(o.at(-1).name,'門');
 await page.click('#arrows button[data-direction="→"]');await tap(11.5,4.5);
 assert.equal(await page.evaluate(()=>state.arrows.length),1);

 // shapes: two half circles snap into a circle, rotation, stacking limits
 const shapeBtn=name=>page.click(`#shapes button[data-shape="${name}"]`);
 await page.click('#palette button[data-kind="物件"]');await shapeBtn('semi');await create('圓桌',2,1,1);
 assert.equal(await page.textContent('#rotlabel'),'弧朝右上');
 await tap(5.5,0.8);await page.click('#newrotate');await page.click('#newrotate');
 assert.equal(await page.textContent('#rotlabel'),'弧朝左下');
 await tap(5.5,2.0);
 o=(await objects()).filter(v=>v.label==='圓桌');
 assert.equal(o.length,2);assert.deepEqual(o.map(v=>[v.shape,v.rot]),[['semi',0],['semi',2]]);
 assert(o[0].group&&o[0].group===o[1].group,'two halves merged into one circle');
 assert.equal(o[1].y-o[0].y,1,'snapped flat side to flat side');
 // rotate the second half: it detaches; a full turn joins it again
 await page.locator('#items button').filter({hasText:'圓桌'}).nth(1).click();
 await page.click('#rotate');o=(await objects()).filter(v=>v.label==='圓桌');
 assert.equal(o[1].rot,3);assert.equal(o[1].w,1);assert(!o[0].group&&!o[1].group,'detached after turning');
 for(let n=0;n<3;n++)await page.click('#rotate');
 o=(await objects()).filter(v=>v.label==='圓桌');assert.equal(o[1].rot,2);assert(o[0].group&&o[0].group===o[1].group,'joined again');
 // a circle may stand on a table, and a box on the circle
 await shapeBtn('circle');await create('杯2',1,1,.5);await tap(8.5,3,1.5);
 o=await objects();assert.equal(o.at(-1).shape,'circle');assert.equal(o.at(-1).z,1.5);
 assert.equal(await page.isDisabled('#rotate'),true,'circles have no direction');
 await shapeBtn('rect');await create('箱2',1,1,1);const count=o.length;await tap(8.5,3,2);
 o=await objects();assert.equal(o.length,count+1);assert.equal(o.at(-1).z,2,'a box stands on the circle');
 // a shortcut remembers the shape and direction
 await page.click('#manage');await page.click('#manage');
 await page.click('#presets button:text-is("圓桌")');
 assert.equal(await page.textContent('#rotlabel'),'弧朝左下');
 // a rectangle cannot be turned into a shape other than rectangle for walls and doors
 await page.click('#palette button[data-kind="牆面"]');assert.equal(await page.isVisible('#shapes'),false);

 // reload keeps everything; PNG downloads
 const before=await page.evaluate(()=>JSON.stringify(state));
 await page.reload();assert.equal(await page.evaluate(()=>JSON.stringify(state)),before);
 const [file]=await Promise.all([page.waitForEvent('download'),page.click('#png')]);
 assert.equal(file.suggestedFilename(),'room45-a1111.png');
 // data saved by v0.8 is picked up and the old copy is left untouched
 const v3=JSON.stringify({room:[12,9],objects:[{name:'櫃',label:'櫃',description:'',color:'#7298a9',x:1,y:1,w:2,d:1,h:2}],holes:[],arrows:[]});
 await page.evaluate(v=>{localStorage.clear();localStorage.setItem('room45-v3',v)},v3);await page.reload();
 assert.deepEqual(await page.locator('#presets button').allTextContents(),['櫃']);
 assert.equal(await page.evaluate(()=>localStorage.getItem('room45-v3')),v3);
 // ---- a table: thin legs, a big top, assembled and moved as one ----
 const t=await browser.newPage({viewport:{width:1280,height:900}});t.on('pageerror',e=>errors.push(e.message));
 await t.goto(url);
 await t.evaluate(()=>{const b=(label,x,y,w,d,h,z,extra={})=>({name:'物件',label,description:'',color:'#aa784f',shape:'rect',rot:0,x,y,z,w,d,h,...extra});
  state=Room45Model.normalize({room:[12,9],holes:[],arrows:[],objects:[b('腳',2,2,.2,.2,.8,0),b('腳',5.8,2,.2,.2,.8,0),b('腳',2,4.8,.2,.2,.8,0),b('腳',5.8,4.8,.2,.2,.8,0),b('桌面',1.5,1.5,5,4,.1,.8),b('杯',3,3,.5,.5,.3,.9,{shape:'circle'})]});render()});
 const tobj=()=>t.evaluate(()=>state.objects),tstatus=()=>t.textContent('#status');
 const tat=async(x,y,z=0)=>{await t.locator('#canvas').scrollIntoViewIfNeeded();return t.evaluate(([x,y,z])=>{const p=project(x,y,z),r=canvas.getBoundingClientRect();return{x:r.left+p.x*r.width/canvas.width,y:r.top+p.y*r.height/canvas.height}},[x,y,z])};
 const tdrag=async(from,to)=>{const p=await tat(...from);await t.mouse.move(p.x,p.y);await t.mouse.down();const q=await tat(...to);await t.mouse.move(q.x,q.y,{steps:12});await t.mouse.up()};
 const item=n=>t.locator('#items button').nth(n);
 await t.click('#select');
 // moving the top alone leaves the legs and takes the cup along
 await tdrag([3.5,2.2,.9],[5.5,2.2,.9]);
 let q=await tobj();assert.equal(q[0].x,2);assert.equal(q[3].x,5.8);assert.equal(q[4].x,3.5);assert.equal(q[5].x,5,'cup travels with the top');
 await tdrag([5.5,2.2,.9],[3.5,2.2,.9]);q=await tobj();assert.equal(q[4].x,1.5);
 // assemble legs and top
 await item(0).click();await t.click('#pick');for(const n of [1,2,3,4])await item(n).click();
 assert.match(await tstatus(),/已加選 5 件/);await t.click('#assemble');
 q=await tobj();assert(q.slice(0,5).every(o=>o.link===1)&&!q[5].link,'five tied together, the cup rests on them');
 // one drag moves the whole table with the cup
 await item(4).click();await tdrag([3.5,2.2,.9],[3.5,4.2,.9]);
 q=await tobj();assert.deepEqual(q.map(o=>o.y),[4,4,6.8,6.8,3.5,5],'table and cup moved together');
 // the top cannot be lifted off its legs by typing a height
 await item(4).click();await t.fill('#ez','1.2');await t.click('#resize');assert.match(await tstatus(),/沒有支撐/);assert.equal((await tobj())[4].z,.8);
 // legs can be removed one by one until the last one is holding the top
 for(let n=0;n<3;n++){await item(0).click();await t.click('#delete');}
 q=await tobj();assert.equal(q.length,3);assert.equal(q.filter(o=>o.label==='腳').length,1);
 await item(0).click();await t.click('#delete');assert.match(await tstatus(),/失去支撐/);assert.equal((await tobj()).length,3);
 // taking the assembly apart
 await item(1).click();await t.click('#disassemble');assert((await tobj()).every(o=>!o.link));
 await t.close();
 // ---- 30° / 45° view and the clean 1600x900 export with its projection data ----
 const c=await browser.newPage({viewport:{width:1280,height:900}});c.on('pageerror',e=>errors.push(e.message));
 await c.goto(url);
 await c.evaluate(()=>{state=Room45Model.normalize({room:[6,5],holes:['5,0'],arrows:[],objects:[{name:'物件',label:'箱',description:'',color:'#336699',shape:'rect',rot:0,x:1,y:1,z:0,w:2,d:1,h:1.5}]});render()});
 const fs=require('fs'),pixel=async(png,x,y)=>c.evaluate(async([b64,x,y])=>{const img=new Image();img.src='data:image/png;base64,'+b64;await img.decode();const k=document.createElement('canvas');k.width=img.width;k.height=img.height;const g=k.getContext('2d');g.drawImage(img,0,0);return[img.width,img.height,...g.getImageData(Math.round(x),Math.round(y),1,1).data]},[png.toString('base64'),x,y]);
 const cells={};
 for(const angle of [45,30]){
  await c.click(`#angle${angle}`);assert.equal(await c.evaluate(()=>state.angle),angle);
  assert.match(await c.textContent('#view-note'),/45°/);
  // tapping the top of the box still finds it under the new camera
  await c.click('#select');
  await c.locator('#canvas').scrollIntoViewIfNeeded();
  const at2=await c.evaluate(()=>{const p=project(2,1.5,1.5),r=canvas.getBoundingClientRect();return{x:r.left+p.x*r.width/canvas.width,y:r.top+p.y*r.height/canvas.height}});
  await c.evaluate(()=>{selected=null});await c.mouse.click(at2.x,at2.y);
  assert.equal(await c.evaluate(()=>selected&&selected.index),0,`box found at ${angle}°`);
  const downloads=[];c.on('download',d=>downloads.push(d));
  await c.click('#clean');await c.waitForTimeout(1500);
  assert.equal(downloads.length,2,'png and json');
  const png=downloads.find(d=>d.suggestedFilename().endsWith('.png')),js=downloads.find(d=>d.suggestedFilename().endsWith('.json'));
  const data=JSON.parse(fs.readFileSync(await js.path(),'utf8')),pj=data.projection,id=data.exportId;
  assert.equal(png.suggestedFilename(),`room45-clean-${id}.png`);assert.equal(js.suggestedFilename(),`room45-clean-${id}.json`);assert.equal(data.pngFile,png.suggestedFilename());
  assert.equal(pj.pitch,angle);assert.equal(data.angle,angle);
  assert(Math.abs(pj.cellWidthPx-64)<1e-6,'64 px per cell at both angles');assert.equal(pj.exportScale,1);
  const buf=fs.readFileSync(await png.path()),at3=(x,y,z=0)=>[pj.origin.x+x*pj.axisX[0]+y*pj.axisY[0]+z*pj.axisZ[0],pj.origin.y+x*pj.axisX[1]+y*pj.axisY[1]+z*pj.axisZ[1]];
  const floorPx=await pixel(buf,...at3(4.5,3.5));assert.deepEqual(floorPx.slice(0,2),[1600,900]);assert.equal(floorPx[5],255,'floor cell centre is painted');
  assert.equal((await pixel(buf,...at3(5.5,0.5)))[5],0,'removed floor cell stays transparent');
  assert.equal((await pixel(buf,...at3(2,1.5,1.5)))[5],255,'box top is where the projection says');
  assert.equal((await pixel(buf,5,5))[5],0,'margin is transparent');
  assert(pj.crop.x>0&&pj.crop.x+pj.crop.width<1600&&pj.crop.y>0&&pj.crop.y+pj.crop.height<900,'crop box inside the canvas');
  cells[angle]=pj;
  c.removeAllListeners('download');
 }
 assert(Math.abs(cells[30].axisZ[1]/cells[30].cellWidthPx+Math.sqrt(.75)/(2*Math.SQRT1_2))<1e-9);
 assert(Math.abs(cells[45].axisZ[1]/cells[45].cellWidthPx+.5)<1e-9);
 assert(Math.abs(cells[30].cellHeightPx*2-cells[30].cellWidthPx)<1e-6,'30° floor cells are exactly 2:1');
 // the angle is saved with the layout
 assert.equal(await c.evaluate(()=>JSON.parse(localStorage.getItem('room45-v4')).angle),30);
 await c.close();
 assert.deepEqual(errors,[]);
 await browser.close();
 console.log('Room45 web interactions: passed');
})().catch(e=>{console.error(e);process.exit(1)});
