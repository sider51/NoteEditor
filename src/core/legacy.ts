import JSZip from 'jszip';
import { ChartError, cloneJson, isObject, positive, type Chart, type Issue, type Note } from './types';
import { assertValidChart } from './validation';
import { parseChart } from './format';
import {setGridOffsetTicks} from './editor-metadata';
export interface ImportOptions { durationSeconds: number; title?: string }
function fail(message:string,tick:number|null=null):never {
  throw new ChartError([{severity:'error',type:'legacy-import',tick,message}]);
}
export function convertRicf(source:unknown,options:ImportOptions):Chart {
  if(!isObject(source)||source.version!==2||!isObject(source.metadata)||!isObject(source.timing)||!Array.isArray(source.notes))
    return fail('RICF-1 v2の構造ではありません。');
  const m=source.metadata,t=source.timing;
  if(Object.hasOwn(source,'extensions')&&!isObject(source.extensions))return fail('旧形式のextensionsが不正です。');
  if(Object.keys(t).some(k=>!['bpms','scrolls','timeSignatures','stops'].includes(k)))return fail('未対応のタイミング属性があります。');
  if(m.resolution!==960||m.laneCount!==7)return fail('旧形式は960 tick・7レーンのデータを指定してください。');
  if(!Array.isArray(t.bpms)||!Array.isArray(t.scrolls)||!Array.isArray(t.stops)||t.stops.length||
    !Array.isArray(source.events)||source.events.length)return fail('未対応の停止・イベント、または不正なタイミング構造があります。');
  if(Array.isArray(t.timeSignatures)&&t.timeSignatures.some(s=>!isObject(s)||s.numerator!==4||s.denominator!==4))
    return fail('4/4以外の拍子は変換できません。');
  const notes:Note[]=source.notes.map(raw=>{
    if(!isObject(raw))return fail('ノーツの構造が不正です。');
    const tick=typeof raw.tick==='number'?raw.tick:null;
    if(!['tap','trace','hold','pair_swap'].includes(String(raw.type)))return fail('未対応ノーツ '+String(raw.type)+' は削除・置換せず変換を停止しました。',tick);
    const allowed=['id','tick','lane','type','size',...(raw.type==='hold'?['endTick']:[])];
    if(Object.keys(raw).some(k=>!allowed.includes(k))||(raw.size!==undefined&&raw.size!==1))
      return fail('変換できないノーツ属性があります。',tick);
    return {id:raw.id as number,tick:raw.tick as number,lane:raw.lane as number,
      type:raw.type==='pair_swap'?'swap':raw.type as Note['type'],
      ...(raw.type==='hold'?{endTick:raw.endTick as number}:{}),
      ...(raw.type==='pair_swap'?{pair:'legacy-'+raw.tick}: {})};
  });
  const audio=isObject(m.audio)?m.audio:{};
  const level=isObject(m.difficulty)?m.difficulty.level:undefined;
  const result:Chart={format:'re-inverse-2d',version:2,resolution:960,laneCount:6,
    durationSeconds:options.durationSeconds,title:options.title??(typeof m.title==='string'?m.title:''),
    audioOffsetMs:(audio.offset??0) as number,bpms:cloneJson(t.bpms) as Chart['bpms'],
    scrolls:cloneJson(t.scrolls) as Chart['scrolls'],notes,
    ...(positive(level)?{level}:{}),
    extensions:{...(isObject(source.extensions)?cloneJson(source.extensions):{}),legacyImport:{metadata:cloneJson(m),timeSignatures:cloneJson(t.timeSignatures??[])}}};
  if(Number.isSafeInteger(m.grid_offset))setGridOffsetTicks(result,Number(m.grid_offset)*960);
  assertValidChart(result);return result;
}
// Existing file_audio.js conversion rules, kept separate from native validation.
export function convertMcToRicf(source:unknown):unknown {
  if(!isObject(source))return fail('MCデータがオブジェクトではありません。');
  const resolution=960,notes:Record<string,unknown>[]=[];
  let metadata:Record<string,unknown>,bpms:{tick:number;bpm:number}[];
  const beat=(v:unknown):number=>{
    if(!Array.isArray(v)||v.length<3||!v.every(x=>typeof x==='number'&&Number.isFinite(x)))return fail('MCのbeatが不正です。');
    return Math.round((v[0]+(v[2]>0?v[1]/v[2]:0))*resolution);
  };
  if(isObject(source.meta)&&Array.isArray(source.note)) {
    const meta=source.meta,song=isObject(meta.song)?meta.song:{};
    metadata={id:meta.version||'001',title:song.title||'Unknown Title',artist:song.artist||'',charter:meta.creator||'',
      difficulty:{name:meta.version||'Low',level:1},audio:{offset:0},laneCount:7,resolution};
    bpms=Array.isArray(source.time)?source.time.filter(isObject).filter(e=>Array.isArray(e.beat)&&Number.isFinite(e.bpm))
      .map(e=>({tick:beat(e.beat),bpm:e.bpm as number})):[];
    if(!bpms.length)bpms.push({tick:0,bpm:120});
    for(const entry of source.note) {
      if(!isObject(entry))return fail('MCノーツが不正です。');
      // Audio attachment records have no column/beat in the original MC contract.
      if(entry.column===undefined&&entry.beat===undefined&&typeof entry.sound==='string')continue;
      if(!Number.isFinite(entry.column)||!Array.isArray(entry.beat))return fail('MCノーツのcolumn/beatが不正です。');
      const columns=[0,1,2,6,3,4,5],lane=columns[entry.column as number];
      const n:Record<string,unknown>={id:0,tick:beat(entry.beat),lane,type:'tap',size:1};
      if(Array.isArray(entry.endbeat)){n.type='hold';n.endTick=beat(entry.endbeat);}
      notes.push(n);
    }
  }else {
    metadata={id:source.name||'001',title:source.name||'Unknown Title',artist:'',charter:'',
      difficulty:{name:'Low',level:1},audio:{offset:Number.isFinite(source.offset)?source.offset:0},laneCount:7,resolution};
    bpms=[{tick:0,bpm:Number.isFinite(source.BPM)?source.BPM as number:120}];
    if(!Array.isArray(source.notes))return fail('MCのnotes配列がありません。');
    for(const entry of source.notes) {
      if(!isObject(entry)||!Number.isFinite(entry.num)||!positive(entry.LPB)||!Number.isFinite(entry.block))return fail('MCノーツのnum/LPB/blockが不正です。');
      const tick=Math.round(Number(entry.num)/entry.LPB*resolution);
      const n:Record<string,unknown>={id:0,tick,lane:entry.block,type:entry.type===2?'hold':'tap',size:1};
      if(n.type==='hold') {
        const end=Array.isArray(entry.notes)?entry.notes[0]:null;
        n.endTick=isObject(end)&&Number.isFinite(end.num)&&positive(end.LPB)?Math.round(Number(end.num)/end.LPB*resolution):tick+resolution;
      }
      notes.push(n);
    }
  }
  const sourceMetadata=isObject(source.metadata)?source.metadata:isObject(source.meta)?source.meta:{};
  const legacyOffset=source.grid_offset??sourceMetadata.grid_offset;
  if(Number.isSafeInteger(legacyOffset))metadata.grid_offset=legacyOffset;
  notes.sort((a,b)=>Number(a.tick)-Number(b.tick)||Number(a.lane)-Number(b.lane));
  notes.forEach((n,i)=>n.id=i+1);
  return {version:2,metadata,timing:{bpms,scrolls:[{tick:0,speed:1}],timeSignatures:[{tick:0,numerator:4,denominator:4}],stops:[]},notes,events:[]};
}
export function importJson(text:string,options:ImportOptions):Chart {
  let raw:unknown;
  try{raw=JSON.parse(text);}catch{return fail('JSONを読み込めませんでした。');}
  return isObject(raw)&&raw.format==='re-inverse-2d'?parseChart(text):convertRicf(raw,options);
}
export async function importMcz(bytes:Uint8Array|ArrayBuffer,options:ImportOptions):Promise<{chart:Chart;sourcePath:string;warnings:Issue[]}> {
  try {
  const zip=await JSZip.loadAsync(bytes,{checkCRC32:true});
  const paths=Object.keys(zip.files);
  let folder=-1;
  for(const path of paths){const match=path.match(/^(\d)\//);if(match)folder=Math.max(folder,Number(match[1]));}
  if(folder<0)return fail('MCZに数字フォルダが見つかりませんでした。');
  let number=-1,sourcePath='';
  for(const path of paths){
    const match=path.slice(String(folder).length+1).match(/^(\d+)\.mc$/i);
    if(path.startsWith(folder+'/')&&match&&Number(match[1])>number){number=Number(match[1]);sourcePath=path;}
  }
  if(!sourcePath)return fail('MCZに対象の.mcファイルがありません。');
  const raw:unknown=JSON.parse(await zip.files[sourcePath].async('string'));
  const chart=convertRicf(convertMcToRicf(raw),options);
  return {chart,sourcePath,warnings:[{severity:'warning',type:'legacy-defaults',tick:null,
    message:'MC変換は旧版の既定値規則を使用します。変換後のBPM・オフセット・レベルを確認してください。'}]};
  }catch(error){if(error instanceof ChartError)throw error;return fail('MCZを読み込めませんでした: '+(error instanceof Error?error.message:String(error)));}
}
