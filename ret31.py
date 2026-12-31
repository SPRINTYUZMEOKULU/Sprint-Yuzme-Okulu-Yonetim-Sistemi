import subprocess as sp,json,re,collections
def run(*a):return sp.check_output(['docker',*a],text=True).strip()
def old():
 ids=run('ps','-aq','--filter','status=exited').split()
 for i in json.loads(run('inspect',*ids)):
  n=i['Name'][1:]
  if not re.fullmatch('sprintos-ui-[a-f0-9]{7}',n) or i['Config']['Image']!='sprintos-dehost:'+n[-7:] or i['Mounts'] or i['State']['Status']!='exited':continue
  diff=run('diff',i['Id']).splitlines()
  ext=[x for x in diff if x not in ('C /app','C /app/.next','C /tmp','C /root','C /app/.next/server') and not re.match(r'^[AC] (/app/\.next/cache(/|$)|/tmp/(node-compile-cache|v8-compile-cache-0)(/|$)|/root/\.npm(/|$))',x)]
  yield n[-7:],i,ext

verified=set(["6515075","c2dc074","b79f9c5","5b429f9","6ca87f7","429e5f4","e5734a5","7be03ba","0d9693d","dc9aed1","4b8801c","6e61c41","52b554e"])
removed=0
def retire(tag):
 image=json.loads(run('image','inspect',tag))[0]
 if image['Created']>='2026-12-21' or image['Config'].get('Volumes'):return
 ids=run('ps','-aq','--filter','ancestor='+tag)
 if ids:return
 if not sp.run(['docker','image','rm',tag],stdout=sp.DEVNULL).returncode:print('retired image',tag,flush=True)
for sha,i,ext in old():
 if sha not in verified or ext or i['Created']>='2026-12-21':continue
 tag=i['Config']['Image']
 if json.loads(run('image','inspect',tag))[0]['Id']!=i['Image']:continue
 run('rm',i['Id'])
 removed+=1
 retire(tag)
print('removed stopped',removed)
for tag in ('sprintos-ui:land-6515075','sprintos-ui:429e5f4'):
 if sp.run(['docker','image','inspect',tag],stdout=sp.DEVNULL,stderr=sp.DEVNULL).returncode==0:retire(tag)
print(run('system','df'))
print(sp.check_output(['df','-h','/'],text=True))
