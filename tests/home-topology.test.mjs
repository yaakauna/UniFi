import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

let graph;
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
