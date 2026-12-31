import os,subprocess as sp,json,shutil,pathlib,tempfile,tarfile
P=pathlib.Path
os.umask(0o077)
def get(*args): return sp.check_output(args,text=True).strip()
def run(*args): sp.run(args,check=True)
def inspect(n): return json.loads(get('docker','inspect',n))[0]
rev=P('/var/lib/sprintos-release/current').read_text().strip()
assert rev=='6dda1b159f86bd941a9d47bbfd1b06420f715141'
for unit in ['docker','containerd','sprintos-backup.timer','sprintos-backup.service']:
 print(unit,get('systemctl','show',unit,'-p','LoadState,ActiveState,UnitFileState,Result,ExecMainExitTimestamp','--value').replace('\n',' '),flush=True)
print('backup config',P('/etc/sprintos/backup.env').exists(),'pg_dump',bool(shutil.which('pg_dump')))
names=['sprintos-release-'+rev,'sprintos-dehost-edge']
images=[]
src=['etc/sprintos','var/lib/sprintos-release','opt/sprintos-release','etc/letsencrypt','etc/systemd/system','etc/docker']
for n in names:
 c=inspect(n)
 print(n[:20],c['State']['Status'],c['HostConfig']['RestartPolicy']['Name'],len(c['Mounts']),flush=True)
 assert c['State']['Running']
 images.append(c['Image'])
 for m in c['Mounts']:
  p=m['Source'].lstrip('/')
  print('mount',p)
  if p.startswith(('etc/','opt/sprintos/','var/lib/docker/volumes/','root/.acme.sh/')): src.append(p)
assert shutil.disk_usage('/var/backups').free>8*1024**3
dst=P(tempfile.mkdtemp(prefix='sprintos-precheck-',dir='/var/backups'))
os.chdir(dst)
print(dst,flush=True)
paths=[]
for s in sorted(set(src),key=len):
 if (P('/')/s).exists() and not any(s.startswith(t+'/') for t in paths): paths.append(s)
run('tar','-czf','settings.tgz','-C','/',*paths)
run('tar','-dzf','settings.tgz','-C','/')
run('git','-C','/opt/sprqa52','archive','--format=tar.gz','-o',str(dst/'source.tgz'),rev)
with tarfile.open('source.tgz') as f: assert f.getmember('app/api/auth/support-request/route.ts').size
with open('runtime.json','w') as f: sp.run(['docker','inspect',*names],stdout=f,check=True)
print('settings and source OK',flush=True)
run('nice','-n','15','docker','image','save','-o','images.tar',*images)
with tarfile.open('images.tar') as f: assert len(json.load(f.extractfile('manifest.json')))>=2
files=['settings.tgz','source.tgz','images.tar','runtime.json']
P('SHA256SUMS').write_text(get('sha256sum',*files)+'\n')
run('sha256sum','-c','SHA256SUMS')
run('du','-sh','.')
print('BACKUP_OK')
