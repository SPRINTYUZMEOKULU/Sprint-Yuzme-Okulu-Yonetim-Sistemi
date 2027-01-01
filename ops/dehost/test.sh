#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
export T PATH="$T/bin:$PATH" SHA=1111111111111111111111111111111111111111
mkdir "$T/bin" "$T/state" "$T/state/source.git"
sed -e "s|/etc/sprintos|$T|g;s|/var/lib/sprintos-release|$T/state|g;s|/var/lib/docker|$T|g;s|/proc/meminfo|$T/mem|g;s|0:600|$(id -u):600|g" run > "$T/run"
echo 'MemAvailable: 9000000 kB' > "$T/mem"
echo 'proxy_pass http://127.0.0.1:19280;' > "$T/nginx-production.conf"

printf 'NEXT_PUBLIC_SUPABASE_URL=https://example.org\nNEXT_PUBLIC_SUPABASE_ANON_KEY=test\n' > "$T/production.env"
chmod 600 "$T/production.env"
cat > "$T/bin/git" <<'MOCK'
#!/bin/bash
case "$3" in
rev-parse) echo "$SHA";;
archive) tar -cf - --files-from /dev/null;;
esac
MOCK
cat > "$T/bin/docker" <<'MOCK'
#!/bin/bash
echo "$1 $2" >> "$T/log"
case "$1 $2" in
"inspect -f") if [[ "$3" == *NetworkMode* ]]; then echo host; else echo "$T/nginx-production.conf"; fi;;
"buildx build") [[ $CASE != build ]];;
"ps "*) echo '127.0.0.1:23181->3000/tcp, 127.0.0.1:23182->3000/tcp'
 if [[ $CASE == full ]]; then echo '127.0.0.1:23183->3000/tcp, 127.0.0.1:23184->3000/tcp'; fi;;
"run "*) [[ "$*" == *" -p 127.0.0.1:23183:3000 "* ]] || exit 1;;
"port "*) if [[ $CASE == drift ]]; then echo "127.0.0.1:39999"; else echo "127.0.0.1:23183"; fi;;
esac
MOCK
cat > "$T/bin/curl" <<'MOCK'
#!/bin/bash
if [[ "$*" == *http_code* ]]; then echo 200; exit; fi
if [[ "$*" == *sprintos-version* ]]; then
 if [[ $CASE == mismatch && "$*" == *panel.lara* ]]; then echo stale; else echo "$SHA"; fi
 exit
fi
if [[ "$*" == *" -o "* ]]; then
 if [[ $CASE == candidate && "$*" == *23183* ]]; then exit 1; fi
 echo 'SPRINT "/_next/static/app.js"' > "${!#}"
fi
MOCK
printf '#!/bin/sh\necho Filesystem; echo x x x 20000000\n' > "$T/bin/df"
printf '#!/bin/sh\nexit 0\n' > "$T/bin/sleep"
chmod +x "$T"/bin/*
if bash "$T/run" 2>/dev/null; then exit 1; fi
test ! -e "$T/log"
echo 'PASS no implicit deployment'
bash "$T/run" check "$T/state/source.git"
if grep -q '^run ' "$T/log"; then exit 1; fi
echo 'PASS check only'
for CASE in build full drift candidate mismatch; do
 export CASE
 if bash "$T/run" publish "$T/state/source.git"; then exit 1; fi
 grep -q ':19280;' "$T/nginx-production.conf"
 test ! -e "$T/state/current"
 test -s "$T/state/failed"
 rm "$T/state/failed"
 echo "PASS $CASE"
done
export CASE=success
bash "$T/run" publish "$T/state/source.git"
grep -q ':23183;' "$T/nginx-production.conf"
test "$(cat "$T/state/current")" = "$SHA"
echo 'PASS success'
bash "$T/run" publish "$T/state/source.git"
test "$(grep -c '^run ' "$T/log")" = 4
echo 'PASS no duplicate'
bash "$T/run" rollback
grep -q ':19280;' "$T/nginx-production.conf"
test -f "$T/state/paused"
echo 'PASS rollback'
