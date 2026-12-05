import {cloneJson,type Chart} from '../core';
import type {ProjectSnapshot} from '../editor/project';
import type {PackageFile} from './packages';
export interface Snapshot {version:1;chart:Chart;fileName:string;dirty:boolean;cursorTick:number;scale:number;bottomTick:number;at:number;project?:ProjectSnapshot}
export interface AudioAsset {name:string;blob:Blob}
const request=<T>(r:IDBRequest<T>):Promise<T>=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
function completed(tx:IDBTransaction):Promise<void>{return new Promise((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??new Error('自動保存を中断しました。'));tx.onerror=()=>reject(tx.error);});}
export class Autosave {
 private database?:IDBDatabase;
 private queue:Promise<void>=Promise.resolve();
 async open(){
  const r=indexedDB.open('ReInverseNoteEditor',1);
  r.onupgradeneeded=()=>{for(const name of ['work','backups','audio'])r.result.createObjectStore(name);};
  this.database=await request(r);
  this.database.onversionchange=()=>this.database?.close();
 }
 async read():Promise<{snapshot?:Snapshot;audio?:AudioAsset;packageFiles?:PackageFile[]}> {
  if(!this.database)return {};
  const tx=this.database.transaction(['work','audio'],'readonly'),done=completed(tx);
  const [snapshot,audio,packageFiles]=await Promise.all([request(tx.objectStore('work').get('current')),request(tx.objectStore('audio').get('current')),request(tx.objectStore('audio').get('package'))]);await done;
  if(!snapshot)return {};
  if(snapshot.version!==1){this.database.close();this.database=undefined;throw new Error('自動保存のバージョンが未対応です。既存データは上書きしません。');}
  return {snapshot,audio,packageFiles};
 }
 save(value:Snapshot,audio?:AudioAsset,packageFiles?:PackageFile[]|null):Promise<void>{
  const snapshot={...value,chart:cloneJson(value.chart),...(value.project?{project:cloneJson(value.project)}:{})};
  const next=this.queue.catch(()=>{}).then(async()=>{
   if(!this.database)throw new Error('自動保存を使用できません。');
   const tx=this.database.transaction(['work','backups','audio'],'readwrite'),done=completed(tx);
   tx.objectStore('work').put(snapshot,'current');
   if(audio)tx.objectStore('audio').put(audio,'current');
   if(packageFiles===null)tx.objectStore('audio').delete('package');
   else if(packageFiles)tx.objectStore('audio').put(packageFiles,'package');
   tx.objectStore('backups').put(snapshot,snapshot.at);
   const keys=tx.objectStore('backups').getAllKeys();
   keys.onsuccess=()=>{for(const key of keys.result.slice(0,-10))tx.objectStore('backups').delete(key);};
   await done;
  });
  this.queue=next;return next;
 }
 async discard(){await this.queue.catch(()=>{});if(!this.database)return;const tx=this.database.transaction(['work','audio'],'readwrite'),done=completed(tx);tx.objectStore('work').clear();tx.objectStore('audio').clear();await done;}
 close(){this.database?.close();}
}
