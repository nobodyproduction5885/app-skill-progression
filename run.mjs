#!/usr/bin/env node
import { resolve, join } from 'node:path';
import { homedir } from 'node:os';
const [major,minor]=process.versions.node.split('.').map(Number);
if(major<22||(major===22&&minor<16)){console.error('Node 22.16+ is required for built-in SQLite. Current supported Node 24 LTS is recommended; no installer is run.');process.exit(2);}
const args=process.argv.slice(2);if(args.includes('--help')){console.log('node run.mjs [--data-dir ABSOLUTE_PATH] [--port 43127] [--run-id ID]\nOpen the printed URL in Microsoft Edge. Data stays local. Ctrl+C stops only this server.');process.exit(0);}
let dataDir,port=43127,runId='interactive';const seen=new Set();
for(let i=0;i<args.length;i++){const k=args[i],v=args[++i];if(!v||seen.has(k)||!['--data-dir','--port','--run-id'].includes(k)){console.error('Invalid or duplicate startup argument. Use --help.');process.exit(2);}seen.add(k);if(k==='--data-dir')dataDir=v;else if(k==='--port')port=Number(v);else runId=v;}
if(!Number.isInteger(port)||port<0||port>65535){console.error('Port must be 0..65535.');process.exit(2);}
dataDir??=process.platform==='win32'?join(process.env.LOCALAPPDATA??join(homedir(),'AppData','Local'),'Nobodyworld','SkillProgression'):join(process.env.XDG_DATA_HOME??join(homedir(),'.local','share'),'nobodyworld','skill-progression');
try{const {startServer}=await import('./runtime/server.js');const app=await startServer({dataDir:resolve(dataDir),port,runId});
  console.log(`Skill Progression 0.1.0 — local workspace\nOpen in Microsoft Edge:\n${app.url}\n\nThis URL contains a private, run-scoped session token. Do not share it.\nData: ${resolve(dataDir)}\nCtrl+C stops this server. No cloud connection or automatic publication.`);
  let stopping=false;const stop=async()=>{if(stopping)return;stopping=true;await app.close();};process.once('SIGINT',stop);process.once('SIGTERM',stop);
}catch(error){console.error(error?.message??'Startup failed.');process.exitCode=2;}
