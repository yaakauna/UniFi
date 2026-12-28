import { useMemo, useState } from "react";
import { tr } from "../../i18n/index.ts";
import type { ClientDevice, NetworkSnapshot } from "../../types/network";
import { createLiveBaseSnapshot } from "../../engine/liveAdapter";
import { shallowEqual, useTelemetrySlice, type TelemetryState } from "../../store/telemetryStore";
import { HardwareGlyph } from "../HardwareGlyph";
import { HomeFloorplan } from "../HomeFloorplan";
import { IconSearch } from "./KubaiIcons";
import { showFloorplan } from "../../lib/consoleModules";
import { CapsuleSeg, UniFiCheckbox, fmtMbps } from "./UniFiPrimitives";
import {
  activeBusColumns,
  backupGuests,
  byId,
  ipLastOctet,
  isAx6000AttachedClient,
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
  buildSourceOptions,
  countLogicalGateways,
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
  downstreamOnline: Record<string, boolean>,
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
  if (id === "pve" || id === "backup" || id === "ap") {
    if (client?.online) return { state: "online" };
    if (downstreamOnline[id]) {
      return { state: "online", note: id === "ap" ? tr("下属终端在线") : tr("宿主机运行中") };
    }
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
  const [expanded, setExpanded] = useState({ pve: true, backup: true, ap: false });
  const [sourceKey, setSourceKey] = useState<string>("mac");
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

  const allAx6000Clients = useMemo(
    () => snap.clients.filter((c) => isAx6000AttachedClient(c.ip)),
    [snap.clients],
  );

  const downstreamOnline = useMemo(
    () => ({
      pve:
        snap.freshness === "live" ||
        pveGuests.some((g) => g.octet != null && clientByOctet.get(g.octet)?.online),
      backup: backupGuests.some((g) => g.octet != null && clientByOctet.get(g.octet)?.online),
      ap:
        Boolean(clientByOctet.get(239)?.online) ||
        Boolean(clientByOctet.get(39)?.online) ||
        allAx6000Clients.some((c) => c.online),
    }),
    [snap.freshness, clientByOctet, allAx6000Clients],
  );

  const pathMode = mode === "path";
  const isDynamicSource = sourceKey.startsWith("client:");
  const dynamicClient = useMemo(
    () =>
      isDynamicSource
        ? allAx6000Clients.find((c) => `client:${c.id}` === sourceKey)
        : undefined,
    [isDynamicSource, allAx6000Clients, sourceKey],
  );
  const resolvedSourceNode: NodeId = dynamicClient ? "ap" : ((sourceKey as NodeId) || "mac");

  const srcClient = dynamicClient ?? findClient(resolvedSourceNode);
  const srcGw = srcClient?.gateway;
  const via71 =
    srcGw === "71" ||
    (!dynamicClient &&
      (srcGw === "both" || srcGw === "unknown" || !srcGw) &&
      Boolean(byId(resolvedSourceNode).defaultVia71));
  const gwUncertain =
    target === "wan" &&
    resolvedSourceNode !== "ow" &&
    !via71 &&
    !["ax6", "dhcp"].includes(srcGw ?? "") &&
    (Boolean(dynamicClient) ||
      !["pve", "backup", "mesh", "ct", "ct2"].includes(resolvedSourceNode));

  const activePath = useMemo(
    () => (pathMode && !gwUncertain ? route(resolvedSourceNode, target, via71) : []),
    [pathMode, gwUncertain, resolvedSourceNode, target, via71],
  );
  const pathSet = useMemo(() => new Set<NodeId>(activePath), [activePath]);
  const busHot = useMemo(() => activeBusColumns(activePath), [activePath]);

  const pveExpanded = expanded.pve || (pathMode && pveGuests.some((g) => pathSet.has(g.id)));
  const backupExpanded =
    expanded.backup || (pathMode && backupGuests.some((g) => pathSet.has(g.id)));
  const apExpanded = expanded.ap || (pathMode && Boolean(dynamicClient));

  const filteredClients = useMemo(() => {
    const q = query.trim().toLowerCase();
    return snap.clients.filter((c) => {
      if (!showOffline && !c.online) return false;
      if (!q) return true;
      return [c.alias, c.name, c.ip, c.mac, c.model].join(" ").toLowerCase().includes(q);
    });
  }, [snap.clients, showOffline, query]);

  const visibleAx6000Clients = useMemo(
    () => filteredClients.filter((c) => isAx6000AttachedClient(c.ip)),
    [filteredClients],
  );

  const logicalCounts = useMemo(() => countLogicalGateways(snap.clients), [snap.clients]);

  const sourceOptions = useMemo(
    () => buildSourceOptions(sourceNodes, clientByOctet, allAx6000Clients, displayNameOf),
    [clientByOctet, allAx6000Clients],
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
      ).filter((opt) => opt.value !== sourceKey),
    [sourceKey, clientByOctet],
  );

  const handleSourceChange = (next: string) => {
    setSourceKey(next);
    if (next === target) setTarget("wan");
  };

  const toggleGroup = (key: "pve" | "backup" | "ap") =>
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));

  const handleClientPick = (client: ClientDevice) => {
    if (pathMode && isAx6000AttachedClient(client.ip)) {
      handleSourceChange(`client:${client.id}`);
      return;
    }
    onSelectClient(client.id);
  };

  const renderCard = (id: NodeId) => {
    const node = byId(id);
    const client = findClient(id);
    const { state, note } = resolveNodeStatus(id, client, snap, downstreamOnline);

    let hostSummary: { label: string; expanded: boolean; onToggle: () => void } | undefined;
    if (id === "pve" || id === "backup") {
      const hostGuests = id === "pve" ? pveGuests : backupGuests;
      const onlineCnt = hostGuests.filter((g) =>
        g.id === "ow"
          ? snap.freshness === "live" || snap.freshness === "connecting"
          : Boolean(g.octet != null && clientByOctet.get(g.octet)?.online),
      ).length;
      hostSummary = {
        label: `${onlineCnt}/${hostGuests.length} ${tr("虚拟机 / 容器")}`,
        expanded: id === "pve" ? pveExpanded : backupExpanded,
        onToggle: () => toggleGroup(id),
      };
    } else if (id === "ap") {
      const onlineCnt = allAx6000Clients.filter((c) => c.online).length;
      hostSummary = {
        label: `${onlineCnt}/${allAx6000Clients.length} ${tr("无线终端")}`,
        expanded: apExpanded,
        onToggle: () => toggleGroup("ap"),
      };
    }

    return (
      <TopologyNodeCard
        node={node}
        title={displayNameOf(node)}
        ipStr={nodeIp(node, lanPrefix)}
        state={state}
        note={note}
        client={client}
        isHot={pathSet.has(id)}
        interactive={Boolean(client || (pathMode && node.canBeSource) || hostSummary)}
        onClick={() => {
          if (pathMode && node.canBeSource) handleSourceChange(id);
          else if (client) onSelectClient(client.id);
          else if (id === "pve" || id === "backup" || id === "ap") toggleGroup(id);
        }}
        hostSummary={hostSummary}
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
  const dynamicClientName = dynamicClient
    ? dynamicClient.alias || dynamicClient.name || dynamicClient.ip || dynamicClient.mac
    : undefined;

  return (
    <div className="ht-wrap u5-pane-scroll">
      {showFloorplan && (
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
      )}

      {showFloorplan && subTab === "floorplan" ? (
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
              sourceKey={sourceKey}
              target={target}
              sourceOptions={sourceOptions}
              targetOptions={targetOptions}
              onSourceChange={handleSourceChange}
              onTargetChange={setTarget}
              routeBasisNote={routeBasisNote}
              gwUncertain={gwUncertain}
              activePath={activePath}
              dynamicClientName={dynamicClientName}
              displayNameOf={displayNameOf}
            />
          )}

          {mode !== "logical" ? (
            <PhysicalTopologyMap
              trunkHot={busHot.left || busHot.right || isEdgeInPath(activePath, "backup")}
              busHot={busHot}
              pveExpanded={pveExpanded}
              backupExpanded={backupExpanded}
              apExpanded={apExpanded}
              apClients={visibleAx6000Clients}
              selectedDynamicClientId={pathMode && dynamicClient ? dynamicClient.id : null}
              onSelectApClient={handleClientPick}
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
                  <ClientGrid clients={items} onSelectClient={(c) => onSelectClient(c.id)} />
                </section>
              );
            })
          ) : (
            <section>
              <div className="ht-section-head">
                <h3 className="ht-section-title">
                  {tr("小米 AX6000 下属终端")} · {visibleAx6000Clients.length}
                </h3>
                <span className="text-[length:var(--u5-fs-xs)] text-[var(--u5-ink-3)]">
                  {pathMode
                    ? tr("点击终端即可查看该设备通信路径")
                    : tr("除 PVE 虚拟机及 AX3000 有线 Mac mini 外，其余及新发现终端默认归属 AX6000")}
                </span>
              </div>
              <ClientGrid
                clients={visibleAx6000Clients}
                onSelectClient={handleClientPick}
                selectedClientId={pathMode && dynamicClient ? dynamicClient.id : null}
              />
            </section>
          )}
        </>
      )}
    </div>
  );
}
