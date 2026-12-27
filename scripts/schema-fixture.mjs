/** Emit controlled wire records for an independent JSON Schema validator. No personal data. */
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {Application} from '../runtime/core/application.js';
import {Storage} from '../runtime/core/storage.js';
const root=resolve(import.meta.dirname,'..');
const dir=mkdtempSync(join(tmpdir(),'sp-schema-'));
const s=new Storage(dir,()=> '2026-10-22T12:00:00.000Z');
try {
 const catalog=JSON.parse(readFileSync(join(root,'examples/starter.catalog.json'),'utf8'));
 const app=new Application(s,catalog),run=(c,a={})=>{const x=app.execute(c,a);return x?.operation_key?x.value:x;};
 const demo=run('workspace.demo'),p=demo.profile.id;
 const g=run('share.create',{profile_id:p,audience:'Synthetic conformance consumer',scopes:['progress','achievements'],track_ids:[],include_name:false,expires_at:null});
 const activity=JSON.parse(s.one('SELECT body FROM activity_revisions ORDER BY rowid LIMIT 1').body);
 const issuer={id:'fixture.publisher',label:'Controlled issuer',status:'admitted',roles:['activity'],auto_accept:false,profile_ids:[],activity_types:[],reason:'Independent schema fixture.'};
 process.stdout.write(JSON.stringify({interfaces:run('integration.describe'),catalog,activity,snapshot:run('snapshot.export',{profile_id:p,share_id:g.id}),backup:s.backup(),issuer,command:{schema_version:1,command:'profile.read',args:{profile_id:p}}})+'\n');
} finally {s.close();rmSync(dir,{recursive:true,force:false});}
