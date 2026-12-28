#!/bin/sh
set -eu
export HOME=/root
dir=/var/run/unifi-feed
mkdir -p "$dir"
while :; do
    dbclient -T -K 10 -I 40 -i /root/.ssh/unifi_ts "$1" status </dev/null |
    while IFS= read -r sample; do
        printf '%s\n' "$sample" >"$dir/ts.new"
        mv "$dir/ts.new" "$dir/ts"
    done
    sleep 10
done
