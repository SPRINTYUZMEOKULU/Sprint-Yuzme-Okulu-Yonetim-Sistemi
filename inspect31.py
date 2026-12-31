import json, subprocess as sp, pathlib, collections, os
def docker(*args):return sp.check_output(['docker',*args],text=True)
a=json.loads(docker('inspect','sprintos-sq30'))[0]
h=a['HostConfig']
print('service',a['Image'][:20],a['Config']['WorkingDir'], h['NetworkMode'],len(h['ExtraHosts'] or []),h['Memory'])
print('mounts',[(x['Type'],x['Destination']) for x in a['Mounts']])
print('edge',[(x['Source'],x['Destination']) for x in json.loads(docker('inspect','sprintos-dehost-edge'))[0]['Mounts']])
env=dict(s.split('=',1) for s in a['Config']['Env'])
keys=set(env)-set('PATH NODE_VERSION YARN_VERSION NODE_ENV NEXT_TELEMETRY_DISABLED PORT HOSTNAME'.split())
for p in pathlib.Path('/etc/sprintos').glob('*.env'):
 d=dict(s.split('=',1) for s in p.read_text().splitlines() if '=' in s and not s.startswith('#'))
 matches={k for k in d if k in env and env[k]==d[k]}
 print(p.name,len(d),len(matches),'differences',sorted(set(d)-matches))
 keys-=matches
print('additional keys',sorted(keys))
print('env files in app',docker('exec','sprintos-sq30','sh','-c','ls -d .env* 2>/dev/null || true').strip())
ids=docker('ps','-aq','--filter','status=exited').split()
if ids:
 items=json.loads(docker('inspect',*ids))
 print('stopped',len(items),'mounts',sum(bool(i['Mounts']) for i in items),'image counts',collections.Counter(i['Config']['Image'][:20] for i in items).most_common(6))
 print('names', [i['Name'] for i in items[:6]])
print('free MiB',int(open('/proc/meminfo').read().split('MemAvailable:')[1].split()[0])//1024)
