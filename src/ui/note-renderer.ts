import type {NoteKind} from '../core';
import {gameVisuals as style,burstAt,clamp,smooth} from '../editor/game-visuals';
type C=CanvasRenderingContext2D;
type Art='tap'|'trace'|'swap'|'long_tail';
const names:Art[]=['tap','trace','swap','long_tail'];
/** Canvas counterpart of PrototypeView + LuminousNote. Owns its raster caches. */
export class NoteRenderer {
 private images=new Map<Art,HTMLImageElement>();
 private glows=new Map<string,HTMLCanvasElement>();
 ready=false;error='';private disposed=false;
 constructor(onready:()=>void){
  void Promise.all(names.map(name=>new Promise<void>(resolve=>{const image=new Image();image.onload=()=>{if(!this.disposed)this.images.set(name,image);resolve();};image.onerror=()=>{this.error='ノーツ画像を読み込めません: '+name;resolve();};image.src=import.meta.env.BASE_URL+'game-notes/'+name+'.png';}))).then(()=>{if(!this.disposed){this.ready=!this.error;onready();}});
 }
 glow(c:C,x:number,y:number,w:number,h:number,rgb:readonly number[],alpha:number){
  if(!(w>0&&h>0&&alpha>0))return;const key=rgb.join(',');
  let image=this.glows.get(key);
  if(!image){image=document.createElement('canvas');image.width=image.height=32;const ctx=image.getContext('2d')!,data=ctx.createImageData(32,32);
   for(let gy=0;gy<32;gy++)for(let gx=0;gx<32;gx++){const r=Math.hypot((gx+.5)/32-.5,(gy+.5)/32-.5),i=(gy*32+gx)*4;data.data[i]=rgb[0]*255;data.data[i+1]=rgb[1]*255;data.data[i+2]=rgb[2]*255;data.data[i+3]=Math.pow(clamp(1-r*2),3)*255;}
   ctx.putImageData(data,0,0);this.glows.set(key,image);
  }c.save();c.globalAlpha*=clamp(alpha);c.drawImage(image,x-w/2,y-h/2,w,h);c.restore();
 }
 note(c:C,kind:NoteKind|'tail',x:number,y:number,width:number,alpha=1,gap=Infinity){
  const name=kind==='hold'?'tap':kind==='tail'?'long_tail':kind,image=this.images.get(name);
  if(!image)return {width,height:width/4};
  const ratio=image.naturalHeight/image.naturalWidth;
  if(Number.isFinite(gap))width=Math.min(width,Math.max(1,gap*.60)/ratio);
  const height=width*ratio,light=kind==='tail'?[1,1,1,.27]:style.glow[kind];
  this.glow(c,x,y,width*(kind==='tail'?1.2:1.34),Math.min(height*(kind==='tail'?2.7:2.55),Math.max(height,gap*.85)),light,light[3]*alpha);
  c.save();c.globalAlpha*=alpha;c.drawImage(image,x-width/2,y-height/2,width,height);c.restore();return {width,height};
 }
 ribbon(c:C,x:number,y:number,tx:number,ty:number,spacing:number,active=false,alpha=1){
  const w=spacing*.42,h=Math.hypot(tx-x,ty-y);if(h<.1)return;
  c.save();c.translate((x+tx)/2,(y+ty)/2);c.rotate(-Math.atan2(tx-x,ty-y));
  const a=(active?.88:.62)*alpha;
  c.fillStyle='rgba(255,255,255,'+a*.24+')';c.fillRect(-w*.47,-h/2,w*.94,h);
  c.strokeStyle='rgba(255,255,255,'+a*.92+')';c.lineWidth=Math.max(.7,w*.025);c.beginPath();for(const edge of [-.47,.47]){c.moveTo(edge*w,-h/2);c.lineTo(edge*w,h/2);}c.stroke();c.restore();
 }
 rail(c:C,x:number,bottom:number,top:number,spacing:number,alpha=1){
  const height=bottom-top;if(height<=0)return;
  this.glow(c,x,(top+bottom)/2,spacing*.13,height*1.3,[.77,.80,.84],.17*alpha);
  let texture=this.glows.get('rail-shader');
  if(!texture){texture=document.createElement('canvas');texture.width=64;texture.height=128;const ctx=texture.getContext('2d')!,data=ctx.createImageData(64,128);
   for(let y=0;y<128;y++)for(let xx=0;xx<64;xx++){const px=((xx+.5)/64-.5)*2,py=((y+.5)/128-.5)*2,core=Math.exp(-px*px*18),fade=1-smooth((Math.abs(py)-.55)/.45),i=(y*64+xx)*4;data.data[i]=(.74+.26*core*.25)*255;data.data[i+1]=(.77+.23*core*.25)*255;data.data[i+2]=(.81+.19*core*.25)*255;data.data[i+3]=.66*core*(.25+.75*fade)*255;}
   ctx.putImageData(data,0,0);this.glows.set('rail-shader',texture);
  }
  const width=spacing*.05;c.save();c.globalAlpha*=alpha;c.drawImage(texture,x-width/2,top,width,height);c.restore();
 }
 hex(c:C,x:number,y:number,diameter:number,rotation=0,alpha=1,stroke=1){
  if(alpha<=0)return;c.save();c.translate(x,y);c.rotate(rotation*Math.PI/180);c.strokeStyle='rgba(255,255,255,'+clamp(alpha)+')';c.lineWidth=stroke;c.lineJoin='round';c.beginPath();
  for(let i=0;i<6;i++){const a=i*Math.PI/3,px=Math.cos(a)*diameter/2,py=Math.sin(a)*diameter/2;i?c.lineTo(px,py):c.moveTo(px,py);}c.closePath();c.stroke();c.restore();
 }
 burst(c:C,x:number,line:number,spacing:number,age:number,seed:number){
  const b=burstAt(age);if(!b.active)return;
  this.hex(c,x,line,spacing*b.diameter,0,b.fade*.9,Math.max(.7,spacing*.012));
  this.glow(c,x,line,spacing*.64,spacing*.43,[1,1,1],b.flash*.95);
  c.fillStyle='rgba(255,255,255,'+b.point+')';c.fillRect(x-spacing*.2,line-spacing*.04,spacing*.4,spacing*.08);
  const beamWidth=spacing*(.3+1.1*(1-Math.pow(1-clamp(age/.16),3)));
  this.glow(c,x,line,beamWidth,spacing*.045,[1,1,1],b.beam);
  if(b.reflection>0){const length=Math.min(spacing*.65,spacing*b.travel+spacing*.015);this.glow(c,x,line-spacing*b.travel+length/2,spacing*.065,length,[1,1,1],b.reflection*.32);}
  if(age<.24){const u=age/.24,alpha=u<.3?.95-(.25*u/.3):.7*(1-(u-.3)/.7);
   for(let i=0;i<5;i++){const r=seed*17.13+i*2.399,angle=r%(Math.PI*2),speed=4+((seed*31+i*7)%30)/10,travel=spacing*speed*.24*(u-u*u+u*u*u/3),size=spacing*(.05+((seed+i*3)%7)*.005);c.save();c.translate(x+Math.cos(angle)*travel,line+Math.sin(angle)*travel);c.rotate(r);c.strokeStyle='rgba(255,255,255,'+alpha+')';c.lineWidth=Math.max(.6,size*.15);c.beginPath();c.moveTo(0,-size/2);c.lineTo(size*.43,size/2);c.lineTo(-size*.43,size/2);c.closePath();c.stroke();c.restore();}
  }
 }
 hold(c:C,x:number,line:number,spacing:number,elapsed:number,top:number,bottom:number){
  const g=c.createLinearGradient(x-spacing*.05,0,x+spacing*.05,0);g.addColorStop(0,'rgba(255,255,255,0)');g.addColorStop(.5,'rgba(255,255,255,.065)');g.addColorStop(1,'rgba(255,255,255,0)');c.fillStyle=g;c.fillRect(x-spacing*.05,top,spacing*.1,bottom-top);
  this.glow(c,x,line,spacing*.32,spacing*.23,[1,1,1],.18);
  const opacity=smooth(elapsed/.09);this.hex(c,x,line,spacing*.52,elapsed*24,.44*opacity,Math.max(.6,spacing*.006));this.hex(c,x,line,spacing*.36,30-elapsed*30,.32*opacity,Math.max(.6,spacing*.006));
 }
 dispose(){this.disposed=true;this.images.clear();for(const image of this.glows.values())image.width=image.height=0;this.glows.clear();}
}
