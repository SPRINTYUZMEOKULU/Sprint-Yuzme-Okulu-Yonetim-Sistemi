#!/bin/bash
set -eu
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
warn(){ logger -p daemon.warning -t sprintos-watch -- "$*"; echo "$*"; }
disk=$(df -P / | awk 'NR==2{print $5+0}')
ram=$(awk '/^MemAvailable:/{print int($2/1024)}' /proc/meminfo)
swap=$(awk '/^SwapFree:/{print int($2/1024)}' /proc/meminfo)
if ((disk>=85 || ram<2048 || swap<512)); then warn "Disk $disk% RAM available $ram MiB swap free $swap MiB"; fi
proxy(){ docker exec sprintos-dehost-edge grep proxy_pass /etc/nginx/nginx.conf; }
route=$(proxy)
[[ "$route" =~ ^[[:space:]]*proxy_pass[[:space:]]http://127\.0\.0\.1:(19[0-9]{3})\;[[:space:]]*$ ]] || { warn "Unexpected proxy"; exit 1; }
port=${BASH_REMATCH[1]}
rows=$(docker ps --format '{{.Names}} {{.Image}} {{.Ports}}' | awk '$1~/^sprintos-ui-[a-f0-9]{7}$/ && $2=="sprintos-ui:" substr($1,13) && $3~/^127[.]0[.]0[.]1:19[0-9]{3}->3000[/]tcp$/ {print $1,substr($3,11,5)}')
read -r live current <<< "$rows"
[[ "$current" == "$port" ]] || { warn "Latest UI not serving yet"; exit 0; }
curl -fsS --max-time 10 -o /dev/null "http://127.0.0.1:$port/veli-paneli" || { warn "UI unavailable"; exit 1; }
count=0
while read -r name p; do
  ((++count))
  ((count>2)) || continue
  [[ "$p" != "$port" ]] || continue
  # Only retire a release explicitly opted in at deployment.
  info=$(docker inspect -f '{{index .Config.Labels "sprintos.retire"}} {{len .Mounts}} {{.State.StartedAt}}' "$name")
  [[ "$info" == "yes 0 "* ]] || { warn "Check old UI $name"; continue; }
  since=$(date -d "${info##* }" +%s)
  (( $(date +%s)-since > 3600 )) || continue
  sockets=$(ss -Htn state established "sport = :$p or dport = :$p")
  [[ -z "$sockets" && "$(proxy)" == "$route" ]] || continue
  docker stop -t 30 "$name"
done <<< "$rows"
