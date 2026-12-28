import type { LiveTrafficAnalyticsResponse } from "../../engine/liveAdapter";
import type { NetworkSnapshot } from "../../types/network";
import { fmtBytes } from "../../engine/regionTraffic";
import { vpsUsage } from "../../engine/vpsUsage";

const WATCH_GROUPS: ReadonlyArray<{ group: string; label: string; preferred?: RegExp }> = [
  { group: "Proxies", label: "主代理", preferred: /^HK-/i },
  { group: "AI", label: "AI", preferred: /SanJose-Chain-Reality/i },
  { group: "Claude", label: "Claude", preferred: /Ashburn-Chain-Reality/i },
  { group: "WeChat_HK", label: "WeChat", preferred: /^HK-/i },
  { group: "Apple", label: "Apple" },
];

function resolveGroupLeaf(selections: Record<string, string>, group: string): string {
  let cur = selections[group];
  const seen = new Set<string>([group]);
  while (cur && selections[cur] && !seen.has(cur)) {
    seen.add(cur);
    cur = selections[cur];
  }
  return cur || "";
}

export function VpsUsage({
  data,
  snap,
}: {
  data: LiveTrafficAnalyticsResponse;
  snap?: NetworkSnapshot;
}) {
  const { servers, paths, attributed } = vpsUsage(data.topProxies ?? []);
  const total = data.summary.proxyDown + data.summary.proxyUp;
  const peak = Math.max(1, ...servers.map((s) => s.exit + s.relay));
  const remaining = Math.max(0, total - attributed);

  const selections: Record<string, string> = {};
  for (const g of snap?.proxyGroups ?? []) {
    if (g.name && g.selected) selections[g.name] = g.selected;
  }
  const watched = WATCH_GROUPS.map((w) => {
    const leaf = resolveGroupLeaf(selections, w.group);
    if (!leaf) return null;
    const isFallback = Boolean(w.preferred && !w.preferred.test(leaf));
    return { ...w, leaf, isFallback };
  }).filter((item): item is NonNullable<typeof item> => item !== null);

  const adProvider = snap?.ruleProviders?.find((p) => /adblock/i.test(p.name));
  const rejectRules = (data.topRules ?? []).filter((r) => /adblock|reject/i.test(r.key));
  const rejectConns = rejectRules.reduce((sum, r) => sum + r.conns, 0);

  return (
    <section className="flex min-w-0 flex-col gap-3 border-t border-[var(--u5-hairline)] pt-4 text-[length:var(--u5-fs-sm)] text-[var(--u5-ink-2)]">
      {watched.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="u5-sec-title">核心策略组落点</h2>
            {adProvider && (
              <span className="u5-mono text-[length:var(--u5-fs-xs)] text-[var(--u5-ink-3)]">
                AdBlock {adProvider.ruleCount.toLocaleString()} 条
                {rejectConns > 0 ? ` · ${data.window.toUpperCase()} 拦截 ${rejectConns} 次` : ""}
              </span>
            )}
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {watched.map((w) => (
              <div
                key={w.group}
                className="flex flex-col gap-0.5 rounded-[var(--u5-r-sm)] border border-[var(--u5-hairline)] bg-[var(--u5-subtle)] px-2.5 py-2"
              >
                <div className="flex items-center justify-between gap-1 text-[length:var(--u5-fs-xs)] text-[var(--u5-ink-3)]">
                  <span>{w.label}</span>
                  {w.isFallback && (
                    <span className="font-medium text-[var(--u5-warn)]">已回退</span>
                  )}
                </div>
                <span
                  className={`u5-mono truncate text-[length:var(--u5-fs-xs)] font-semibold ${
                    w.isFallback
                      ? "text-[var(--u5-warn)]"
                      : w.leaf === "DIRECT"
                        ? "text-[var(--u5-ok)]"
                        : "text-[var(--u5-ink)]"
                  }`}
                  title={`${w.group} → ${w.leaf}`}
                >
                  {w.leaf}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="u5-sec-title">VPS 流量估算 · {data.window.toUpperCase()}</h2>
        <span className="u5-mono">代理总量 {fmtBytes(total)}</span>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {servers.map((s) => (
          <div key={s.name} className="min-w-0 space-y-2">
            <div className="flex justify-between font-semibold text-[var(--u5-ink)]">
              <span>{s.name}</span>
              <span className="u5-mono">{fmtBytes(s.exit + s.relay)}</span>
            </div>
            <div className="flex h-2 overflow-hidden rounded-full bg-[var(--u5-subtle)]">
              <div className="bg-[var(--u5-blue)]" style={{ width: (s.exit / peak) * 100 + "%" }} />
              <div className="bg-[var(--u5-ok)]" style={{ width: (s.relay / peak) * 100 + "%" }} />
            </div>
            <div className="flex flex-wrap justify-between gap-1">
              <span>
                <span className="text-[var(--u5-blue)]">●</span> 出口 {fmtBytes(s.exit)}
              </span>
              <span>
                <span className="text-[var(--u5-ok)]">●</span> 中转 {fmtBytes(s.relay)}
              </span>
            </div>
            <div className="u5-mono text-[var(--u5-ink-3)]">
              ↑ {fmtBytes(s.up)}　↓ {fmtBytes(s.down)}
            </div>
          </div>
        ))}
      </div>
      <h3 className="font-semibold text-[var(--u5-ink)]">代理路径</h3>
      {paths.length === 0 && <span>此时段暂无可识别的节点流量</span>}
      {paths.map((p) => (
        <details key={p.key} className="border-b border-[var(--u5-hairline)] pb-2">
          <summary className="cursor-pointer">
            <span className="u5-mono float-right ml-2">{fmtBytes(p.total)}</span>
            71 → {p.chained && <span className="text-[var(--u5-ok)]">香港中转 → </span>}
            <span className="font-medium text-[var(--u5-blue)]">{p.site}出口</span>
            <span className="mt-1 block break-all pl-4 text-[var(--u5-ink-3)]">{p.key}</span>
          </summary>
          <div className="u5-mono pl-4 pt-2">
            {p.chained && <div>中转组 HK_Fallback</div>}
            ↑ {fmtBytes(p.up)}　↓ {fmtBytes(p.down)}　{p.conns} 次连接
          </div>
        </details>
      ))}
      {remaining > 0 && <span>未归属节点 {fmtBytes(remaining)}</span>}
      <p className="text-[length:var(--u5-fs-xs)] leading-relaxed text-[var(--u5-ink-3)]">
        按 Mihomo 上下行估算，路径根据当前配置推断。链式流量在中转和出口各计一次，代理总量只计一次。未含协议开销及其他服务流量，实际计费以服务商为准。
      </p>
    </section>
  );
}
