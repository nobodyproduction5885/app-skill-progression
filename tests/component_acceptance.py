"""No-network React component QA, NOT live app/Edge integration acceptance.
Requires an explicitly created fixture and a separately provisioned browser; installs nothing.
"""
import argparse,json,time
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('--fixture',required=True);p.add_argument('--out',required=True);p.add_argument('--browser',required=True);args=p.parse_args()
root=Path(__file__).resolve().parent.parent;fixture=Path(args.fixture).resolve();out=Path(args.out).resolve()
if out.exists():raise SystemExit('Output already exists. Preserve earlier evidence and choose a new path.')
out.mkdir(parents=True);checks=[];errors=[];requests=[]
def check(name,condition):
 checks.append({'name':name,'status':'PASS' if condition else 'FAIL'})
 if not condition:raise AssertionError(name)
try:
 with sync_playwright() as engine:
  browser=engine.chromium.launch(executable_path=args.browser,headless=True)
  try:
   page=browser.new_page(viewport={'width':1440,'height':1100})
   page.on('pageerror',lambda e:errors.append(str(e)));page.on('request',lambda r:requests.append(r.url))
   page.set_content('<!doctype html><html lang="en"><head><title>Synthetic component fixture</title></head><body><div id="root"></div></body></html>')
   page.add_style_tag(content=(root/'web/style.css').read_text())
   for f in ['6540.51c00e890179a4832552.js','961.29c067b15a524e556eed.js']:page.add_script_tag(content=(root/'web/vendor'/f).read_text())
   page.add_script_tag(content=(fixture/'fixture.js').read_text());page.wait_for_selector('h1')
   check('overview-render',page.locator('h1').inner_text()=='Your progression')
   check('synthetic-label-visible','Synthetic demonstration' in page.locator('body').inner_text())
   check('demo-track-points',page.locator('.track-heading strong').first.inner_text().strip()=='80 XP')
   check('desktop-no-horizontal-overflow',page.evaluate('document.documentElement.scrollWidth<=innerWidth'))
   page.screenshot(path=str(out/'overview-desktop.png'),full_page=True)
   for label,heading in [('Skills & tracks','Skills & tracks'),('Achievements','Achievements'),('Activity & review','Activity & review'),('Catalog & icons','Catalog & icons'),('Exchange','Portable by design'),('Profiles & privacy','Profiles & privacy'),('Organization & utility','Connected by clear ownership')]:
    page.get_by_role('navigation').get_by_role('button',name=label,exact=True).click();check('navigate-'+label,page.locator('h1').inner_text()==heading)
   page.get_by_role('navigation').get_by_role('button',name='Skills & tracks',exact=True).click();page.get_by_label('Find a skill').fill('measurement');check('skill-search-filters',page.locator('.skill-item').count()==1)
   page.get_by_role('navigation').get_by_role('button',name='Achievements',exact=True).click();check('badge-catalog-count',page.locator('.badge-card').count()==5)
   page.get_by_role('button',name='Earned',exact=True).click();check('earned-filter',page.locator('.badge-card').count()==2)
   page.get_by_role('button',name='Locked',exact=True).click();check('locked-filter',page.locator('.badge-card').count()==3)
   page.get_by_role('button',name='Requirements',exact=False).first.click();page.wait_for_selector('dialog[open]');check('definition-dialog-open',page.get_by_role('dialog').count()==1)
   check('keyboard-focus-inside-dialog',page.evaluate('document.querySelector("dialog").contains(document.activeElement)'))
   page.keyboard.press('Escape');check('escape-closes-dialog',page.locator('dialog[open]').count()==0)
   page.get_by_role('navigation').get_by_role('button',name='Activity & review',exact=True).click();page.get_by_role('button',name='pending',exact=True).click();check('review-queue-filter',page.locator('tbody tr').count()==1)
   page.get_by_role('navigation').get_by_role('button',name='Profiles & privacy',exact=True).click();page.get_by_role('button',name='New profile',exact=True).click();page.wait_for_selector('dialog[open]');check('new-profile-form-label',page.get_by_role('textbox',name='Display name').count()==1);page.keyboard.press('Escape')
   page.get_by_role('navigation').get_by_role('button',name='Overview',exact=True).click();page.set_viewport_size({'width':390,'height':844});page.wait_for_function("document.querySelector('.sidebar').getBoundingClientRect().right <= 1");check('mobile-no-horizontal-overflow',page.evaluate('document.documentElement.scrollWidth<=innerWidth'));page.screenshot(path=str(out/'overview-mobile.png'),full_page=True)
   page.get_by_role('button',name='Open navigation',exact=True).click();check('mobile-navigation-open','mobile-open' in page.locator('.sidebar').get_attribute('class'));page.get_by_role('navigation').get_by_role('button',name='Achievements',exact=True).click();check('mobile-nav-selected',page.locator('h1').inner_text()=='Achievements')
   check('all-images-have-alt',page.locator('img:not([alt])').count()==0)
   check('no-js-runtime-errors',len(errors)==0)
   check('no-network-requests',len(requests)==0)
   version=browser.version
  finally:browser.close()
 status='PASS'
except Exception as e:
 status='FAIL';errors.append(str(e));version='see tool invocation'
finally:
 report={'status':status,'scope':'synthetic-no-network-react-component-rendering-only','real_application_browser_navigation':'NOT_RUN in this suite','windows_edge':'NOT_RUN','checks':checks,'passed':sum(x['status']=='PASS' for x in checks),'failed':sum(x['status']=='FAIL' for x in checks),'errors':errors,'browser':version,'network_requests':requests}
 (out/'report.json').write_text(json.dumps(report,indent=2));print(json.dumps({k:report[k] for k in ['status','scope','passed','failed','errors']}))
if status!='PASS':raise SystemExit(1)
