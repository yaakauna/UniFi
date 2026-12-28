import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

let graph;
let norm;
let baseSnap;
let history;
let vite;

test.before(async () => {
  vite = await createServer({
    configFile: false,
    appType: "custom",
    optimizeDeps: { noDiscovery: true },
    esbuild: { jsx: "automatic" },
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  });
  graph = await vite.ssrLoadModule("/src/features/topology/homeGraph.ts");
  norm = await vite.ssrLoadModule("/src/engine/normalize/clientsAndPorts.ts");
  baseSnap = await vite.ssrLoadModule("/src/engine/normalize/baseSnapshot.ts");
  history = await vite.ssrLoadModule("/src/features/clients/useClientsHistory.ts");
});

test.after(() => vite.close());

test("Mac mini to WAN traverses Mesh backhaul, switch, Proxmox 1 OpenWrt, and AX6 when routed via .71", () => {
  const hops = graph.route("mac", "wan", true);
  assert.deepEqual(hops, [
    "mac",
    "mesh",
    "ap",
    "sw",
    "pve",
    "ow",
    "pve",
    "sw",
    "ax",
    "ont",
  ]);
  assert.equal(graph.isEdgeInPath(hops, "mesh"), true);
  assert.equal(graph.isEdgeInPath(hops, "ow"), true);
  assert.equal(graph.isEdgeInPath(hops, "ax"), true);
  assert.deepEqual(graph.activeBusColumns(hops), { left: true, right: true });
});

test("Mac mini to Plex stays on the LAN and bypasses AX6 and OpenWrt", () => {
  const hops = graph.route("mac", "plex", true);
  assert.deepEqual(hops, ["mac", "mesh", "ap", "sw", "pve", "plex"]);
  assert.equal(hops.includes("ax"), false);
  assert.equal(hops.includes("ow"), false);
  assert.deepEqual(graph.activeBusColumns(hops), { left: true, right: true });
});

test("Direct AX6 device routes straight from switch to AX6 and ONT without OpenWrt", () => {
  const hops = graph.route("backup", "wan", false);
  assert.deepEqual(hops, ["backup", "sw", "ax", "ont"]);
  assert.equal(hops.includes("ow"), false);
  assert.deepEqual(graph.activeBusColumns(hops), { left: false, right: false });
});

test("Proxmox 1 and Proxmox 2 guest inventories match cabling record and resolve dynamic LAN prefix", () => {
  assert.deepEqual(
    graph.pveGuests.map((g) => g.id),
    ["ow", "plex", "ts", "ct", "ha"],
  );
  assert.deepEqual(
    graph.backupGuests.map((g) => g.id),
    ["sandbox", "ct2"],
  );
  const prefix = graph.resolveLanPrefix("10.0.10.71", []);
  assert.equal(prefix, "10.0.10.");
  assert.equal(graph.nodeIp(graph.byId("mac"), prefix), "10.0.10.39");
  assert.equal(graph.nodeIp(graph.byId("sw"), prefix), "");
});

test("Any device outside PVE guests, Mac mini, and core infra defaults to Xiaomi AX6000", () => {
  // PVE 1 guests (.71, .254, .154, .28, .189), PVE 2 guests (.27, .29), Mac mini (.39), core infra (.1, .2, .25, .76, .239)
  for (const oct of [1, 2, 25, 27, 28, 29, 39, 71, 76, 154, 189, 239, 254]) {
    assert.equal(graph.isAx6000AttachedClient(`10.0.0.${oct}`), false, `expected .${oct} to be fixed`);
  }
  // Wireless / newly discovered / unknown-IP clients all attach to AX6000
  for (const ip of ["10.0.0.43", "10.0.0.124", "10.0.0.172", "10.0.0.211", "10.0.0.249", ""]) {
    assert.equal(graph.isAx6000AttachedClient(ip), true, `expected ${ip || "(empty)"} to attach under AX6000`);
  }
  assert.deepEqual(graph.route("ap", "wan", false), ["ap", "sw", "ax", "ont"]);
  assert.deepEqual(graph.route("ap", "wan", true), ["ap", "sw", "pve", "ow", "pve", "sw", "ax", "ont"]);
  assert.deepEqual(graph.route("ap", "plex", true), ["ap", "sw", "pve", "plex"]);
});

test("Client proxy policy reflects gateway instead of forcing rule for AX6 direct devices", () => {
  const base = baseSnap.createLiveBaseSnapshot();
  const clients = norm.normalizeClients(base, {
    timestamp: 1000,
    mihomo: { mode: "rule" },
    clients: [
      { mac: "02:00:00:00:00:01", ip: "10.0.0.172", gateway: "ax6", online: true },
      { mac: "02:00:00:00:00:02", ip: "10.0.0.124", gateway: "dhcp", online: true },
      { mac: "02:00:00:00:00:03", ip: "10.0.0.39", gateway: "71", online: true },
      { mac: "02:00:00:00:00:04", ip: "10.0.0.254", gateway: "both", online: true },
      { mac: "02:00:00:00:00:05", ip: "10.0.0.240", gateway: "unknown", online: true },
    ],
  });
  const byIp = Object.fromEntries(clients.map((c) => [c.ip, c.policy]));
  assert.equal(byIp["10.0.0.172"], "direct");
  assert.equal(byIp["10.0.0.124"], "direct");
  assert.equal(byIp["10.0.0.39"], "rule");
  assert.equal(byIp["10.0.0.254"], "mixed");
  assert.equal(byIp["10.0.0.240"], "unknown");
  assert.equal(history.formatPolicyLabel("direct"), "直连");
  assert.equal(history.formatPolicyLabel("rule"), "智能分流");
  assert.equal(history.formatPolicyLabel("unknown"), "—");
});

test("Wi-Fi devices routed through .71 still normalize as Wi-Fi under Xiaomi AX6000", () => {
  const base = baseSnap.createLiveBaseSnapshot();
  const clients = norm.normalizeClients(base, {
    timestamp: 1000,
    mihomo: { mode: "rule" },
    clients: [
      { mac: "02:00:00:00:00:11", ip: "10.0.0.43", gateway: "71", band: "wired", uplinkNode: "router", online: true },
      { mac: "02:00:00:00:00:12", ip: "10.0.0.211", gateway: "71", band: "wired", uplinkNode: "router", online: true },
      { mac: "02:00:00:00:00:13", ip: "10.0.0.39", gateway: "71", band: "wired", uplinkNode: "router", online: true },
      { mac: "02:00:00:00:00:14", ip: "10.0.0.254", gateway: "71", band: "wired", uplinkNode: "router", online: true },
      { mac: "02:00:00:00:00:15", ip: "10.0.0.239", gateway: "ax6", band: "wired", uplinkNode: "router", online: true },
    ],
  });
  const byIp = Object.fromEntries(clients.map((c) => [c.ip, c]));
  assert.equal(byIp["10.0.0.43"].band, "wifi");
  assert.equal(byIp["10.0.0.43"].uplinkLabel, "小米 AX6000");
  assert.equal(byIp["10.0.0.211"].band, "wifi");
  assert.equal(byIp["10.0.0.211"].uplinkLabel, "小米 AX6000");
  assert.equal(byIp["10.0.0.39"].band, "wired");
  assert.equal(byIp["10.0.0.39"].uplinkLabel, "小米 AX3000 (有线)");
  assert.equal(byIp["10.0.0.254"].band, "wired");
  assert.equal(byIp["10.0.0.254"].uplinkLabel, "Proxmox 1 (vmbr0)");
  assert.equal(byIp["10.0.0.239"].band, "wifi");
  assert.equal(history.formatBandLabel(byIp["10.0.0.43"]), "Wi-Fi");
});
