import { test } from "node:test";
import assert from "node:assert/strict";
import { vpsUsage } from "../src/engine/vpsUsage.ts";

test("chain counts once globally and once at each VPS", () => {
  const rows = ["HK-Hy2","SanJose-Chain-Reality","Ashburn-Chain-Reality","Ashburn-Direct-Hy2","unknown","DIRECT"].map(key => ({
    key, isProxy:key !== "DIRECT", down:80, up:20,total:100,conns:1
  }));
  const { servers, paths, attributed } = vpsUsage(rows);
  assert.equal(attributed, 400);
  assert.equal(paths.length,4);
  assert.deepEqual(servers.map(s => [s.exit,s.relay,s.down,s.up]),[[100,200,240,60],[100,0,80,20],[200,0,160,40]]);
});
