#!/bin/sh
set -eu
remote() {
  /usr/bin/ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=5 -o ServerAliveInterval=5 -o ServerAliveCountMax=2 "$@"
}
remote "$1" 'while :; do
  (cd /sys/class/net/pppoe-wan && echo "$(cat ifindex) $(cat statistics/rx_bytes) $(cat statistics/tx_bytes)") || exit
  sleep 2
done' </dev/null | remote "$2" 'mkdir -p /var/run/unifi-feed || exit; while read -r index rx tx; do
  printf "%s %s %s %s\n" "$(date +%s)" "$index" "$rx" "$tx" >/var/run/unifi-feed/wan.new && mv /var/run/unifi-feed/wan.new /var/run/unifi-feed/wan || exit
done'
