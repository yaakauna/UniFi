#!/bin/sh
set -eu
export HOME=/root
dir=/var/run/unifi-feed
mkdir -p "$dir"
if [ "$1" = local ]; then
  while :; do
    /bin/sh /usr/share/unifi/inventory.sh local >"$dir/local.new"
    mv "$dir/local.new" "$dir/local"
    sleep 20
  done
fi
pipe="$dir/devices.$$.pipe"
mkfifo -m 600 "$pipe"
cleanup() {
  if [ -n "${child:-}" ]; then kill "$child" 2>/dev/null || true; fi
  rm -f "$pipe" "$dir/devices.new"
}
trap cleanup EXIT
trap 'exit 0' TERM INT
while :; do
  rm -f "$dir/devices.new"
  dbclient -T -K 10 -I 55 -i /root/.ssh/unifi_devices "root@$1" inventory </dev/null >"$pipe" &
  child=$!
  while IFS= read -r line; do
    if [ "$line" = END ]; then
      mv "$dir/devices.new" "$dir/devices"
    else
      printf '%s\n' "$line" >>"$dir/devices.new"
    fi
  done <"$pipe"
  wait "$child" || true
  child=
  sleep 5
done
