import { tr } from "../../i18n/index.ts";
import type { ClientDevice } from "../../types/network";
import { DeviceIcon } from "../../components/DeviceIcon";
import { HardwareGlyph } from "../../components/HardwareGlyph";
import { IconChevronDown, IconChevronRight } from "../../components/v5/KubaiIcons";
import { UniFiSelect, fmtCompactRate } from "../../components/v5/UniFiPrimitives";
import {
  backupGuests,
  byId,
  pveGuests,
  type HomeTopologyNode,
  type NodeId,
  type RouteTarget,
} from "./homeGraph";

export type NodeStatus = "online" | "offline" | "unmonitored";

export function gatewayLabel(c: ClientDevice): string {
  switch (c.gateway) {
    case "ax6":
      return tr("AX6 · 主路由");
    case "dhcp":
      return tr("AX6 · DHCP 推断");
    case "71":
      return tr("OpenWrt · 旁路由");
    case "both":
      return tr("两边均有记录");
    default:
      return tr("网关未知");
  }
}

export function statusLabel(state: NodeStatus): string {
  if (state === "online") return tr("在线");
  if (state === "offline") return tr("离线");
  return tr("未采样");
}

export interface TopologyNodeCardProps {
  node: HomeTopologyNode;
  title: string;
  ipStr: string;
  state: NodeStatus;
  note?: string;
  client?: ClientDevice;
  isHot: boolean;
  interactive: boolean;
  onClick: () => void;
  hostSummary?: {
    onlineCount: number;
    totalCount: number;
    expanded: boolean;
    onToggle: () => void;
  };
}

export function TopologyNodeCard({
  node,
  title,
  ipStr,
  state,
  note,
  client,
  isHot,
  interactive,
  onClick,
  hostSummary,
}: TopologyNodeCardProps) {
  const isGuest = node.parent === "pve" || node.parent === "backup";
  const tx = client?.txMbps ?? 0;
  const rx = client?.rxMbps ?? 0;
  return (
    <div
      role={interactive ? "button" : undefined}
      tabIndex={interactive ? 0 : undefined}
      onClick={interactive ? onClick : undefined}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      title={`${title} · ${note ?? statusLabel(state)}${ipStr ? ` · ${ipStr}` : ""}`}
      className={`ht-node ${interactive ? "is-interactive" : ""} ${isHot ? "is-hot" : ""} ${state === "offline" ? "is-off" : ""}`}
    >
      <div className="ht-node-head">
        <span className="ht-node-icon">
          {client ? (
            <DeviceIcon
              kind={client.kind}
              mac={client.mac}
              ip={client.ip}
              name={title}
              size={isGuest ? 22 : 26}
              dim={state === "offline"}
            />
          ) : (
            <HardwareGlyph kind={node.glyph} size="xs" />
          )}
        </span>
        <div className="ht-node-meta">
          <div className="ht-node-title">
            <span className="ht-node-title-text">{title}</span>
            <span className="ht-dot" data-state={state} />
          </div>
          <div className="ht-node-sub u5-mono">
            {node.octet != null ? `.${node.octet} · ` : ""}
            {node.role}
          </div>
          {client && client.online && (tx > 0.005 || rx > 0.005) && (
            <div className="u5-mono mt-0.5 flex items-center gap-2 text-[length:var(--u5-fs-xs)]">
              <span className="text-[var(--rate-up)]">↑ {fmtCompactRate(tx)}</span>
              <span className="text-[var(--rate-down)]">↓ {fmtCompactRate(rx)}</span>
            </div>
          )}
        </div>
      </div>

      {hostSummary && (
        <button
          type="button"
          className="ht-node-toggle"
          aria-expanded={hostSummary.expanded}
          onClick={(e) => {
            e.stopPropagation();
            hostSummary.onToggle();
          }}
        >
          <span>
            {hostSummary.onlineCount}/{hostSummary.totalCount} {tr("虚拟机 / 容器")}
          </span>
          {hostSummary.expanded ? <IconChevronDown size={13} /> : <IconChevronRight size={13} />}
        </button>
      )}
    </div>
  );
}

export function ClientGrid({
  clients,
  onSelectClient,
}: {
  clients: ClientDevice[];
  onSelectClient: (id: string) => void;
}) {
  if (clients.length === 0) {
    return (
      <div className="rounded-[var(--u5-r-md)] border border-[var(--u5-hairline)] bg-[var(--u5-subtle)] px-4 py-5 text-center text-[length:var(--u5-fs-sm)] text-[var(--u5-ink-3)]">
        {tr("没有匹配的终端")}
      </div>
    );
  }
  return (
    <div className="ht-list">
      {clients.map((c) => {
        const displayName = c.alias || c.name || c.ip || c.mac;
        const tx = c.txMbps ?? 0;
        const rx = c.rxMbps ?? 0;
        const hasRate = c.online && (tx > 0.005 || rx > 0.005);
        return (
          <button
            key={c.id}
            type="button"
            onClick={() => onSelectClient(c.id)}
            className={`ht-client-row ${c.online ? "" : "is-off"}`}
          >
            <DeviceIcon kind={c.kind} mac={c.mac} ip={c.ip} name={displayName} size={28} dim={!c.online} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[length:var(--u5-fs-base)] font-medium text-[var(--u5-ink)]">
                <span className="truncate">{displayName}</span>
                <span className="ht-dot" data-state={c.online ? "online" : "offline"} />
              </div>
              <div className="u5-mono mt-0.5 truncate text-[length:var(--u5-fs-xs)] text-[var(--u5-ink-2)]">
                {c.ip || c.mac} · {gatewayLabel(c)}
              </div>
              {hasRate && (
                <div className="u5-mono mt-0.5 flex items-center gap-2 text-[length:var(--u5-fs-xs)]">
                  <span className="text-[var(--rate-up)]">↑ {fmtCompactRate(tx)}</span>
                  <span className="text-[var(--rate-down)]">↓ {fmtCompactRate(rx)}</span>
                </div>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}

export function LogicalOverview({
  lanPrefix,
  counts,
}: {
  lanPrefix: string;
  counts: { via71: number; viaAx6: number; both: number; unknown: number };
}) {
  const subnet = lanPrefix ? `${lanPrefix}0/24` : "LAN /24";
  const axIp = lanPrefix ? `${lanPrefix}1` : ".1";
  const owIp = lanPrefix ? `${lanPrefix}71` : ".71";
  const pveIp = lanPrefix ? `${lanPrefix}76` : ".76";
  const backupIp = lanPrefix ? `${lanPrefix}25` : ".25";

  return (
    <div className="ht-logic-grid">
      <section className="ht-logic-card">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HardwareGlyph kind="router-ap" size="xs" />
            <span className="text-[length:var(--u5-fs-base)] font-semibold text-[var(--u5-ink)]">
              {tr("IPv4 主路由直连")}
            </span>
          </div>
          <span className="u5-badge bg-[var(--u5-subtle)] text-[var(--u5-ink-2)]">
            {counts.viaAx6} {tr("台")}
          </span>
        </div>
        <div className="u5-mono text-[length:var(--u5-fs-sm)] text-[var(--u5-ink)]">
          {tr("普通 / IoT 终端")} → Redmi AX6 ({axIp}) → {tr("互联网")}
        </div>
        <div className="text-[length:var(--u5-fs-xs)] text-[var(--u5-ink-2)]">
          {tr("默认由 AX6 提供 DHCP ({0})、DNS 与 PPPoE / NSS 硬件转发。", subnet)}
        </div>
      </section>

      <section className="ht-logic-card">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HardwareGlyph kind="proxy-node" size="xs" />
            <span className="text-[length:var(--u5-fs-base)] font-semibold text-[var(--u5-ink)]">
              {tr("IPv4 旁路由代理")}
            </span>
          </div>
          <span className="u5-badge bg-[var(--u5-blue-soft)] text-[var(--u5-blue)]">
            {counts.via71 + counts.both} {tr("台")}
          </span>
        </div>
        <div className="u5-mono text-[length:var(--u5-fs-sm)] text-[var(--u5-ink)]">
          {tr("指定终端")} → OpenWrt ({owIp}) → AX6 ({axIp}) → {tr("互联网")}
        </div>
        <div className="text-[length:var(--u5-fs-xs)] text-[var(--u5-ink-2)]">
          {tr("网关与 DNS 指向 .71，经 OpenClash / Mihomo 分流，再由 AX6 统一出网。")}
        </div>
      </section>

      <section className="ht-logic-card">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HardwareGlyph kind="docker" size="xs" />
            <span className="text-[length:var(--u5-fs-base)] font-semibold text-[var(--u5-ink)]">
              {tr("IPv6 与虚拟机归属")}
            </span>
          </div>
          <span className="u5-badge bg-[var(--u5-subtle)] text-[var(--u5-ink-2)]">
            {pveGuests.length + backupGuests.length} VM/CT
          </span>
        </div>
        <div className="u5-mono text-[length:var(--u5-fs-sm)] text-[var(--u5-ink)]">
          PVE 1 ({pveIp}) · {pveGuests.length} · PVE 2 ({backupIp}) · {backupGuests.length}
        </div>
        <div className="text-[length:var(--u5-fs-xs)] text-[var(--u5-ink-2)]">
          {tr("IPv6 RA/SLAAC 与 RDNSS 统一由 AX6 通告，同网段互访无需经过路由器。")}
        </div>
      </section>
    </div>
  );
}

export function PathInspectorPanel({
  source,
  target,
  sourceOptions,
  targetOptions,
  onSourceChange,
  onTargetChange,
  routeBasisNote,
  gwUncertain,
  activePath,
  displayNameOf,
}: {
  source: NodeId;
  target: RouteTarget;
  sourceOptions: Array<{ value: NodeId; label: string; icon?: React.ReactNode }>;
  targetOptions: Array<{ value: RouteTarget; label: string; icon?: React.ReactNode }>;
  onSourceChange: (next: NodeId) => void;
  onTargetChange: (next: RouteTarget) => void;
  routeBasisNote: string;
  gwUncertain: boolean;
  activePath: NodeId[];
  displayNameOf: (node: HomeTopologyNode) => string;
}) {
  return (
    <section className="ht-panel">
      <div className="ht-path-bar">
        <span className="text-[length:var(--u5-fs-sm)] font-medium text-[var(--u5-ink-2)]">
          {tr("起点")}
        </span>
        <UniFiSelect
          ariaLabel={tr("选择起点设备")}
          value={source}
          onChange={onSourceChange}
          options={sourceOptions}
          className="min-w-[176px]"
        />
        <span className="text-[var(--u5-ink-3)]">→</span>
        <span className="text-[length:var(--u5-fs-sm)] font-medium text-[var(--u5-ink-2)]">
          {tr("终点")}
        </span>
        <UniFiSelect
          ariaLabel={tr("选择终点目标")}
          value={target}
          onChange={onTargetChange}
          options={targetOptions}
          className="min-w-[164px]"
        />
        <span className="u5-badge bg-[var(--u5-subtle)] text-[var(--u5-ink-2)]">
          {routeBasisNote}
        </span>
      </div>

      {!gwUncertain && activePath.length > 0 && (
        <div className="ht-hops" aria-label={tr("通信路径节点")}>
          {activePath.map((id, idx) => {
            const prev = activePath[idx - 1];
            const isAirHop = (prev === "ap" && id === "mesh") || (prev === "mesh" && id === "ap");
            return (
              <span key={`${id}-${idx}`} className="inline-flex items-center gap-1.5">
                {idx > 0 && (
                  <span className={`ht-hop-sep ${isAirHop ? "is-air" : ""}`}>
                    {isAirHop ? "⇢" : "→"}
                  </span>
                )}
                <span className="ht-hop-chip">{displayNameOf(byId(id))}</span>
              </span>
            );
          })}
          {target === "wan" && (
            <span className="inline-flex items-center gap-1.5">
              <span className="ht-hop-sep">→</span>
              <span className="ht-hop-chip">{tr("互联网")}</span>
            </span>
          )}
        </div>
      )}
    </section>
  );
}

export function TopologyLegend() {
  return (
    <div className="ht-legend">
      <span className="ht-legend-item">
        <span className="ht-dot" data-state="online" />
        {tr("在线")}
      </span>
      <span className="ht-legend-item">
        <span className="ht-dot" data-state="unmonitored" />
        {tr("未采样")}
      </span>
      <span className="ht-legend-item">
        <span className="ht-dot" data-state="offline" />
        {tr("离线")}
      </span>
      <span className="ht-legend-item">
        <span className="ht-legend-line" />
        {tr("有线（接线记录）")}
      </span>
      <span className="ht-legend-item">
        <span className="ht-legend-line is-air" />
        {tr("无线回程")}
      </span>
      <span className="ht-legend-item">
        <span className="ht-legend-line is-vm" />
        {tr("虚拟机桥接")}
      </span>
    </div>
  );
}

export function PhysicalTopologyMap({
  trunkHot,
  busHot,
  pveExpanded,
  backupExpanded,
  renderCard,
  renderBranch,
}: {
  trunkHot: boolean;
  busHot: { left: boolean; right: boolean };
  pveExpanded: boolean;
  backupExpanded: boolean;
  renderCard: (id: NodeId) => React.ReactNode;
  renderBranch: (id: NodeId) => React.ReactNode;
}) {
  return (
    <>
      <div className="ht-map">
        <div className={`ht-trunk ${trunkHot ? "is-bus-hot" : ""}`}>
          {renderCard("ont")}
          {renderBranch("ax")}
          {renderBranch("sw")}
        </div>
        <div className="ht-fork">
          <span className={`ht-bus ht-bus-left ${busHot.left ? "is-hot" : ""}`} aria-hidden="true" />
          <span className={`ht-bus ht-bus-right ${busHot.right ? "is-hot" : ""}`} aria-hidden="true" />
          <div>
            {renderBranch("pve")}
            {pveExpanded && <div className="ht-guests">{pveGuests.map((g) => renderBranch(g.id))}</div>}
          </div>
          <div>
            {renderBranch("backup")}
            {backupExpanded && (
              <div className="ht-guests">{backupGuests.map((g) => renderBranch(g.id))}</div>
            )}
          </div>
          <div>
            {renderBranch("ap")}
            {renderBranch("mesh")}
            {renderBranch("mac")}
          </div>
        </div>
      </div>
      <TopologyLegend />
    </>
  );
}

export const LOGICAL_GATEWAY_GROUPS: ReadonlyArray<{
  key: string;
  title: string;
  match: (c: ClientDevice) => boolean;
}> = [
  { key: "71", title: tr("OpenWrt · 旁路由"), match: (c) => c.gateway === "71" },
  { key: "ax6", title: tr("AX6 · 主路由"), match: (c) => c.gateway === "ax6" },
  { key: "dhcp", title: tr("AX6 · DHCP 推断"), match: (c) => c.gateway === "dhcp" },
  { key: "both", title: tr("两边均有记录"), match: (c) => c.gateway === "both" },
  {
    key: "unknown",
    title: tr("网关未知"),
    match: (c) => !["71", "ax6", "dhcp", "both"].includes(c.gateway ?? ""),
  },
];

export function describeRouteBasis(
  gwUncertain: boolean,
  target: RouteTarget,
  srcGw?: ClientDevice["gateway"],
): string {
  if (gwUncertain) return tr("网关证据不足，暂不推断外网路径");
  if (target !== "wan") return tr("同网段通信经交换机直达，无需经过路由器");
  if (srcGw === "71") return tr("依据 OpenWrt 实测连接记录");
  if (srcGw === "ax6") return tr("依据 AX6 实测连接记录");
  if (srcGw === "dhcp") return tr("依据 AX6 DHCP 租约推断");
  if (srcGw === "both") return tr("两边均有记录，按家庭旁路由配置展示");
  return tr("按家庭接线与网关配置推断，非逐包追踪");
}
