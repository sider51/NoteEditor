import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {editorGeometry:geometry}=require('../.test-dist/editor/geometry');
const {compileChart}=require('../.test-dist/core');
// Select through the actual canvas now that M3 deliberately removes the note list.
export async function selectCanvasNote(b,id,chart){
 const note=compileChart(chart).notes.find(n=>n.id===id);if(!note)throw new Error('Missing test note '+id);
 await b.click('#properties-tab');await b.click('[data-tool="select"]');
 await b.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
 await b.until('(()=>{const c=document.querySelector("canvas");return c&&Number.isFinite(Number(c.dataset.scale))&&Number(c.dataset.scale)>0&&Number.isFinite(Number(c.dataset.bottomTick));})()');
 const targetBottom=await b.evaluate('(()=>{const c=document.querySelector("canvas"),r=c.getBoundingClientRect(),s=Number(c.dataset.scale),target=Math.max(-960,'+note.tick+'-(r.height-32)/(2*s));c.dispatchEvent(new WheelEvent("wheel",{deltaY:(Number(c.dataset.bottomTick)-target)*s,clientX:r.x+r.width/2,clientY:r.y+r.height/2,bubbles:true,cancelable:true}));return target;})()');
 await b.until('Math.abs(Number(document.querySelector("canvas").dataset.bottomTick)-('+JSON.stringify(targetBottom)+'))<.00001');
 const view=await b.evaluate('(()=>{const c=document.querySelector("canvas"),r=c.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,scale:Number(c.dataset.scale),bottomTick:Number(c.dataset.bottomTick)};})()');
 const g=geometry(view),x=view.x+g.x(note.targetSlot),y=view.y+g.y(note.tick);
 await b.pointer('down',x,y);await b.pointer('up',x,y);await b.wait(50);
 const snap=await b.evaluate('document.querySelector("#snap").value');await b.set('#snap',1);
 await b.pointer('down',view.x+20,y);await b.pointer('up',view.x+20,y);await b.set('#snap',snap);
 await b.until('!!document.querySelector("#note-tick")||!!document.querySelector("#swap-tick")');
}

// R1 paste intentionally remains floating until this real grid click.
export async function placeFloating(b,slot,tick){
 const bottom=await b.evaluate('(()=>{const c=document.querySelector("canvas"),r=c.getBoundingClientRect(),s=Number(c.dataset.scale),bottom='+tick+'-(r.height-32)*.55/s;c.dispatchEvent(new WheelEvent("wheel",{deltaY:(Number(c.dataset.bottomTick)-bottom)*s,clientX:r.x+r.width/2,clientY:r.y+r.height/2,bubbles:true,cancelable:true}));return Math.max(-960,bottom);})()');
 await b.until('Math.abs(Number(document.querySelector("canvas").dataset.bottomTick)-('+bottom+'))<.00001');
 const v=await b.evaluate('(()=>{const c=document.querySelector("canvas"),r=c.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,scale:Number(c.dataset.scale),bottomTick:Number(c.dataset.bottomTick)};})()'),g=geometry(v),x=v.x+g.x(slot),y=v.y+g.y(tick);
 await b.pointer('move',x,y);await b.pointer('down',x,y);await b.pointer('up',x,y);
 await b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
}
