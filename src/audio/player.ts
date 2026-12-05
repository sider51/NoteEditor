import {ChartTimeline,clickPlaybackTime,clickWindow,validCalibration,type Chart} from '../core';
export interface Waveform {peaks:Float32Array;binsPerSecond:number}
export class AudioPlayer {
 context?:AudioContext;
 buffer?:AudioBuffer;
 waveform?:Waveform;
 name='';
 private source?:AudioBufferSourceNode;
 private musicGain?:GainNode;
 private anchorPosition=0;
 private anchorTime=0;
 private timer?:ReturnType<typeof setInterval>;
 private clicks=new Set<OscillatorNode>();
 private scheduledUntil=0;
 private tickTimes:number[]=[];
 private timeline?:ChartTimeline;
 private offset=0;
 private speed=1;
 private calibration=0;
 setCalibration(ms:number){if(!validCalibration(ms))throw new RangeError('発音補正は±1000msで指定してください。');this.calibration=ms;this.clearClicks();this.scheduledUntil=-Infinity;if(this.playing){this.timer=setInterval(()=>this.scheduleTicks(),25);this.scheduleTicks();}}
 playing=false;
 beatTick=false;
 noteTick=false;
 get duration(){return this.buffer?.duration??0;}
 get rate(){return this.speed;}
 get position(){return this.playing&&this.context?Math.min(this.duration,this.anchorPosition+(this.context.currentTime-this.anchorTime)*this.speed):this.anchorPosition;}
 private async ensure(){if(!this.context){this.context=new AudioContext({latencyHint:'interactive'});this.musicGain=this.context.createGain();this.musicGain.gain.value=.8;this.musicGain.connect(this.context.destination);}if(this.context.state!=='running')await this.context.resume();return this.context;}
 async load(file:Blob,name:string){
  const context=await this.ensure(),buffer=await context.decodeAudioData(await file.arrayBuffer());
  this.pause();this.buffer=buffer;this.name=name;this.anchorPosition=0;
  const binsPerSecond=200,peaks=new Float32Array(Math.ceil(buffer.duration*binsPerSecond));
  for(let channel=0;channel<buffer.numberOfChannels;channel++){
   const data=buffer.getChannelData(channel);
   for(let bin=0;bin<peaks.length;bin++){
    const from=Math.floor(bin*buffer.sampleRate/binsPerSecond),to=Math.min(data.length,Math.floor((bin+1)*buffer.sampleRate/binsPerSecond));
    let peak=peaks[bin];for(let i=from;i<to;i++)peak=Math.max(peak,Math.abs(data[i]));peaks[bin]=peak;
   }
  }
  this.waveform={peaks,binsPerSecond};
 }
 async play(){
  if(!this.buffer)throw new Error('先に音声ファイルを開いてください。');
  const context=await this.ensure();if(this.playing)return;
  if(this.anchorPosition>=this.duration)this.anchorPosition=0;
  const source=context.createBufferSource();source.buffer=this.buffer;source.playbackRate.value=this.speed;source.connect(this.musicGain!);
  const startedAt=context.currentTime,sourceWhen=startedAt+Math.max(0,-this.anchorPosition)/this.speed;
  if(!Number.isFinite(sourceWhen)){source.disconnect();throw new Error('再生開始時刻が範囲外です。');}
  this.source=source;this.anchorTime=startedAt;this.playing=true;this.scheduledUntil=-Infinity;
  source.onended=()=>{if(this.source!==source)return;this.anchorPosition=this.duration;this.playing=false;this.source=undefined;source.disconnect();if(this.timer)clearInterval(this.timer);this.timer=undefined;};
  source.start(sourceWhen,Math.max(0,this.anchorPosition));this.timer=setInterval(()=>this.scheduleTicks(),25);this.scheduleTicks();
 }
 pause(){const position=this.position;this.playing=false;this.anchorPosition=position;const source=this.source;this.source=undefined;if(source){source.onended=null;try{source.stop();}catch{}source.disconnect();}this.clearClicks();}
 stop(){this.pause();this.anchorPosition=0;}
 async seek(position:number,allowLeadIn=false){if(!Number.isFinite(position))throw new Error('シーク位置は有限数で指定してください。');const active=this.playing;this.pause();this.anchorPosition=allowLeadIn?Math.min(this.duration,position):Math.max(0,Math.min(this.duration,position));if(active)await this.play();}
 async setRate(rate:number){if(!Number.isFinite(rate)||rate<.25||rate>1)throw new Error('速度は25〜100%で指定してください。');const active=this.playing;this.pause();this.speed=rate;if(active)await this.play();}
 configure(chart:Chart){
  this.timeline=new ChartTimeline(chart.bpms,chart.scrolls);this.offset=chart.audioOffsetMs??0;
  this.tickTimes=[...new Set(chart.notes.map(n=>this.timeline!.audioTimeForTick(n.tick,this.offset)))].sort((a,b)=>a-b);
  this.clearClicks();this.scheduledUntil=-Infinity;
  if(this.playing){this.timer=setInterval(()=>this.scheduleTicks(),25);this.scheduleTicks();}
 }
 private clearClicks(){if(this.timer)clearInterval(this.timer);this.timer=undefined;for(const n of this.clicks){try{n.stop();}catch{}n.disconnect();}this.clicks.clear();}
 private scheduleTicks(){
  if(!this.playing||!this.context)return;
  const position=this.position,{lower,end}=clickWindow(position,this.duration,this.speed,this.calibration,this.scheduledUntil);
  const events:{time:number;beat:boolean}[]=[];
  if(this.noteTick){
   let lo=0,hi=this.tickTimes.length;
   while(lo<hi){const mid=(lo+hi)>>>1;if(this.tickTimes[mid]<lower)lo=mid+1;else hi=mid;}
   for(let i=lo;i<this.tickTimes.length&&this.tickTimes[i]<end&&events.length<256;i++)events.push({time:this.tickTimes[i],beat:false});
  }
  if(this.beatTick&&this.timeline){
   const first=Math.max(0,Math.ceil(this.timeline.tickForAudioTime(lower,this.offset)/960)*960);
   const last=Math.min(2147483647,this.timeline.tickForAudioTime(end,this.offset));
   for(let tick=first,count=0;tick<=last&&count<128;tick+=960,count++){
    const time=this.timeline.audioTimeForTick(tick,this.offset);
    if(time>=lower&&time<end)events.push({time,beat:true});
   }
  }
  for(const event of events){
   const when=clickPlaybackTime(event.time,this.anchorTime,this.anchorPosition,this.speed,this.calibration);
   const node=this.context.createOscillator(),gain=this.context.createGain();
   node.frequency.value=event.beat?900:1400;gain.gain.setValueAtTime(.025,when);gain.gain.exponentialRampToValueAtTime(.0001,when+.025);
   node.connect(gain).connect(this.context.destination);node.onended=()=>{this.clicks.delete(node);node.disconnect();gain.disconnect();};
   this.clicks.add(node);node.start(when);node.stop(when+.028);
  }
  this.scheduledUntil=end;
 }
 async dispose(){this.pause();this.buffer=undefined;this.waveform=undefined;await this.context?.close();}
}
