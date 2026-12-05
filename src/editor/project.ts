import {cloneJson,validateManifest,validateSongDocuments,type SongManifest,type Chart} from '../core';
import {EditorDocument} from './document';
export interface ProjectSnapshot {manifest:SongManifest;documents:{chart:Chart;dirty:boolean;cursorTick:number}[];active:number;manifestDirty:boolean}
export class SongProject {
 manifest:SongManifest;
 documents:EditorDocument[];
 active=0;
 private savedManifest:string;
 constructor(manifest:SongManifest,charts:Chart[]){
  this.manifest=cloneJson(manifest);this.savedManifest=JSON.stringify(this.manifest);
  const shared=new Map<string,EditorDocument>();
  this.documents=charts.map((c,i)=>{const path=manifest.charts[i].path;let doc=shared.get(path);if(doc&&JSON.stringify(doc.chart)!==JSON.stringify(c))throw new Error('同じ譜面ファイルの復旧内容が一致しません: '+path);if(!doc){doc=new EditorDocument(c);doc.fileName=path;shared.set(path,doc);}return doc;});
 }
 get document(){return this.documents[this.active];}
 get dirty(){return JSON.stringify(this.manifest)!==this.savedManifest||this.documents.some(d=>d.dirty);}
 markExported(){this.savedManifest=JSON.stringify(this.manifest);for(const d of this.documents)d.markExported();}
 snapshot():ProjectSnapshot{return {manifest:cloneJson(this.manifest),documents:this.documents.map(d=>({chart:cloneJson(d.chart),dirty:d.dirty,cursorTick:d.cursorTick})),active:this.active,manifestDirty:JSON.stringify(this.manifest)!==this.savedManifest};}
 static restore(saved:ProjectSnapshot){
  const manifest=saved.manifest;const invalid=validateManifest(manifest).filter(i=>i.type!=='manifest-title');if(invalid.length||typeof manifest.title!=='string')throw new Error('曲メタデータの復旧情報が不正です。');const p=new SongProject(manifest,saved.documents.map(d=>d.chart));
  const issues=validateSongDocuments(manifest,p.documents.map(d=>d.chart),new Set([manifest.audio,...manifest.charts.map(c=>c.path)]),{allowEmptyNotes:true}).filter(i=>i.severity==='error'&&i.type!=='manifest-title');
  if(issues.some(i=>i.chartIndex===undefined||!EditorDocument.recoverable(p.documents[i.chartIndex].chart)))throw new Error(issues.map(i=>i.message).join('\n'));
  p.active=Number.isInteger(saved.active)&&saved.active>=0&&saved.active<p.documents.length?saved.active:0;
  p.savedManifest=saved.manifestDirty?'':JSON.stringify(p.manifest);
  saved.documents.forEach((s,i)=>{p.documents[i].restoreDirty(s.dirty);p.documents[i].cursorTick=Number.isFinite(s.cursorTick)?Math.max(0,s.cursorTick):0;});
  return p;
 }
}
