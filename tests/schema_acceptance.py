"""Optional independent JSON Schema 2020-12 conformance; requires jsonschema.
The runtime never compiles imported schemas and has no Python dependency.
"""
import argparse, json, pathlib, subprocess, sys
from jsonschema import Draft202012Validator, FormatChecker
p=argparse.ArgumentParser();p.add_argument('--out',required=True);a=p.parse_args()
root=pathlib.Path(__file__).resolve().parents[1]
out=pathlib.Path(a.out).resolve()
if out.exists(): raise SystemExit('Output exists; preserve the previous report.')
r=subprocess.run(['node',str(root/'scripts/schema-fixture.mjs')],cwd=root,text=True,capture_output=True,timeout=30)
if r.returncode: raise SystemExit(r.stderr)
records=json.loads(r.stdout); checks=[]
for key,name in [('interfaces','interfaces-v1'),('catalog','catalog-v1'),('activity','activity-v1'),('snapshot','profile-snapshot-v1'),('backup','backup-v1'),('issuer','issuer-policy-v1'),('command','command-v1')]:
 schema=json.loads((root/'schemas'/f'{name}.schema.json').read_text())
 Draft202012Validator.check_schema(schema)
 validator=Draft202012Validator(schema,format_checker=FormatChecker())
 errors=list(validator.iter_errors(records[key]))
 checks.append({'id':name,'status':'FAIL' if errors else 'PASS','detail':'; '.join(str(e) for e in errors)[:1600]})
 bad={**records[key],'unrecognized_field':'should not be accepted'}
 checks.append({'id':name+'-unknown-field','status':'PASS' if list(validator.iter_errors(bad)) else 'FAIL'})
 if 'schema_version' in records[key]:
  bad={**records[key],'schema_version':999}
  checks.append({'id':name+'-future-version','status':'PASS' if list(validator.iter_errors(bad)) else 'FAIL'})
report={'status':'PASS' if all(x['status']=='PASS' for x in checks) else 'FAIL','scope':'controlled application output / JSON Schema 2020-12; semantic validators tested separately','checks':checks,'count':len(checks),'private_data':False}
out.parent.mkdir(parents=True,exist_ok=True);out.write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report,indent=2));sys.exit(0 if report['status']=='PASS' else 1)
