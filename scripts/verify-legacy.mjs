import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const entries=JSON.parse(readFileSync('docs/legacy-migration.json','utf8'));
for(const entry of entries) {
 const digest=createHash('sha256').update(readFileSync(entry.to)).digest('hex');
 if(digest!==entry.sha256)throw new Error('Legacy content changed: '+entry.to);
}
console.log('Legacy: '+entries.length+' files SHA-256 identical');
