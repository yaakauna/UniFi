#!/bin/sh
# Emit only LAN sources, never remote addresses or ports.
sources() {
  awk '$1=="ipv4" && ($4=="udp" || $6=="ESTABLISHED") && !/UNREPLIED/ {
    for(i=1;i<=NF;i++) if ($i ~ /^src=/) {
      if ($i ~ /^src=192\.168\.31\./ && $(i+1) !~ /^dst=(192\.168\.|10\.|127\.|172\.(1[6-9]|2[0-9]|3[01])\.)/) seen[substr($i,5)]=1
      break
    }
  } END {for(ip in seen) print "C",ip}' /proc/net/nf_conntrack
}
if [ "$1" = local ]; then
  sources
  printf 'Authorization: Bearer %s\n' "$(uci -q get openclash.config.dashboard_password)" |
    curl -q -fsS --max-time 3 -H @- http://127.0.0.1:9090/connections |
    jsonfilter -e '@.connections[*].metadata.sourceIP' |
    awk '/^192\.168\.31\.[0-9]+$/ && !seen[$1]++ {print "M",$1}'
  exit
fi
while :; do
  awk -v now="$(date +%s)" '$1==0 || $1>now {print "L",$3,$2,$4}' /tmp/dhcp.leases
  ip -4 neigh show dev br-lan | awk '$2=="lladdr" && $NF!="FAILED" && $NF!="INCOMPLETE" {print "N",$1,$3,$NF}'
  sources
  w4=$(ubus call network.interface.wan status 2>/dev/null | jsonfilter -e '@["ipv4-address"][0].address' 2>/dev/null || true)
  wup=$(ubus call network.interface.wan status 2>/dev/null | jsonfilter -e '@.uptime' 2>/dev/null || true)
  w6p=$(ubus call network.interface.wan_6 status 2>/dev/null | jsonfilter -e '@["ipv6-prefix"][0].address' 2>/dev/null || true)
  w6m=$(ubus call network.interface.wan_6 status 2>/dev/null | jsonfilter -e '@["ipv6-prefix"][0].mask' 2>/dev/null || true)
  [ -n "$w4$w6p" ] && printf 'W %s %s %s\n' "${w4:--}" "${w6p:+${w6p}/${w6m:-60}}" "${wup:-0}"
  echo END || exit
  sleep 20
done
