from pathlib import Path
import subprocess
p=Path("ops/dehost/portal.patch").read_text()
s=Path("app/veliler/portal-credential-manager.tsx").read_text().splitlines()
a=next(i for i,v in enumerate(s) if 'return <section className="portalCredentialManager"' in v)
assert 'Portal' in s[a+1] and 'WhatsApp' in s[a+2] and 'onClick={share}' in s[a+5] and 'shareGuide' in s[a+5]
i=p.index('@@ -166,7')
j=p.index('@@ -176',i)
changes=[v[1:] for v in p[i:j].splitlines() if v.startswith('+')]
assert len(changes)==3
new=[s[a],changes[0],changes[1],s[a+3],s[a+4],changes[2],s[a+6]]
h='@@ -166,7 +74,7 @@\n'+' '+s[a]+'\n'+''.join('-'+x+'\n' for x in s[a+1:a+6])+''.join('+'+x+'\n' for x in new[1:6])+' '+s[a+6]+'\n'
subprocess.run(['git','apply','--index','-'],input=(p[:i]+h+p[j:]).encode(),check=True)
