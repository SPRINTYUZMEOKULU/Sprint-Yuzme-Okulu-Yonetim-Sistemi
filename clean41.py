import subprocess as sp,os,re,json,pathlib
P=pathlib.Path
def out(*args):return sp.check_output(args,text=True).strip()
current=P('/var/lib/sprintos-release/current').read_text().strip()
previous=P('/var/lib/sprintos-release/previous.name').read_text().strip()
assert current=='364d88eede8ac869295c82902d1b8d43fa384d57' and previous=='sprintos-release-b4fa5324cf2cee8fb3bc1872e95348fc21bc44f1'
print('Protected revisions',current[:9],previous[-40:-31])
removed=0
for name in out('docker','ps','-a','--format','{{.Names}}').splitlines():
 if not re.fullmatch('sprintos-(duy30|alert|fin|pay|ui)-[a-f0-9]{7,8}',name):continue
 c=json.loads(out('docker','inspect',name))[0]
 if c['State']['Status']!='exited' or c['Mounts'] or c['HostConfig']['NetworkMode']!='bridge':continue
 changes=out('docker','diff',c['Id']).splitlines()
 if any(not re.fullmatch(r'(C /app|C /app/.next|[ACD] /app/\.next/cache(/.*)?|C /tmp|[ACD] /tmp/node-compile-cache(/.*)?)',l) for l in changes):
  print(name,'retained changes',len(changes));continue
 runid=c['Id']
 if out('docker','rm',runid)==runid:removed+=1
print('Removed stopped stateless containers',removed)
for host in ['kayit.sprintyuzmekursu.com','panel.larayuzmekursu.com']:
 html=out('curl','-fsS','--max-time','10','https://'+host+'/login')
 print(host,'login renewal', 'Pasif kayıt ve yenileme' in html,'support number','905518968319' in html)
print(out('free','-m'))
print(out('df','-h','/var/lib/docker'))
