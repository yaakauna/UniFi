#!/bin/sh
set -eu
export HOME=/root
dir=/var/run/unifi-feed
mkdir -p "$dir"
while :; do
    dbclient -T -K 5 -I 12 -i /root/.ssh/unifi_wan "root@$1" wan </dev/null |
    while read -r index rx tx; do
        case "$index:$rx:$tx" in *[!0-9:]*|:*|*::*|*:) continue ;; esac
        printf '%s %s %s %s\n' "$(date +%s)" "$index" "$rx" "$tx" >"$dir/direct.new"
        mv "$dir/direct.new" "$dir/wan"
    done
    sleep 5
done
