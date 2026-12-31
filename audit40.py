import subprocess as sp,os,re,json,pathlib
P=pathlib.Path
def out(*args):return sp.check_output(args,text=True).strip()
current=P('/var/lib/sprintos-release/current').read_text().strip()
previous=P('/var/lib/sprintos-release/previous.name').read_text().strip()
assert current=='364d88eede8ac869295c82902d1b8d43fa384d57' and previous=='sprintos-release-b4fa5324cf2cee8fb3bc1872e95348fc21bc44f1'
print('Protected revisions',current[:9],previous[-40:-31])
for name in out('docker','ps','-a','--format','{{.Names}}').splitlines():
 if not name.startswith('sprintos-'):continue
 c=json.loads(out('docker','inspect',name))[0]
 print(name[:29],c['State']['Status'],c['Image'][7:17],c['NetworkSettings']['Ports'],len(c['Mounts']),c['HostConfig']['NetworkMode'])
total=0
for rec in out('git','worktree','list','--porcelain').split('\n\n'):
 lines=rec.splitlines()
 if len(lines)!=3 or lines[2]!='detached':continue
 d=lines[0][9:];sha=lines[1][5:]
 if not re.fullmatch('/opt/sprqa[0-9]{1,2}',d) or d.endswith('39') or not P(d).is_dir() or P(d).is_symlink() or sha in (current,previous[-40:]):continue
 if out('git','-C',d,'status','--porcelain','--ignored','--untracked-files=all'):continue
 if not os.path.isfile(d+'/ops/dehost/run'):continue
 size=int(out('du','-sk',d).split()[0])
 if sp.run(['git','worktree','remove',d]).returncode==0:total+=size
print('Clean temporary worktrees freed KiB',total)
print(out('docker','system','df'))
