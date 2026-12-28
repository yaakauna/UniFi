import type { LiveTrafficAnalyticsResponse } from "../../engine/liveAdapter";
import { fmtBytes } from "../../engine/regionTraffic";
import { vpsUsage } from "../../engine/vpsUsage";

export function VpsUsage({ data }: { data: LiveTrafficAnalyticsResponse }) {
  const { servers, paths, attributed } = vpsUsage(data.topProxies ?? []);
  const total = data.summary.proxyDown + data.summary.proxyUp;
  const peak = Math.max(1, ...servers.map(s => s.exit + s.relay));
  const remaining = Math.max(0, total - attributed);
  return (
    <section className="flex min-w-0 flex-col gap-3 border-t border-[var(--u5-hairline)] pt-4 text-[length:var(--u5-fs-sm)] text-[var(--u5-ink-2)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="u5-sec-title">VPS 流量估算 · {data.window.toUpperCase()}</h2>
        <span className="u5-mono">代理总量 {fmtBytes(total)}</span>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {servers.map(s => (
          <div key={s.name} className="min-w-0 space-y-2">
            <div className="flex justify-between font-semibold text-[var(--u5-ink)]">
              <span>{s.name}</span><span className="u5-mono">{fmtBytes(s.exit + s.relay)}</span>
            </div>
            <div className="flex h-2 overflow-hidden rounded-full bg-[var(--u5-subtle)]">
              <div className="bg-[var(--u5-blue)]" style={{width: s.exit / peak * 100 + "%"}} />
              <div className="bg-[var(--u5-ok)]" style={{width: s.relay / peak * 100 + "%"}} />
            </div>
            <div className="flex flex-wrap justify-between gap-1">
              <span><span className="text-[var(--u5-blue)]">●</span> 出口 {fmtBytes(s.exit)}</span>
              <span><span className="text-[var(--u5-ok)]">●</span> 中转 {fmtBytes(s.relay)}</span>
            </div>
            <div className="u5-mono text-[var(--u5-ink-3)]">↓ {fmtBytes(s.down)}　↑ {fmtBytes(s.up)}</div>
          </div>
        ))}
      </div>
      <h3 className="font-semibold text-[var(--u5-ink)]">代理路径</h3>
      {paths.length === 0 && <span>此时段暂无可识别的节点流量</span>}
      {paths.map(p => (
        <details key={p.key} className="border-b border-[var(--u5-hairline)] pb-2">
          <summary className="cursor-pointer">
            <span className="u5-mono float-right ml-2">{fmtBytes(p.total)}</span>
            71 → {p.chained && <span className="text-[var(--u5-ok)]">香港中转 → </span>}
            <span className="font-medium text-[var(--u5-blue)]">{p.site}出口</span>
            <span className="mt-1 block break-all pl-4 text-[var(--u5-ink-3)]">{p.key}</span>
          </summary>
          <div className="u5-mono pl-4 pt-2">
            {p.chained && <div>中转组 HK_Fallback</div>}
            ↓ {fmtBytes(p.down)}　↑ {fmtBytes(p.up)}　{p.conns} 次连接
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
