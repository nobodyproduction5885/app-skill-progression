import { readFileSync, lstatSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const lock=JSON.parse(readFileSync(resolve(root,'vendor-lock.json'),'utf8'));
for(const entry of lock.files){
  const path=resolve(root,entry.path);
  if(!path.startsWith(root+'/')&&!path.startsWith(root+'\\'))throw new Error('Vendor path escapes source.');
  if(lstatSync(path).isSymbolicLink())throw new Error('Vendor links are refused.');
  const bytes=readFileSync(path);
  if(bytes.length!==entry.bytes||createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw new Error(`Vendor integrity mismatch: ${entry.path}`);
}
console.log(JSON.stringify({status:'PASS',files:lock.files.length,runtime:lock.runtime,scope:'exact local bytes; not current release or vulnerability clearance'}));
