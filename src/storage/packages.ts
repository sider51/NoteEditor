import JSZip from 'jszip';
import {ChartError,validateSongDocuments,parseManifest,readSongPackage,safePackagePath,serializeChart,type SongManifest} from '../core';
import type {SongProject} from '../editor/project';
export interface PackageFile {path:string;blob:Blob}
export interface OpenedPackage {manifest:SongManifest;charts:ReturnType<typeof readSongPackage>['charts'];files:PackageFile[]}
const fail=(message:string):never=>{throw new ChartError([{severity:'error',type:'package-open',tick:null,message}]);};
export async function readPackageFiles(selected:PackageFile[],expectedManifest?:string):Promise<OpenedPackage>{
 const manifests=selected.filter(f=>f.path==='manifest.json'||f.path.endsWith('/manifest.json'));
 if(manifests.length!==1)fail('manifest.jsonを1つ含む曲フォルダーを選択してください（見つかった数: '+manifests.length+'）。');
 const source=manifests[0],prefix=source.path.slice(0,-'manifest.json'.length),text=await source.blob.text();
 if(expectedManifest!==undefined&&text!==expectedManifest)fail('選択したmanifest.jsonとフォルダー内のmanifest.jsonが一致しません。');
 const files:PackageFile[]=[],seen=new Set<string>();
 for(const file of selected){
  if(!file.path.startsWith(prefix))continue;
  const path=file.path.slice(prefix.length);
  if(!safePackagePath(path))fail('パッケージ内のパスが安全ではありません: '+path);
  if(seen.has(path))fail('パッケージ内のファイルが重複しています: '+path);
  seen.add(path);files.push({path,blob:file.blob});
 }
 const manifest=parseManifest(text,new Set(files.map(f=>f.path)));
 const folder=prefix.replace(/\/$/,'').split('/').at(-1);
 if(folder&&folder!==manifest.id)fail('曲フォルダー名はmanifestの曲IDと一致させてください: '+manifest.id);
 const lookup=new Map(files.map(f=>[f.path,f.blob])),texts=new Map<string,string|undefined>(files.map(f=>[f.path,undefined]));
 for(const c of manifest.charts)texts.set(c.path,await lookup.get(c.path)!.text());
 return {...readSongPackage(text,texts),files};
}
export async function readPackageZip(file:Blob):Promise<OpenedPackage>{
 let zip:JSZip;
 try{zip=await JSZip.loadAsync(await file.arrayBuffer());}catch{fail('ZIPを開けませんでした。曲パッケージのZIPを選択してください。');}
 const files:PackageFile[]=[];
 let total=0;
 for(const entry of Object.values(zip!.files)){
  if(entry.dir)continue;
  const original=(entry as unknown as {unsafeOriginalName?:string}).unsafeOriginalName??entry.name;
  if(original!==entry.name||!safePackagePath(original))fail('ZIPに安全でないパスがあります: '+original);
  const bytes=await entry.async('uint8array');total+=bytes.byteLength;
  if(total>512*1024*1024)fail('ZIPの展開後サイズが512MiBを超えています。フォルダー選択で開いてください。');
  files.push({path:entry.name,blob:new Blob([bytes as Uint8Array<ArrayBuffer>])});
 }
 return readPackageFiles(files);
}
export async function exportPackage(project:SongProject,files:PackageFile[]):Promise<Blob>{
 const issues=validateSongDocuments(project.manifest,project.documents.map(d=>d.chart),new Set(files.map(f=>f.path))).filter(i=>i.severity==='error');if(issues.length)throw new ChartError(issues);
 const zip=new JSZip(),prefix='songs/'+project.manifest.id+'/';
 for(const file of files)if(file.path!=='manifest.json'&&!project.manifest.charts.some(c=>c.path===file.path)){
  if(!safePackagePath(file.path))fail('安全でない保存先です: '+file.path);
  zip.file(prefix+file.path,await file.blob.arrayBuffer());
 }
 zip.file(prefix+'manifest.json',JSON.stringify(project.manifest,null,2)+'\n');
 project.documents.forEach((d,i)=>zip.file(prefix+project.manifest.charts[i].path,serializeChart(d.chart)));
 const bytes=await zip.generateAsync({type:'uint8array',compression:'STORE'});
 return new Blob([bytes as Uint8Array<ArrayBuffer>],{type:'application/zip'});
}
// Manifest drops cannot grant access to siblings. Directory drops can enumerate their own subtree.
interface DropEntry {isFile:boolean;isDirectory:boolean;name:string;file:(ok:(file:File)=>void,bad:(e:DOMException)=>void)=>void;createReader:()=>{readEntries:(ok:(entries:DropEntry[])=>void,bad:(e:DOMException)=>void)=>void}}
export async function droppedPackageFiles(data:DataTransfer):Promise<PackageFile[]>{
 const roots=[...data.items].map(i=>(i as unknown as {webkitGetAsEntry?:()=>DropEntry|null}).webkitGetAsEntry?.()).filter((e):e is DropEntry=>!!e);
 if(!roots.length)return [...data.files].map(blob=>({path:blob.name,blob}));
 const out:PackageFile[]=[];
 async function visit(entry:DropEntry,prefix:string):Promise<void>{
  const path=prefix+entry.name;
  if(entry.isFile){const blob=await new Promise<File>((ok,bad)=>entry.file(ok,bad));out.push({path,blob});}
  else if(entry.isDirectory){const reader=entry.createReader();for(;;){const batch=await new Promise<DropEntry[]>((ok,bad)=>reader.readEntries(ok,bad));if(!batch.length)break;for(const child of batch)await visit(child,path+'/');}}
 }
 for(const root of roots)await visit(root,'');
 return out;
}
