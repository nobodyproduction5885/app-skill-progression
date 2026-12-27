import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {Application} from '../runtime/core/application.js';
import {Storage} from '../runtime/core/storage.js';
export const root=resolve(import.meta.dirname,'..');
export const starter=JSON.parse(readFileSync(join(root,'examples/starter.catalog.json'),'utf8'));
export const fixedTime='2026-10-22T12:00:00.000Z';
export const unwrap=r=>r&&typeof r==='object'&&'operation_key' in r?r.value:r;
export function fixture(t,{catalog=true,profile=true}={}){
 const parent=mkdtempSync(join(tmpdir(),'skill-progression-test-'));let s=new Storage(join(parent,'data'),()=>fixedTime);let app=new Application(s,structuredClone(starter));
 const f={parent,get s(){return s;},get app(){return app;},exec:(name,args={},opts={})=>unwrap(app.execute(name,args,opts)),restart:()=>{s.close();s=new Storage(join(parent,'data'),()=>fixedTime);app=new Application(s,structuredClone(starter));},profile:null};
 t.after(()=>{try{s.close();}finally{rmSync(parent,{recursive:true,force:true});}});
 if(catalog)f.exec('workspace.starter');if(profile)f.profile=f.exec('profile.create',{label:'Controlled person',synthetic:true});return f;
}
export function issuer(f,id='fixture.inventory',opts={}){const old=f.exec('issuer.list').find(x=>x.id===id);return f.exec('issuer.configure',{issuer:{id,label:id,status:'admitted',roles:['activity'],auto_accept:false,profile_ids:[],activity_types:[],reason:'Controlled source admission.',...(old?{expected_revision:old.revision}:{}),...opts}});}
export function event(f,kind='identify',options={}){
 const d=starter.definitions.find(d=>d.id===`progression.starter/${kind}`&&d.kind==='achievement');if(!d)throw Error(`No definition ${kind}`);
 const p=f.profile.id;return {format:'nobodyworld.skill-progression.activity',schema_version:1,subject:{authority:'app-skill-progression',id:p},performer:{authority:'app-skill-progression',id:p},producer:'fixture.inventory',producer_revision:'fixture-v1',event_id:`event-${kind}`,event_revision:1,origin:{producer:'fixture.inventory',activity_id:`activity-${kind}`,occurrence_id:'attempt-1',revision:1},source:{object_id:`record-${kind}`,revision:'1'},occurred_at:'2026-10-21T12:00:00.000Z',review_state:'self_reported',activity_type:d.rule.activity_types[0],summary:`Controlled ${kind} activity`,facts:{...d.rule.required_facts},evidence:[{owner:'fixture.inventory',object_id:`evidence-${kind}`,revision:'1',validity:'active',kind:'observation'}],rule_ref:{id:d.id,version:d.version},consent:true,forwarded_by:[],...options};
}
export function accept(f,a){const r=f.exec('activity.submit',{profile_id:f.profile.id,activity:a});const review=f.exec('activity.review',{profile_id:f.profile.id,activity_key:r.activity_key,decision:'accept',review_kind:'performance',reason:'Controlled performance review, not certification.'});return {...r,review};}
export const xp=f=>f.exec('progress.read',{profile_id:f.profile.id}).tracks[0].xp;
export function share(f,opts={}){return f.exec('share.create',{profile_id:f.profile.id,audience:'Synthetic consumer',scopes:['progress','achievements'],track_ids:[],include_name:false,expires_at:null,...opts});}
export const throwsCode=(code)=>error=>error?.code===code;
export function mastery(){return {format:'nobodyworld.mastery-passport.snapshot',schema_version:1,canonical_source:'mcp-mastery-passport',subject:{id:'mps_fixture',display_name:'Fixture person'},skills:[{definition_id:'skl_fixture',name:'Controlled skill',status:'active',revision:1,evidence_count:1,latest_assessment_id:'asm_fixture',score:2,confidence:.7,assessment_evidence_current:true}],attributes:[],badges:[{badge_id:'bdg_fixture',badge_revision:1,latest_evaluation_id:'eval_fixture',satisfied_at_evaluation:true,evaluated_at:'2026-10-21T12:00:00.000Z'}]};}
