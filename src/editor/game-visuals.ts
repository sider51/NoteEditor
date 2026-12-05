import type {SwapTimeline} from '../core';
export const gameVisuals={
 rail:{rgb:[.74,.77,.81],alpha:.66,glow:[.77,.80,.84,.17],width:.05},
 line:{rgb:[.94,.96,1],alpha:.85,height:.052},
 noteWidth:.75,glowWidth:1.34,glowHeight:2.55,tailWidth:.535,bodyWidth:.42,bodyAlpha:.62,heldBodyAlpha:.88,
 glow:{tap:[1,1,1,.42],trace:[.73,.73,.76,.29],swap:[1,.37,.40,.37],hold:[1,1,1,.42]},
 exchangeDuration:.30,burstDuration:.36
} as const;
export const clamp=(t:number)=>Math.max(0,Math.min(1,t));
export const smooth=(t:number)=>{t=clamp(t);return t*t*(3-2*t);};
export const exchangeEase=(t:number)=>{t=clamp(t);return t*t*(6-8*t+3*t*t);};
export function burstAt(age:number){
 const phase=clamp(age/.30),ease=1-Math.pow(1-phase,4),reflection=clamp(1-age/.28);
 return {active:age>=0&&age<.36,diameter:.20+.85*ease,fade:1-smooth((age-.025)/.295),point:Math.pow(clamp(1-age/.085),2),flash:clamp(1-age/.14),reflection,travel:3*(1-reflection*reflection),beam:clamp(1-age/.16)};
}
export function displayRails(line:SwapTimeline,toSeconds:(tick:number)=>number,seconds:number){
 const tracks=Array.from({length:6},(_,lane)=>({from:lane,to:lane,start:-Infinity,bend:0}));
 const at=(lane:number,time:number)=>{const t=tracks[lane],p=exchangeEase((time-t.start)/.3);return {slot:t.from+(t.to-t.from)*p,bend:p>=1?0:t.bend*(1-p)+Math.sign(t.to-t.from)*.15*Math.sin(p*Math.PI)};};
 for(const e of line.history.slice(1)){const time=toSeconds(e.tick);if(time>seconds)break;for(let lane=0;lane<6;lane++){const target=e.after.indexOf(lane);if(tracks[lane].to!==target){const prior=at(lane,time);tracks[lane]={from:prior.slot,to:target,start:time,bend:prior.bend};}}}
 return tracks.map((_,lane)=>at(lane,seconds));
}

export const soft=(t:number)=>{t=clamp(t);return t*t*t*(10+t*(-15+6*t));};
export const settle=(t:number)=>{t=clamp(t);return soft(t*(1.4-.4*t));};
export const windowEase=(t:number,a:number,b:number)=>soft((t-a)/(b-a));
