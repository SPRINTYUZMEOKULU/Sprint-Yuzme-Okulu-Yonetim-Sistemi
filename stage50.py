import os,sys,subprocess as sp,pathlib as pl,tempfile,json,collections,re
P=pl.Path
os.umask(0o077)
def out(*a):return sp.check_output(a,text=True).strip()
def run(*a):sp.run(a,check=True)
def inspect(n):return json.loads(out('docker','inspect',n))[0]
def check(ok,msg):
 if not ok:raise SystemExit(msg)
def main():
 root=P('/opt/sprqa50')
 if not root.exists():run('git','worktree','add','--detach',str(root),'0f1a4cc9a38bdbb5947b998ed433ea1ea586d93a')
 os.chdir(root)
 check(out('git','rev-parse','HEAD')=='0f1a4cc9a38bdbb5947b998ed433ea1ea586d93a', 'wrong checkout')
 run('git','diff','--exit-code','--quiet','HEAD','--','ops/dehost')
 current=P('/var/lib/sprintos-release/current').read_text().strip()
 check(current=='9ebb7bf085a29f1ed795d6369559460222538120','another release detected')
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
  budget="""builder=buildx_buildkit_sprintos-limited0
mem(){ awk -v key="$1:" '$1==key{print $2}' /proc/meminfo; }
echo "Available KiB $(mem MemAvailable) swap KiB $(mem SwapFree)"
docker stats --no-stream --format '{{.Name}} {{.MemUsage}}'
df -h /var/lib/docker
if [[ $(mem MemAvailable) -lt 6291456 ]]; then
 [[ $(mem MemAvailable) -ge 3276800 && $(mem SwapFree) -ge 1310720 ]] || die "Low-memory builder needs 3.125 GiB and 1.25 GiB swap free"
 [[ $(docker inspect -f '{{.State.Running}}' "$builder") = false ]] || die "builder busy"
 docker update --memory 2176m --memory-swap 3072m --cpu-period 100000 --cpu-quota 150000 "$builder" >/dev/null
 [[ $(docker inspect -f '{{.HostConfig.Memory}}' "$builder") = 2281701376 ]] || die "builder cap"
 echo "Compact build: RAM 2176 MiB, swap up to 896 MiB, reserve >=1024 MiB"
fi"""
  script=script.replace(next(l for l in script.splitlines() if 'Insufficient free RAM' in l),budget)
  mode=sys.argv[1] if len(sys.argv)>1 else 'check'
  check(mode in ('check','stage','publish'),'mode')
  if mode=='stage':
   script=script.split('docker run -d --restart')[0]+'echo STAGE_OK\n'
   script=script.replace('echo "$sha" >failed','echo "$sha" >stage-failed')
   mode='publish'
  dockerfile=(root/'ops/dehost/Dockerfile').read_text()
  line=next(l for l in dockerfile.splitlines() if l.startswith('RUN npm run typecheck'))
  dockerfile=dockerfile.replace(line,'RUN NODE_OPTIONS=--max-old-space-size=1664 npm run typecheck && (node --test --test-force-exit --test-concurrency=2 --test-timeout=90000 tests/*.test.cjs >/tmp/sprtests || { grep "^not ok" /tmp/sprtests; exit 1; }) && tail -9 /tmp/sprtests && rm /tmp/sprtests')
  dockerfile=dockerfile.replace('3072','1664').replace('RUN NODE_OPTIONS=--max-old-space-size=1664 npm run build',"""RUN sed -i 's/cpus: 2/cpus: 1/' next.config.ts && NODE_OPTIONS=--max-old-space-size=1664 npm run build""")
  with tempfile.NamedTemporaryFile(dir=d,mode='w') as docker:
   docker.write(dockerfile);docker.flush()
   script=script.replace('"$DIR/Dockerfile"',docker.name).replace('docker buildx build --load','docker buildx build --progress=plain --load')
   run_script(script,d,mode,root)
def run_script(script,d,mode,root):
  with tempfile.NamedTemporaryFile(dir=d,mode='w') as runner:
   runner.write(script);runner.flush()
   run('bash',runner.name,mode,str(root))
if __name__=='__main__':main()

