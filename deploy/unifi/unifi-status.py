"""Export aggregate local Tailscale status only, over a restricted SSH session."""
import json
import subprocess
import time

while True:
    data = json.loads(subprocess.check_output(
        ["/usr/bin/tailscale", "status", "--json"], timeout=6))
    node = data.get("Self") or {}
    online = [p for p in (data.get("Peer") or {}).values() if p.get("Online")]
    active = [p for p in online if p.get("Active")]
    print(json.dumps({
        "online": data.get("BackendState") == "Running" and bool(node.get("Online")),
        "ip": next(iter(node.get("TailscaleIPs") or []), ""),
        "version": data.get("Version", "").split("-")[0],
        "subnet": ", ".join(node.get("PrimaryRoutes") or []),
        "exitNode": bool(node.get("ExitNodeOption")),
        "peersOnline": len(online),
        "directPeers": sum(bool(p.get("CurAddr")) for p in active),
        "relayPeers": sum(not p.get("CurAddr") and bool(p.get("Relay")) for p in active),
    }), flush=True)
    time.sleep(15)
