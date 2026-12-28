import type { LiveTrafficRankRow } from "./api/telemetryApi";

const sites = ["香港", "圣何塞", "阿什本"] as const;
type Site = typeof sites[number];

// Mihomo omits dialer-proxy from chains. Only these two configured exits use HK_Fallback.
function route(key: string): [Site, boolean] | undefined {
  if (/^HK-(Hy2|VLESS_)/i.test(key)) return ["香港", false];
  const match = /^(SanJose|Ashburn)-(Chain-Reality|Direct-Hy2|Direct-Reality)$/i.exec(key);
  if (match) return [match[1].toLowerCase() === "sanjose" ? "圣何塞" : "阿什本", match[2].toLowerCase() === "chain-reality"];
}

export function vpsUsage(rows: LiveTrafficRankRow[]) {
  const servers = sites.map(name => ({ name, exit: 0, relay: 0, down: 0, up: 0 }));
  const paths = [];
  let attributed = 0;
  for (const row of rows) {
    if (!row.isProxy || !(row.total > 0)) continue;
    const match = route(row.key);
    if (!match) continue;
    const [site, chained] = match;
    const exit = servers[sites.indexOf(site)];
    exit.exit += row.total;
    exit.down += row.down;
    exit.up += row.up;
    if (chained) {
      servers[0].relay += row.total;
      servers[0].down += row.down;
      servers[0].up += row.up;
    }
    attributed += row.total;
    paths.push({ ...row, site, chained });
  }
  return { servers, attributed, paths: paths.sort((a,b) => b.total - a.total) };
}
