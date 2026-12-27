import { existsSync, mkdirSync, writeFileSync, readFileSync, rmSync, cpSync, lstatSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const tool=resolve(root,'node_modules/typescript/bin/tsc');
if(!existsSync(tool))throw new Error('Development dependencies are absent. Run npm ci --offline --ignore-scripts --no-audit --no-fund. Startup does not need them.');
const verify=spawnSync(process.execPath,[resolve(root,'scripts/verify-vendor.mjs')],{cwd:root,stdio:'inherit',timeout:30000});
if(verify.status!==0)process.exit(verify.status??1);
const compile=spawnSync(process.execPath,[tool,'--project',resolve(root,'tsconfig.json')],{cwd:root,stdio:'inherit',timeout:60000});
if(compile.status!==0)process.exit(compile.status??1);
const dist=resolve(root,'dist'),marker='skill-progression-owned-build-v1';
if(existsSync(dist)){
  if(lstatSync(dist).isSymbolicLink()||!existsSync(resolve(dist,'.owned-build'))||readFileSync(resolve(dist,'.owned-build'),'utf8')!==marker)throw new Error('Refusing to replace an unowned dist.');
  rmSync(dist,{recursive:true});
}
mkdirSync(dist);writeFileSync(resolve(dist,'.owned-build'),marker);
for(const name of ['runtime','web','examples','run.mjs','package.json'])if(existsSync(resolve(root,name)))cpSync(resolve(root,name),resolve(dist,name),{recursive:true,dereference:false});
console.log(JSON.stringify({status:'PASS',artifact:'dist',build:'TypeScript compile plus deterministic standalone runtime/static copy'}));
