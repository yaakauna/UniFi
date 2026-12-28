import { useMemo, useState } from "react";
import { tr } from "../../i18n/index.ts";
import type { ClientDevice, NetworkSnapshot } from "../../types/network";
import { createLiveBaseSnapshot } from "../../engine/liveAdapter";
import { shallowEqual, useTelemetrySlice, type TelemetryState } from "../../store/telemetryStore";
import { DeviceIcon } from "../DeviceIcon";
import { HardwareGlyph } from "../HardwareGlyph";
import { HomeFloorplan } from "../HomeFloorplan";
import { IconSearch } from "./KubaiIcons";
import { CapsuleSeg, UniFiCheckbox, fmtMbps } from "./UniFiPrimitives";
import {
  HOME_NODES,
  activeBusColumns,
  backupGuests,
  byId,
  ipLastOctet,
  isEdgeInPath,
  nodeIp,
  pveGuests,
  resolveLanPrefix,
  route,
  sourceNodes,
  type HomeTopologyNode,
  type NodeId,
  type RouteTarget,
} from "../../features/topology/homeGraph";
import {
  ClientGrid,
  LOGICAL_GATEWAY_GROUPS,
  LogicalOverview,
  PathInspectorPanel,
  PhysicalTopologyMap,
  TopologyNodeCard,
  describeRouteBasis,
  type NodeStatus,
} from "../../features/topology/HomeTopologyParts";
import "./homeTopology.css";

export type TopologySubTab = "flow" | "floorplan";
type TopologyMode = "physical" | "logical" | "path";

const BASE_SNAP = createLiveBaseSnapshot();

const selectTopologySlice = (s: TelemetryState) => ({
  router: s.snap.router,
  clients: s.snap.clients,
  wanOnline: s.snap.wanOnline,
  apNodes: s.snap.apNodes,
  ports: s.snap.ports,
  flows: s.snap.flows,
  freshness: s.snap.freshness,
});

function resolveNodeStatus(
  id: NodeId,
  client: ClientDevice | undefined,
  snap: NetworkSnapshot,
  guestOnline: Record<string, boolean>,
): { state: NodeStatus; note?: string } {
  if (id === "ont") return snap.wanOnline ? { state: "online" } : { state: "unmonitored" };
  if (id === "ax") {
    if (snap.wanOnline || client?.online) return { state: "online" };
    return client ? { state: "offline" } : { state: "unmonitored" };
  }
  if (id === "ow") {
    return snap.freshness === "live" || snap.freshness === "connecting"
      ? { state: "online" }
      : { state: "offline" };
  }
  if (id === "pve" || id === "backup") {
    if (client?.online) return { state: "online" };
    if (guestOnline[id]) return { state: "online", note: tr("宿主机运行中") };
    return client ? { state: "offline" } : { state: "unmonitored" };
  }
  if (client) return { state: client.online ? "online" : "offline" };
  return { state: "unmonitored" };
}

export function TopologyV5({
  snap: provided,
  subTab,
  onSubTabChange,
  onSelectClient,
}: {
  snap?: NetworkSnapshot;
  subTab: TopologySubTab;
  onSubTabChange: (tab: TopologySubTab) => void;
  onSelectClient: (id: string) => void;
}) {
  const live = useTelemetrySlice(selectTopologySlice, shallowEqual);
  const snap = useMemo<NetworkSnapshot>(
    () => provided ?? { ...BASE_SNAP, ...live },
    [provided, live],
  );

  const [mode, setMode] = useState<TopologyMode>("physical");
  const [pveOpen, setPveOpen] = useState(true);
  const [backupOpen, setBackupOpen] = useState(true);
  const [source, setSource] = useState<NodeId>("mac");
  const [target, setTarget] = useState<RouteTarget>("wan");
  const [query, setQuery] = useState("");
  const [showOffline, setShowOffline] = useState(true);

  const lanPrefix = useMemo(
    () => resolveLanPrefix(snap.router.gatewayIp, snap.clients.map((c) => c.ip)),
    [snap.router.gatewayIp, snap.clients],
  );

  const clientByOctet = useMemo(() => {
    const map = new Map<number, ClientDevice>();
    for (const c of snap.clients) {
      const oct = ipLastOctet(c.ip);
      if (oct == null) continue;
      const existing = map.get(oct);
      if (!existing || (!existing.online && c.online)) map.set(oct, c);
    }
    return map;
  }, [snap.clients]);

  const findClient = (id: NodeId) => {
    const oct = byId(id).octet;
    return oct != null ? clientByOctet.get(oct) : undefined;
  };

  const displayNameOf = (node: HomeTopologyNode): string => {
    const alias = node.octet != null ? clientByOctet.get(node.octet)?.alias?.trim() : undefined;
    return alias && !/^\d+\.\d+\.\d+\.\d+$/.test(alias) ? alias : node.name;
  };

  const guestOnline = useMemo(
    () => ({
      pve:
        snap.freshness === "live" ||
        pveGuests.some((g) => g.octet != null && clientByOctet.get(g.octet)?.online),
      backup: backupGuests.some((g) => g.octet != null && clientByOctet.get(g.octet)?.online),
    }),
    [snap.freshness, clientByOctet],
  );

  const pathMode = mode === "path";
  const srcGw = findClient(source)?.gateway;
  const via71 =
    srcGw === "71" ||
    ((srcGw === "both" || srcGw === "unknown" || !srcGw) && Boolean(byId(source).defaultVia71));
  const gwUncertain =
    target === "wan" &&
    source !== "ow" &&
    !via71 &&
    !["ax6", "dhcp"].includes(srcGw ?? "") &&
    !["pve", "backup", "mesh", "ct", "ct2"].includes(source);

  const activePath = useMemo(
    () => (pathMode && !gwUncertain ? route(source, target, via71) : []),
    [pathMode, gwUncertain, source, target, via71],
  );
  const pathSet = useMemo(() => new Set<NodeId>(activePath), [activePath]);
  const busHot = useMemo(() => activeBusColumns(activePath), [activePath]);

  const pveExpanded = pveOpen || (pathMode && pveGuests.some((g) => pathSet.has(g.id)));
  const backupExpanded = backupOpen || (pathMode && backupGuests.some((g) => pathSet.has(g.id)));

  const knownOctets = useMemo(
    () => new Set<number>(HOME_NODES.map((n) => n.octet).filter((o): o is number => o != null)),
    [],
  );

  const filteredClients = useMemo(() => {
    const q = query.trim().toLowerCase();
    return snap.clients.filter((c) => {
      if (!showOffline && !c.online) return false;
      if (!q) return true;
      return [c.alias, c.name, c.ip, c.mac, c.model].join(" ").toLowerCase().includes(q);
    });
  }, [snap.clients, showOffline, query]);

  const unplacedClients = useMemo(
    () =>
      filteredClients.filter((c) => {
        const oct = ipLastOctet(c.ip);
        return oct == null || !knownOctets.has(oct);
      }),
    [filteredClients, knownOctets],
  );

  const logicalCounts = useMemo(() => {
    let via71Count = 0;
    let viaAx6Count = 0;
    let bothCount = 0;
    let unknownCount = 0;
    for (const c of snap.clients) {
      if (ipLastOctet(c.ip) === 1) continue;
      if (c.gateway === "71") via71Count++;
      else if (c.gateway === "ax6" || c.gateway === "dhcp") viaAx6Count++;
      else if (c.gateway === "both") bothCount++;
      else unknownCount++;
    }
    return { via71: via71Count, viaAx6: viaAx6Count, both: bothCount, unknown: unknownCount };
  }, [snap.clients]);

  const sourceOptions = useMemo(
    () =>
      sourceNodes.map((n) => {
        const c = n.octet != null ? clientByOctet.get(n.octet) : undefined;
        const label = `${displayNameOf(n)}${n.octet != null ? ` · .${n.octet}` : ""}`;
        return {
          value: n.id,
          label,
          icon: c ? (
            <DeviceIcon kind={c.kind} mac={c.mac} ip={c.ip} name={label} size={18} />
          ) : (
            <HardwareGlyph kind={n.glyph} size="xs" />
          ),
        };
      }),
    [clientByOctet],
  );

  const targetOptions = useMemo(
    () =>
      (
        [
          { value: "wan" as RouteTarget, label: tr("互联网"), icon: <HardwareGlyph kind="isp" size="xs" /> },
          {
            value: "plex" as RouteTarget,
            label: `${displayNameOf(byId("plex"))} · .254`,
            icon: <HardwareGlyph kind="docker" size="xs" />,
          },
          {
            value: "ts" as RouteTarget,
            label: `${displayNameOf(byId("ts"))} · .154`,
            icon: <HardwareGlyph kind="smart-hub" size="xs" />,
          },
        ] as const
      ).filter((opt) => opt.value !== source),
    [source, clientByOctet],
  );

  const handleSourceChange = (next: NodeId) => {
    setSource(next);
    if (next === target) setTarget("wan");
  };

  const renderCard = (id: NodeId) => {
    const node = byId(id);
    const client = findClient(id);
    const { state, note } = resolveNodeStatus(id, client, snap, guestOnline);
    const isHost = id === "pve" || id === "backup";
    const hostGuests = id === "pve" ? pveGuests : id === "backup" ? backupGuests : [];
    const hostOnlineCount = hostGuests.filter((g) =>
      g.id === "ow"
        ? snap.freshness === "live" || snap.freshness === "connecting"
        : Boolean(g.octet != null && clientByOctet.get(g.octet)?.online),
    ).length;

    return (
      <TopologyNodeCard
        node={node}
        title={displayNameOf(node)}
        ipStr={nodeIp(node, lanPrefix)}
        state={state}
        note={note}
        client={client}
        isHot={pathSet.has(id)}
        interactive={Boolean(client || (pathMode && node.canBeSource) || isHost)}
        onClick={() => {
          if (pathMode && node.canBeSource) handleSourceChange(id);
          else if (client) onSelectClient(client.id);
          else if (id === "pve") setPveOpen((v) => !v);
          else if (id === "backup") setBackupOpen((v) => !v);
        }}
        hostSummary={
          isHost
            ? {
                onlineCount: hostOnlineCount,
                totalCount: hostGuests.length,
                expanded: id === "pve" ? pveExpanded : backupExpanded,
                onToggle: () => (id === "pve" ? setPveOpen((v) => !v) : setBackupOpen((v) => !v)),
              }
            : undefined
        }
      />
    );
  };

  const renderBranch = (id: NodeId) => {
    const node = byId(id);
    return (
      <div
        key={id}
        className={`ht-branch ${isEdgeInPath(activePath, id) ? "is-hot" : ""} ${node.linkKind === "wireless" ? "is-radio" : ""}`}
      >
        <div className="ht-link">
          {node.linkLabel && <span className="ht-link-tag u5-mono">{node.linkLabel}</span>}
        </div>
        {renderCard(id)}
      </div>
    );
  };

  const routeBasisNote = describeRouteBasis(gwUncertain, target, srcGw);

  return (
    <div className="ht-wrap u5-pane-scroll">
      <div className="mb-3 flex items-center justify-between md:hidden">
        <CapsuleSeg
          value={subTab}
          onChange={onSubTabChange}
          options={[
            { id: "flow", label: tr("拓扑图") },
            { id: "floorplan", label: tr("户型图") },
          ]}
        />
      </div>

      {subTab === "floorplan" ? (
        <HomeFloorplan snap={snap} onSelectClient={onSelectClient} />
      ) : (
        <>
          <div className="ht-toolbar">
            <CapsuleSeg
              value={mode}
              onChange={setMode}
              options={[
                { id: "physical", label: tr("物理拓扑") },
                { id: "logical", label: tr("逻辑拓扑") },
                { id: "path", label: tr("流量路径") },
              ]}
            />
            <div className="ht-wan-pill u5-mono">
              <span className="font-medium text-[var(--u5-ink)]">WAN</span>
              <span className="text-[var(--rate-up)]">↑ {fmtMbps(snap.router.wan1UpMbps)}</span>
              <span className="text-[var(--rate-down)]">↓ {fmtMbps(snap.router.wan1DownMbps)}</span>
            </div>
          </div>

          {pathMode && (
            <PathInspectorPanel
              source={source}
              target={target}
              sourceOptions={sourceOptions}
              targetOptions={targetOptions}
              onSourceChange={handleSourceChange}
              onTargetChange={setTarget}
              routeBasisNote={routeBasisNote}
              gwUncertain={gwUncertain}
              activePath={activePath}
              displayNameOf={displayNameOf}
            />
          )}

          {mode !== "logical" ? (
            <PhysicalTopologyMap
              trunkHot={busHot.left || busHot.right || isEdgeInPath(activePath, "backup")}
              busHot={busHot}
              pveExpanded={pveExpanded}
              backupExpanded={backupExpanded}
              renderCard={renderCard}
              renderBranch={renderBranch}
            />
          ) : (
            <LogicalOverview lanPrefix={lanPrefix} counts={logicalCounts} />
          )}

          <div className="ht-toolbar">
            <label className="u5-search w-full max-w-[280px]">
              <IconSearch size={14} className="shrink-0 text-[var(--u5-ink-3)]" />
              <input
                type="search"
                placeholder={tr("搜索名称、IP 或 MAC")}
                aria-label={tr("搜索终端")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-[length:var(--u5-fs-sm)] text-[var(--u5-ink-2)]">
              <UniFiCheckbox checked={showOffline} onChange={setShowOffline} ariaLabel={tr("显示离线设备")} />
              <span>{tr("显示离线设备")}</span>
            </label>
          </div>

          {mode === "logical" ? (
            LOGICAL_GATEWAY_GROUPS.map((grp) => {
              const items = filteredClients.filter((c) => ipLastOctet(c.ip) !== 1 && grp.match(c));
              if (items.length === 0) return null;
              return (
                <section key={grp.key}>
                  <div className="ht-section-head">
                    <h3 className="ht-section-title">
                      {grp.title} · {items.length}
                    </h3>
                  </div>
                  <ClientGrid clients={items} onSelectClient={onSelectClient} />
                </section>
              );
            })
          ) : (
            <section>
              <div className="ht-section-head">
                <h3 className="ht-section-title">
                  {tr("接入位置待确认")} · {unplacedClients.length}
                </h3>
                <span className="text-[length:var(--u5-fs-xs)] text-[var(--u5-ink-3)]">
                  {tr("未登记物理接线的设备")}
                </span>
              </div>
              <ClientGrid clients={unplacedClients} onSelectClient={onSelectClient} />
            </section>
          )}
        </>
      )}
    </div>
  );
}
