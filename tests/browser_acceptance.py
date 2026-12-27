"""Actual protected HTTP application browser acceptance. No policy bypass or installs.
Run with a fresh controlled directory. '--channel msedge' is the Windows target.
"""
import argparse,json,subprocess,time,urllib.request,os,signal
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('--out',required=True);p.add_argument('--channel',default='msedge');p.add_argument('--browser');args=p.parse_args()
root=Path(__file__).resolve().parent.parent;out=Path(args.out).resolve()
if out.exists():raise SystemExit('Output exists. Preserve prior evidence.')
out.mkdir(parents=True);data=out/'synthetic-data';control=out/'control.private.json';launch=out/'launch.mjs';log=out/'server.private.log'
launch.write_text("import {startServer} from "+json.dumps((root/'runtime/server.js').as_uri())+";import {writeFileSync} from 'node:fs';const s=await startServer({dataDir:"+json.dumps(str(data))+",port:0,root:"+json.dumps(str(root))+",runId:'owned-browser-acceptance'});writeFileSync("+json.dumps(str(control))+",JSON.stringify({url:s.url,token:s.token,origin:s.origin,pid:process.pid}),{mode:0o600});process.once('SIGTERM',()=>s.close());process.once('SIGINT',()=>s.close());")
checks=[];errors=[];status='FAIL';browser_version=None;node_version=subprocess.check_output(['node','--version'],text=True).strip();proc=None
try:
 with log.open('w') as logs:
  proc=subprocess.Popen(['node',str(launch)],stdout=logs,stderr=logs,cwd=root)
  for _ in range(100):
   if control.exists():break
   if proc.poll() is not None:raise RuntimeError('Owned server exited before readiness.')
   time.sleep(.05)
  if not control.exists():raise RuntimeError('Owned server readiness timed out.')
  c=json.loads(control.read_text())
  with sync_playwright() as pw:
   browser=pw.chromium.launch(headless=True,**({'executable_path':args.browser} if args.browser else {'channel':args.channel}))
   try:
    browser_version=browser.version;page=browser.new_page(viewport={'width':1440,'height':1000});page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(c['url'],wait_until='networkidle',timeout=15000)
    page.get_by_role('button',name='Explore a synthetic demo',exact=True).click();page.get_by_role('heading',name='Your progression',exact=True).wait_for();checks.append({'name':'actual-http-start-demo','status':'PASS'})
    assert page.locator('.track-heading strong').first.inner_text().strip()=='80 XP';checks.append({'name':'persisted-demo-points','status':'PASS'})
    page.get_by_role('navigation').get_by_role('button',name='Activity & review',exact=True).click();page.get_by_role('button',name='pending',exact=True).click();page.get_by_role('button',name='Inspect',exact=False).first.click();page.get_by_role('button',name='Review claim',exact=True).click();page.get_by_label('Review basis').select_option('performance');page.get_by_label('Reason',exact=True).fill('Controlled browser qualification review, no real personal claim.');page.get_by_role('button',name='Record review',exact=True).click();page.locator('dialog').wait_for(state='detached');checks.append({'name':'real-review-transaction','status':'PASS'})
    page.get_by_role('navigation').get_by_role('button',name='Overview',exact=True).click();assert page.locator('.track-heading strong').first.inner_text().strip()=='110 XP';page.reload(wait_until='networkidle');page.get_by_role('heading',name='Your progression').wait_for();assert page.locator('.track-heading strong').first.inner_text().strip()=='110 XP';checks.append({'name':'reload-persistence','status':'PASS'})
    page.get_by_role('navigation').get_by_role('button',name='Achievements',exact=True).click();page.get_by_role('button',name='Earned',exact=True).click();assert page.locator('.badge-card').count()==3;checks.append({'name':'earned-state-distinct','status':'PASS'})
    page.set_viewport_size({'width':390,'height':844});page.wait_for_function("document.querySelector('.sidebar').getBoundingClientRect().right<=1");assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');checks.append({'name':'mobile-no-document-overflow','status':'PASS'});page.screenshot(path=str(out/'actual-mobile.png'),full_page=True)
    assert not errors;checks.append({'name':'no-runtime-page-errors','status':'PASS'});status='PASS'
   finally:browser.close()
except Exception as e:
 message=str(e)
 if 'ERR_BLOCKED_BY_ADMINISTRATOR' in message or "Executable doesn't exist" in message or 'distribution' in message and 'not found' in message:status='BLOCKED'
 else:status='FAIL'
 # Private session URL/token must not be included in shareable evidence.
 if control.exists():
  secret=json.loads(control.read_text());message=message.replace(secret['token'],'[REDACTED]').replace(secret['url'],'[LOCAL_SESSION_URL]')
 errors.append(message[:2000])
finally:
 if proc and proc.poll() is None:
  try:
   c=json.loads(control.read_text());req=urllib.request.Request(c['origin']+'/api/shutdown',data=b'{"confirm":true}',headers={'Content-Type':'application/json','X-SP-Session':c['token']},method='POST');urllib.request.urlopen(req,timeout=3).read();proc.wait(timeout=8)
  except Exception:
   proc.terminate()
   try:proc.wait(timeout=5)
   except subprocess.TimeoutExpired:proc.kill();proc.wait(timeout=5)
 cleanup='PASS' if proc is None or proc.poll() is not None else 'FAIL'
 report={'status':status,'scope':'actual-protected-loopback-application-browser','browser':browser_version,'channel':args.channel if not args.browser else 'explicit-browser-executable','node':node_version,'checks':checks,'errors':errors,'cleanup':cleanup,'windows_edge':status if os.name=='nt' and args.channel=='msedge' and not args.browser else 'NOT_RUN','native_installer':'NOT_APPLICABLE'}
 (out/'report.json').write_text(json.dumps(report,indent=2));print(json.dumps({k:report[k] for k in ['status','scope','cleanup','windows_edge','errors']}))
raise SystemExit(0 if status=='PASS' else 2 if status=='BLOCKED' else 1)
