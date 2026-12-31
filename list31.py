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
if __name__=='__main__':
 for sha,i,e in old():print(sha,i['Created'][:10],len(e),e[0][:35] if e else 'cache only')
