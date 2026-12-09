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
 // base with something on it cannot be deleted
 await tap(9.7,3.8,1);await page.click('#delete');assert.match(await status(),/上面還有物件/);assert.equal((await objects()).length,4);
 // changing base height moves the rider
 await page.fill('#eh','1.5');await page.click('#resize');
 o=await objects();assert.equal(o[2].h,1.5);assert.equal(o[3].z,1.5);
 // shrinking the base too far is refused
 await page.fill('#ew','0.5');await page.click('#resize');assert.match(await status(),/無法修改尺寸/);assert.equal((await objects())[2].w,3);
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
 // a circle may stand on a table, but nothing stands on the circle
 await shapeBtn('circle');await create('杯2',1,1,.5);await tap(8.5,3,1.5);
 o=await objects();assert.equal(o.at(-1).shape,'circle');assert.equal(o.at(-1).z,1.5);
 assert.equal(await page.isDisabled('#rotate'),true,'circles have no direction');
 await shapeBtn('rect');await create('箱2',1,1,1);const count=o.length;await tap(8.5,3,2);
 assert.match(await status(),/只有矩形/);assert.equal((await objects()).length,count);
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
 assert.deepEqual(errors,[]);
 await browser.close();
 console.log('Room45 web interactions: passed');
})().catch(e=>{console.error(e);process.exit(1)});
