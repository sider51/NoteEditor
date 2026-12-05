import {ChartError,isObject,type Chart,type Issue} from './types';
import {readJson} from './json';
import {parseChart} from './format';
import {validateChart,type ValidationOptions} from './validation';
export interface ManifestChart {id:string;difficulty:string;path:string}
export interface SongManifest {id:string;title:string;artist:string;audio:string;charts:ManifestChart[]}
export interface PackageIssue extends Issue {path?:string;chartIndex?:number}
export const isRuntimeId=(value:unknown):value is string=>typeof value==='string'&&value.length>0&&value.length<=80&&value.split('').every(c=>/^[\p{L}\p{Nd}_-]$/u.test(c));
const blank=(value:string)=>/^\p{White_Space}*$/u.test(value);
export const safePackagePath=(value:unknown):value is string=>typeof value==='string'&&!blank(value)&&!value.startsWith('/')&&!/[\\:%?#]/.test(value)&&value.split('/').every(p=>p!==''&&p!=='.'&&p!=='..');
export const packageDifficulty=(value:unknown)=>typeof value==='string'&&['low','mid','high','sp'].includes(value.toLowerCase());
export function validateManifest(value:unknown,paths?:ReadonlySet<string>):PackageIssue[]{
 const issues:PackageIssue[]=[];
 const add=(type:string,message:string,path='manifest.json',chartIndex?:number)=>issues.push({severity:'error',type,tick:null,message,path,...(chartIndex===undefined?{}:{chartIndex})});
 const fields=(v:unknown,keys:string[],label:string):v is Record<string,unknown>=>{
  if(!isObject(v)){add('manifest-shape',label+'はオブジェクトで指定してください。');return false;}
  for(const key of keys)if(!Object.hasOwn(v,key)||v[key]===null)add('manifest-required',label+'.'+key+'は必須です。');
  for(const key of Object.keys(v))if(!keys.includes(key))add('manifest-field',label+'.'+key+'は未対応です。');
  return true;
 };
 if(!fields(value,['id','title','artist','audio','charts'],'manifest'))return issues;
 if(!isRuntimeId(value.id))add('manifest-id','曲IDは1〜80文字の文字・数字・ハイフン・アンダースコアで指定してください。');
 if(typeof value.title!=='string'||blank(value.title))add('manifest-title','曲名は空にできません。');
 if(typeof value.artist!=='string')add('manifest-artist','アーティスト名は文字列で指定してください。');
 const file=(v:unknown,label:string,index?:number)=>{
  if(!safePackagePath(v))add('manifest-path',label+'の相対パスが安全ではありません。','manifest.json',index);
  else if(paths&&!paths.has(v))add('package-missing',label+'が見つかりません: '+v,v,index);
 };
 file(value.audio,'音源');
 if(!Array.isArray(value.charts)||!value.charts.length){add('manifest-charts','1つ以上の譜面が必要です。');return issues;}
 const ids=new Set<string>(),difficulties=new Set<string>();
 for(const [index,c]of value.charts.entries()){
  if(!fields(c,['id','difficulty','path'],'charts['+index+']'))continue;
  if(!isRuntimeId(c.id))add('manifest-chart-id','譜面IDが不正です。','manifest.json',index);
  else {if(ids.has(c.id))add('manifest-duplicate-id','譜面IDが重複しています: '+c.id,'manifest.json',index);ids.add(c.id);}
  if(!packageDifficulty(c.difficulty))add('manifest-difficulty','難易度はLow / Mid / High / SPのみです。','manifest.json',index);
  else{const key=(c.difficulty as string).toLowerCase();if(difficulties.has(key))add('manifest-duplicate-difficulty','難易度が重複しています: '+c.difficulty,'manifest.json',index);difficulties.add(key);}
  file(c.path,'譜面',index);
 }
 return issues;
}
export function parseManifest(text:string,paths?:ReadonlySet<string>):SongManifest{
 let value:unknown;try{value=readJson(text).value;}catch(e){throw new ChartError([{severity:'error',type:'manifest-json',tick:null,message:String(e),path:'manifest.json'} as PackageIssue]);}
 const issues=validateManifest(value,paths);if(issues.length)throw new ChartError(issues);
 return value as SongManifest;
}
export function readSongPackage(text:string,files:ReadonlyMap<string,string|undefined>){
 const manifest=parseManifest(text,new Set(files.keys())),charts:Chart[]=[],issues:PackageIssue[]=[];
 for(const [chartIndex,entry]of manifest.charts.entries()){
  try{const source=files.get(entry.path);if(source===undefined)throw new Error('譜面を読めません: '+entry.path);charts.push(parseChart(source));}
  catch(e){const errors=e instanceof ChartError?e.issues:[{severity:'error' as const,type:'package-chart',tick:null,message:String(e)}];issues.push(...errors.map(i=>({...i,path:entry.path,chartIndex})));}
 }
 if(issues.length)throw new ChartError(issues);
 return {manifest,charts};
}
export function validateSongDocuments(manifest:SongManifest,charts:readonly Chart[],paths:ReadonlySet<string>,options:ValidationOptions={}):PackageIssue[]{
 const issues=validateManifest(manifest,paths);
 for(const [chartIndex,chart]of charts.entries())issues.push(...validateChart(chart,options).map(i=>({...i,path:manifest.charts[chartIndex]?.path,chartIndex})));
 if(charts.length!==manifest.charts.length)issues.push({severity:'error',type:'package-count',tick:null,message:'manifestと編集中の譜面数が一致しません。'});
 return issues;
}
