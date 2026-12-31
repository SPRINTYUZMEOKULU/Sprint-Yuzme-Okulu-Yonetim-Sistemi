import subprocess as sp,json,re,collections,sys
def run(*args):return sp.check_output(['docker',*args],text=True).strip()
ids=run('ps','-aq','--no-trunc','--filter','status=exited').split()
if not ids:raise SystemExit('no stopped containers')
items=json.loads(run('inspect',*ids))
keep=collections.Counter()
clean=[]
examples=[]
for item in items:
 n=item['Name'][1:]
 def skip(why):
  keep[why]+=1
 if not re.fullmatch('build[a-zA-Z0-9_.-]+',n) or not item['Config']['Image'].startswith('node:22-bookworm'):
  skip('not disposable node build');continue
 if item['State']['Status']!='exited' or item['HostConfig']['RestartPolicy']['Name'] not in ('no','') or item['HostConfig']['PortBindings'] or any(m['Type']!='bind' for m in item['Mounts']):
  skip('state or config');continue
 cmd=' '.join(item['Config']['Cmd'] or [])
 if not re.search(r'(npm (ci|install|run build)|next build|npx tsc)',cmd):
  skip('not confirmed build');continue
 diff=run('diff',item['Id']).splitlines()
 extra=[line[2:] for line in diff if not (line in ('C /root','C /tmp','C /home','C /home/node') or re.match(r'^[AC] (/(root|home/node)/\.npm(/|$)|/tmp/(node-compile-cache|v8-compile-cache-0|npm-[A-Za-z0-9]+)(/|$))',line))]
 if extra:
  skip('other filesystem changes')
  if len(examples)<3:examples.append((n,extra[:4]))
  continue
 clean.append(item['Id'])
print('eligible stopped builds',len(clean),'retained',dict(keep),'sample exclusions',examples,flush=True)
if sys.argv[1:]==['apply'] and clean:
 print('removed',len(run('rm',*clean).splitlines()))
print(run('system','df'))
