import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {parseChart,compileChart}=require('../.test-dist/core');
const root=process.argv[2];
if(!root)throw new Error('Pass the read-only Unity project path as argument.');
const goldens=JSON.parse(fs.readFileSync(path.join(root,'Temp/ChartLevel/golden-after.json'),'utf8'));
const catalog=JSON.parse(fs.readFileSync(path.join(root,'Assets/StreamingAssets/ReInverse/catalog.json'),'utf8'));
const paths=catalog.songs.flatMap(s=>s.charts.map(c=>c.path));
const relocated=old=>{if(paths.includes(old))return old;const native=!old.startsWith('adapted/'),suffix=native?old:old.slice('adapted/'.length);const matches=paths.filter(p=>native?p.endsWith('/'+suffix):p==='songs/'+suffix);assert.equal(matches.length,1,'Ambiguous or missing relocated golden path: '+old);return matches[0];};
const report=[];
for(const entry of goldens){
 const data=parseChart(fs.readFileSync(path.join(root,'Assets/StreamingAssets/ReInverse',relocated(entry.path)),'utf8'));
 const compiled=compileChart(data);
 const buffer=Buffer.alloc(compiled.notes.length*36);
 compiled.notes.forEach((n,i)=>{const at=i*36;buffer.writeInt32LE(n.id,at);[n.time,n.endTime,n.visualTime,n.visualEndTime].forEach((v,j)=>buffer.writeDoubleLE(v,at+4+j*8));});
 assert.equal(buffer.toString('base64'),entry.values,entry.path+' differs from Unity golden');
 assert.equal(crypto.createHash('sha256').update(buffer).digest('hex'),entry.sha256,entry.path);
 report.push({path:entry.path,notes:compiled.notes.length,sha256:entry.sha256});
}
fs.mkdirSync('.artifacts',{recursive:true});
fs.writeFileSync('.artifacts/unity-parity.json',JSON.stringify(report,null,2));
console.log('Unity golden parity: '+report.length+' charts / '+report.reduce((n,c)=>n+c.notes,0)+' notes, binary identical');
