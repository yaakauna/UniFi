package main

import (
	"encoding/json"
	"log"
	"net"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

type inventoryEntry struct{ IP, Name, Gateway string }

// ax6WanMeta parses the optional "W <ipv4> <ipv6-prefix> <uptime-sec>" line emitted by AX6.
func ax6WanMeta(sample string) (ipv4, ipv6Prefix string, uptimeSec int64) {
	for _, line := range strings.Split(sample, "\n") {
		f := strings.Fields(line)
		if len(f) < 3 || f[0] != "W" {
			continue
		}
		if ip := net.ParseIP(f[1]); ip != nil && ip.To4() != nil {
			ipv4 = ip.To4().String()
		}
		if f[2] != "-" && strings.Contains(f[2], ":") {
			if _, _, err := net.ParseCIDR(f[2]); err == nil {
				ipv6Prefix = f[2]
			}
		}
		if len(f) >= 4 {
			if v, err := strconv.ParseInt(f[3], 10, 64); err == nil && v >= 0 {
				uptimeSec = v
			}
		}
	}
	return ipv4, ipv6Prefix, uptimeSec
}

func inventoryFeed(dir, name string) string {
	path := filepath.Join(dir, name)
	st, err := os.Stat(path)
	if err != nil || time.Since(st.ModTime()) > 65*time.Second || st.Size() > 256*1024 {
		return ""
	}
	data, _ := os.ReadFile(path)
	return string(data)
}

func sourcesIn(sample string) map[string]bool {
	out := map[string]bool{}
	for _, line := range strings.Split(sample, "\n") {
		f := strings.Fields(line)
		if len(f) == 2 && (f[0] == "C" || f[0] == "M") {
			out[f[1]] = true
		}
	}
	return out
}

func mergeInventory(sample string, local map[string]bool, clients map[string]*ClientTelemetry, leased, reachable map[string]bool) {
	ax := sourcesIn(sample)
	axLease := map[string]string{}
	names := map[string]string{}
	for _, line := range strings.Split(sample, "\n") {
		f := strings.Fields(line)
		if len(f) != 4 || (f[0] != "L" && f[0] != "N") {
			continue
		}
		ip := f[1]
		hw, err := net.ParseMAC(f[2])
		if err != nil || len(hw) != 6 || hw[0]&1 != 0 || !strings.HasPrefix(ip, "192.168.31.") || net.ParseIP(ip) == nil || ip == "192.168.31.71" {
			continue
		}
		mac := strings.ToUpper(hw.String())
		if f[0] == "L" && f[3] != "*" {
			names[mac] = f[3]
		}
		c := clients[mac]
		active := f[0] == "N" && (f[3] == "REACHABLE" || f[3] == "DELAY" || f[3] == "PROBE")
		if c != nil && c.IP != ip && (reachable[mac] || local[c.IP] || ax[c.IP] || (f[0] == "N" && !active && !ax[ip] && !local[ip])) {
			continue
		}
		if c == nil || c.IP != ip {
			c = &ClientTelemetry{IP: ip, MAC: mac, Hostname: ip, Interface: "br-lan"}
			clients[mac] = c
		}
		if f[0] == "L" {
			leased[mac] = true
			axLease[mac] = ip
			if f[3] != "*" {
				c.Hostname = f[3]
			}
		}
		if active {
			reachable[mac] = true
			c.Online = true
		}
	}
	for mac, c := range clients {
		ip := c.IP
		if names[mac] != "" && (c.Hostname == "" || c.Hostname == ip) {
			c.Hostname = names[mac]
		}
		c.Gateway = "unknown"
		if ip == "192.168.31.1" {
			continue
		}
		switch {
		case local[ip] && ax[ip]:
			c.Gateway = "both"
		case local[ip]:
			c.Gateway = "71"
		case ax[ip]:
			c.Gateway = "ax6"
		case axLease[mac] == ip:
			c.Gateway = "dhcp"
		}
		if local[ip] || ax[ip] {
			c.Online = true
		}
	}
}

// History never enters the current IP-to-MAC or connection attribution maps.
func retainInventory(path string, list []ClientTelemetry) []ClientTelemetry {
	old, err := os.ReadFile(path)
	saved := map[string]inventoryEntry{}
	if err != nil && !os.IsNotExist(err) {
		return list
	}
	if err == nil && (json.Unmarshal(old, &saved) != nil || saved == nil) {
		return list
	}
	current := map[string]bool{}
	occupied := map[string]bool{}
	dirty := false
	for i := range list {
		c := &list[i]
		current[c.MAC] = true
		occupied[c.IP] = true
		prev := saved[c.MAC]
		if (c.Hostname == "" || c.Hostname == c.IP) && prev.Name != "" && prev.Name != prev.IP {
			c.Hostname = prev.Name
		}
		next := inventoryEntry{c.IP, c.Hostname, c.Gateway}
		if next.Gateway == "unknown" && prev.IP == c.IP {
			next.Gateway = prev.Gateway
			if !c.Online {
				c.Gateway = prev.Gateway
			}
		}
		if next != prev {
			saved[c.MAC] = next
			dirty = true
		}
	}
	for mac, e := range saved {
		if current[mac] {
			continue
		}
		ip := e.IP
		if occupied[ip] {
			ip = ""
		}
		list = append(list, ClientTelemetry{MAC: mac, IP: ip, Hostname: e.Name, Gateway: e.Gateway})
	}
	if dirty {
		data, _ := json.Marshal(saved)
		if err := atomicWriteFile(path, data, 0600); err != nil {
			log.Printf("inventory: %v", err)
		}
	}
	return list
}
