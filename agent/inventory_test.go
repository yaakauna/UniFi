package main

import (
	"path/filepath"
	"testing"
)

func TestInventoryHistory(t *testing.T) {
	path := filepath.Join(t.TempDir(), "devices.json")
	ip := "192.168.31.124"
	mac := "02:00:00:00:00:01"
	clients := map[string]*ClientTelemetry{}
	sample := "L " + ip + " " + mac + " iPad\nN " + ip + " " + mac + " STALE"
	mergeInventory(sample, nil, clients, map[string]bool{}, map[string]bool{})
	c := clients[mac]
	if c.Online || c.Gateway != "dhcp" {
		t.Fatal(c)
	}
	mergeInventory(sample+"\nC "+ip, map[string]bool{ip: true}, clients, map[string]bool{}, map[string]bool{})
	if !c.Online || c.Gateway != "both" || len(clients) != 1 {
		t.Fatal(c)
	}
	retainInventory(path, []ClientTelemetry{*c})
	offline := retainInventory(path, nil)
	if len(offline) != 1 || offline[0].Online || offline[0].Hostname != "iPad" {
		t.Fatal(offline)
	}
	next := retainInventory(path, []ClientTelemetry{{MAC: "02:00:00:00:00:02", IP: ip, Online: true}})
	if len(next) != 2 || next[1].IP != "" || next[1].Online {
		t.Fatal(next)
	}
}

func TestInventoryLeaseWithActiveStaticAddress(t *testing.T) {
	mac := "02:00:00:00:00:01"
	ip := "192.168.31.43"
	clients := map[string]*ClientTelemetry{mac: {IP: ip, MAC: mac, Hostname: ip}}
	mergeInventory("L 192.168.31.226 "+mac+" iPhone", map[string]bool{ip: true}, clients, map[string]bool{}, map[string]bool{})
	if c := clients[mac]; c.IP != ip || c.Hostname != "iPhone" || c.Gateway != "71" {
		t.Fatal(c)
	}
}

func TestAX6WanMeta(t *testing.T) {
	w4, w6, up := ax6WanMeta("L 192.168.31.124 02:00:00:00:00:01 iPad\nW 10.21.195.125 2001:db8:abcd::/60 73595\n")
	if w4 != "10.21.195.125" || w6 != "2001:db8:abcd::/60" || up != 73595 {
		t.Fatalf("unexpected wan meta: %q %q %d", w4, w6, up)
	}
	w4, w6, up = ax6WanMeta("W - - 0\n")
	if w4 != "" || w6 != "" || up != 0 {
		t.Fatalf("expected empty wan meta, got %q %q %d", w4, w6, up)
	}
}
