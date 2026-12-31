import os,sys,subprocess as sp,pathlib as pl,tempfile,json,collections,re
P=pl.Path
os.umask(0o077)
def out(*a):return sp.check_output(a,text=True).strip()
def run(*a):sp.run(a,check=True)
def inspect(n):return json.loads(out('docker','inspect',n))[0]
def check(ok,msg):
 if not ok:raise SystemExit(msg)
def main():
 root=P('/opt/sprqa32')
 if not root.exists():run('git','worktree','add','--detach',str(root),'da95e1a937ab82786ce1197b097ef9409328b2bd')
 os.chdir(root)
 check(out('git','rev-parse','HEAD')=='da95e1a937ab82786ce1197b097ef9409328b2bd', 'wrong checkout')
 run('git','diff','--exit-code','--quiet','HEAD','--','ops/dehost')
 current=P('/var/lib/sprintos-release/current').read_text().strip()
 check(current=='a4ddb4a475d3c67c0af9f9ca48ca1b93ffc05902','another release detected')
 name='sprintos-release-'+current
 live=inspect(name)
 check(live['State']['Running'] and not live['Mounts'] and live['HostConfig']['NetworkMode']=='bridge','runtime changed')
 port=out('docker','port',name,'3000/tcp')
 check(re.fullmatch('127[.]0[.]0[.]1:[0-9]+',port),'port changed')
 conf=P('/etc/sprintos/nginx-production.conf')
 check('proxy_pass http://'+port in conf.read_text(),'upstream changed')
 env=dict(s.split('=',1) for s in live['Config']['Env'])
 config={}
 for file in ('runtime.env','isnet-live.env'):
  p=P('/etc/sprintos')/file
  check(not p.is_symlink() and p.stat().st_uid==0,'invalid config owner')
  for line in p.read_text().splitlines():
   if not line.strip() or line.startswith('#'):continue
   k,v=line.split('=',1)
   check(re.fullmatch('[A-Z0-9_]+',k) and env.get(k)==v and k not in config,'settings changed')
   config[k]=v
 print('config names',sorted(config),flush=True)
 check(len(config)==9 and 'NEXT_PUBLIC_SUPABASE_URL' in config and ('NEXT_PUBLIC_SUPABASE_ANON_KEY' in config or 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY' in config),'incomplete')
 d=P('/var/lib/sprintos-release')
 d.mkdir(mode=0o700,exist_ok=True)
 check(not d.is_symlink() and d.stat().st_uid==0 and d.stat().st_mode&0o077==0,'state directory permissions')
 run('docker','buildx','version')
 if sp.run(['docker','buildx','inspect','sprintos-limited'],stdout=sp.DEVNULL,stderr=sp.DEVNULL).returncode:
  run('docker','buildx','create','--driver','docker-container','--name','sprintos-limited','--driver-opt','memory=5g,cpu-period=100000,cpu-quota=200000')
 with tempfile.NamedTemporaryFile(dir=d,mode='w') as f:
  for k,v in config.items():f.write(k+'='+v+'\n')
  f.flush()
  script=(root/'ops/dehost/run').read_text().replace('ENVFILE=/etc/sprintos/production.env','ENVFILE='+f.name).replace('DIR=/opt/sprintos-release','DIR='+str(root/'ops/dehost'))
  mode=sys.argv[1] if len(sys.argv)>1 else 'check'
  check(mode in ('check','stage','publish'),'mode')
  if mode=='stage':
   script=script.split('docker run -d --restart')[0]+'echo STAGE_OK\n'
   script=script.replace('echo "$sha" >failed','echo "$sha" >stage-failed')
   mode='publish'
  dockerfile=(root/'ops/dehost/Dockerfile').read_text()
  line=next(l for l in dockerfile.splitlines() if l.startswith('RUN npm run typecheck'))
  dockerfile=dockerfile.replace(line,'RUN npm run typecheck && (node --test --test-force-exit --test-concurrency=3 --test-timeout=60000 tests/*.test.cjs >/tmp/sprtests || { grep "^not ok" /tmp/sprtests; exit 1; }) && tail -9 /tmp/sprtests && rm /tmp/sprtests')
  with tempfile.NamedTemporaryFile(dir=d,mode='w') as docker:
   docker.write(dockerfile);docker.flush()
   script=script.replace('"$DIR/Dockerfile"',docker.name).replace('docker buildx build --load','docker buildx build --progress=plain --load')
   run_script(script,d,mode,root)
def run_script(script,d,mode,root):
  with tempfile.NamedTemporaryFile(dir=d,mode='w') as runner:
   runner.write(script);runner.flush()
   run('bash',runner.name,mode,str(root))
if __name__=='__main__':main()
