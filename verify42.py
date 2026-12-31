import subprocess as sp,os,re,json,pathlib
P=pathlib.Path
def out(*args):return sp.check_output(args,text=True).strip()
current=P('/var/lib/sprintos-release/current').read_text().strip()
previous=P('/var/lib/sprintos-release/previous.name').read_text().strip()
assert current=='364d88eede8ac869295c82902d1b8d43fa384d57' and previous=='sprintos-release-b4fa5324cf2cee8fb3bc1872e95348fc21bc44f1'
print('Protected revisions',current[:9],previous[-40:-31])
for host in ['kayit.sprintyuzmekursu.com','panel.larayuzmekursu.com']:
 base='https://'+host
 page=out('curl','-fsS','--max-time','10',base+'/login')
 files=set(re.findall(r'src="(/_next/static/[A-Za-z0-9_.%/-]+\.js)"',page))
 chunks=[out('curl','-fsS','--max-time','10',base+x) for x in files if '/login/' in x]
 print(host,'chunks',len(chunks),'renewal',any('Pasif kay' in x and 'renewal' in x for x in chunks),'support',any('905518968319' in x for x in chunks))
print('Running containers')
print(out('docker','ps','--format','{{.Names}} {{.Status}}'))
