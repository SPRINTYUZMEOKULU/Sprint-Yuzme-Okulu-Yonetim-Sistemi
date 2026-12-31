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
 if not re.fullmatch('(?:sprintos-build-|access-build|ui-build)[a-zA-Z0-9_.-]*',n) or not item['Config']['Image'].startswith('node:22-bookworm'):
  skip('not disposable node build');continue
 if item['State']['Status']!='exited' or item['HostConfig']['RestartPolicy']['Name'] not in ('no','') or item['HostConfig']['PortBindings'] or any(m['Type']!='bind' for m in item['Mounts']):
  skip('state or config');continue
 cmd=' '.join(item['Config']['Cmd'] or [])
 if not re.search(r'(npm (ci|install|run build)|next build|npx tsc|npm run typecheck)',cmd):
  skip('not confirmed build');continue
 diff=run('diff',item['Id']).splitlines()
 targets={m['Destination'] for m in item['Mounts'] if m['Type']=='bind'}
 diff=[line for line in diff if not(line=='A /app' and '/app' in targets)]
 extra=[line[2:] for line in diff if not (line in ('C /root','C /tmp','C /home','C /home/node') or re.match(r'^[AC] (/(root|home/node)/\.npm(/|$)|/tmp/(node-compile-cache|v8-compile-cache-0|npm-[A-Za-z0-9]+)(/|$))',line))]
 if extra:
  skip('other filesystem changes')
  if len(examples)<3:examples.append((n,extra[:4]))
  continue
 clean.append(item['Id'])
print('retained categories',collections.Counter(i['Name'][1:5] for i in items if i['Id'] not in clean).most_common(10))
print('eligible stopped builds',len(clean),'retained',dict(keep),'sample exclusions',examples,flush=True)
if sys.argv[1:]==['apply'] and clean:
 print('removed',len(run('rm',*clean).splitlines()))
print(run('system','df'))


imgs=json.loads(run('image','inspect',*set(run('images','-q','sprintos-ui').split())))
active={x['Image'] for x in json.loads(run('inspect',*run('ps','-aq').split()))}
for i in sorted(imgs,key=lambda i:i['Created'],reverse=True):
 if i['Id'] in active:continue
 hist=run('history','--no-trunc','--format','{{.CreatedBy}}',i['Id'])
 rev=(i['Config'].get('Labels') or {}).get('org.opencontainers.image.revision','')
 print(i['RepoTags'][0],i['Created'][:16],'copy',hist.count('COPY '),'build',hist.count('npm run build'),'rev',rev[:10],'layers',len(i['RootFS']['Layers']))
