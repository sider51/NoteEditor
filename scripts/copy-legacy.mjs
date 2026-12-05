import {cpSync,existsSync} from 'node:fs';
import {resolve,relative,isAbsolute} from 'node:path';
const root=resolve('.'),source=resolve(root,'legacy'),destination=resolve(root,'dist/legacy');
const rel=relative(root,destination);
if(!existsSync(source)||isAbsolute(rel)||rel.startsWith('..'))throw new Error('Invalid legacy build destination');
cpSync(source,destination,{recursive:true});
console.log('legacy copied without changes to dist/legacy/');
