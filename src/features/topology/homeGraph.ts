import type { GlyphKind } from "../../components/HardwareGlyph";

export type TopologyLinkKind = "wired" | "wireless" | "virtual";

export interface HomeTopologyNode {
  id:
    | "ont"
    | "ax"
    | "sw"
    | "pve"
    | "backup"
    | "ap"
    | "mesh"
    | "mac"
    | "ow"
    | "plex"
    | "ts"
    | "ct"
    | "ha"
    | "sandbox"
    | "ct2";
  name: string;
  octet: number | null;
  parent: HomeTopologyNode["id"] | null;
  role: string;
  linkLabel: string;
  linkKind: TopologyLinkKind;
  glyph: GlyphKind;
  /** Whether this node can be selected as a traffic path source. */
  canBeSource?: boolean;
  /** Default gateway assumption when live gateway telemetry is absent or ambiguous ("both"). */
  defaultVia71?: boolean;
}

export type NodeId = HomeTopologyNode["id"];

// Edges describe physical cabling and Proxmox guest ownership.
// Never derive physical wiring from ARP or DHCP observations.
export const HOME_NODES: readonly HomeTopologyNode[] = [
  {
    id: "ont",
    name: "光猫",
    octet: null,
    parent: null,
    role: "500 Mbps 宽带接入",
    linkLabel: "",
    linkKind: "wired",
    glyph: "isp",
  },
  {
    id: "ax",
    name: "Redmi AX6",
    octet: 1,
    parent: "ont",
    role: "主路由 · PPPoE · NSS",
    linkLabel: "WAN",
    linkKind: "wired",
    glyph: "router-ap",
  },
  {
    id: "sw",
    name: "2.5G 交换机",
    octet: null,
    parent: "ax",
    role: "核心交换 · 接线记录",
    linkLabel: "1 Gbps",
    linkKind: "wired",
    glyph: "ethernet-adapter",
  },
  {
    id: "pve",
    name: "Proxmox 1",
    octet: 76,
    parent: "sw",
    role: "主虚拟化宿主机",
    linkLabel: "2.5 Gbps",
    linkKind: "wired",
    glyph: "proxy-node",
    canBeSource: true,
    defaultVia71: false,
  },
  {
    id: "ow",
    name: "OpenWrt",
    octet: 71,
    parent: "pve",
    role: "VM 100 · 旁路由 / Mihomo",
    linkLabel: "vmbr0",
    linkKind: "virtual",
    glyph: "proxy-node",
    canBeSource: true,
    defaultVia71: false,
  },
  {
    id: "plex",
    name: "Plex · Docker",
    octet: 254,
    parent: "pve",
    role: "VM 101 · 媒体与应用",
    linkLabel: "vmbr0",
    linkKind: "virtual",
    glyph: "docker",
    canBeSource: true,
    defaultVia71: true,
  },
  {
    id: "ts",
    name: "Tailscale · Caddy",
    octet: 154,
    parent: "pve",
    role: "VM 102 · 网络与反代",
    linkLabel: "vmbr0",
    linkKind: "virtual",
    glyph: "smart-hub",
    canBeSource: true,
    defaultVia71: true,
  },
  {
    id: "ct",
    name: "T3 Code",
    octet: 28,
    parent: "pve",
    role: "CT 103 · 容器",
    linkLabel: "vmbr0",
    linkKind: "virtual",
    glyph: "docker",
    canBeSource: true,
    defaultVia71: false,
  },
  {
    id: "ha",
    name: "Home Assistant",
    octet: 189,
    parent: "pve",
    role: "VM 104 · 智能家居",
    linkLabel: "vmbr0",
    linkKind: "virtual",
    glyph: "smart-hub",
    canBeSource: true,
    defaultVia71: true,
  },
  {
    id: "backup",
    name: "Proxmox 2",
    octet: 25,
    parent: "sw",
    role: "备用宿主机",
    linkLabel: "有线",
    linkKind: "wired",
    glyph: "proxy-node",
    canBeSource: true,
    defaultVia71: false,
  },
  {
    id: "sandbox",
    name: "Sandbox",
    octet: 27,
    parent: "backup",
    role: "VM 101 · 沙盒",
    linkLabel: "vmbr0",
    linkKind: "virtual",
    glyph: "docker",
    canBeSource: true,
    defaultVia71: true,
  },
  {
    id: "ct2",
    name: "T3 Code 备用",
    octet: 29,
    parent: "backup",
    role: "CT 102 · 容器",
    linkLabel: "vmbr0",
    linkKind: "virtual",
    glyph: "docker",
    canBeSource: true,
    defaultVia71: false,
  },
  {
    id: "ap",
    name: "小米 AX6000",
    octet: 2,
    parent: "sw",
    role: "Mesh 主节点",
    linkLabel: "2.5G LAN",
    linkKind: "wired",
    glyph: "router-ap",
  },
  {
    id: "mesh",
    name: "小米 AX3000",
    octet: 239,
    parent: "ap",
    role: "Mesh 子节点",
    linkLabel: "无线回程",
    linkKind: "wireless",
    glyph: "mesh-ap",
    canBeSource: true,
    defaultVia71: false,
  },
  {
    id: "mac",
    name: "Mac mini",
    octet: 39,
    parent: "mesh",
    role: "工作站 · 有线下联",
    linkLabel: "1 Gbps",
    linkKind: "wired",
    glyph: "mac-mini",
    canBeSource: true,
    defaultVia71: true,
  },
] as const;

const NODE_MAP = new Map<NodeId, HomeTopologyNode>(HOME_NODES.map((n) => [n.id, n]));

export const byId = (id: NodeId): HomeTopologyNode => NODE_MAP.get(id)!;

export const pveGuests = HOME_NODES.filter((n) => n.parent === "pve");
export const backupGuests = HOME_NODES.filter((n) => n.parent === "backup");
export const sourceNodes = HOME_NODES.filter((n) => n.canBeSource);
export const fixedOctets = new Set<number>(
  HOME_NODES.map((n) => n.octet).filter((o): o is number => o != null),
);

/**
 * Any discovered device outside the fixed wired/Proxmox inventory
 * (5 guests on .76, 2 guests on .25, Mac mini wired to AX3000, and core infra)
 * defaults to attaching under Xiaomi AX6000 Mesh.
 */
export function isAx6000AttachedClient(ip?: string): boolean {
  const oct = ipLastOctet(ip);
  return oct == null || !fixedOctets.has(oct);
}

export interface HomeAttachment {
  band: "wired" | "wifi";
  uplinkLabel: string;
  ssid?: string;
  linkSpeedMbps?: number;
}

/**
 * Single source of truth for how a LAN IP attaches physically in this homelab,
 * independent of whether its IPv4 gateway is OpenWrt (.71) or Redmi AX6 (.1).
 */
export function resolveHomeAttachment(ip?: string): HomeAttachment {
  const oct = ipLastOctet(ip);
  if (oct != null) {
    const fixed = HOME_NODES.find((n) => n.octet === oct);
    if (fixed) {
      if (fixed.id === "mac") {
        return { band: "wired", uplinkLabel: "小米 AX3000 (有线)", linkSpeedMbps: 1000 };
      }
      if (fixed.id === "mesh") {
        return { band: "wifi", uplinkLabel: "小米 AX6000", ssid: "Mesh 无线回程" };
      }
      if (fixed.parent === "pve") {
        return { band: "wired", uplinkLabel: "Proxmox 1 (vmbr0)" };
      }
      if (fixed.parent === "backup") {
        return { band: "wired", uplinkLabel: "Proxmox 2 (vmbr0)" };
      }
      if (fixed.parent === "sw") {
        return { band: "wired", uplinkLabel: "2.5G 交换机" };
      }
      if (fixed.id === "ax") {
        return { band: "wired", uplinkLabel: "光猫 (WAN)" };
      }
    }
  }
  return { band: "wifi", uplinkLabel: "小米 AX6000", ssid: "Wi-Fi" };
}

export type RouteTarget = "wan" | "plex" | "ts";

/** Extract the /24 IPv4 prefix (e.g. "10.0.0.") from a live gateway or client IP. */
export function resolveLanPrefix(gatewayIp?: string, fallbackIps: readonly string[] = []): string {
  const candidates = [gatewayIp, ...fallbackIps];
  for (const ip of candidates) {
    if (!ip) continue;
    const m = ip.trim().match(/^(\d{1,3}\.\d{1,3}\.\d{1,3})\.\d{1,3}$/);
    if (m) return `${m[1]}.`;
  }
  return "";
}

export function nodeIp(node: HomeTopologyNode, lanPrefix: string): string {
  if (node.octet == null) return "";
  return lanPrefix ? `${lanPrefix}${node.octet}` : `.${node.octet}`;
}

export function ipLastOctet(ip?: string): number | null {
  if (!ip) return null;
  const m = ip.trim().match(/^\d{1,3}\.\d{1,3}\.\d{1,3}\.(\d{1,3})$/);
  return m ? Number(m[1]) : null;
}

function ancestors(id: NodeId): NodeId[] {
  const parent = byId(id).parent;
  return parent ? [id, ...ancestors(parent)] : [id];
}

export function segment(from: NodeId, to: NodeId): NodeId[] {
  const a = ancestors(from);
  const b = ancestors(to);
  const common = a.find((n) => b.includes(n))!;
  return [...a.slice(0, a.indexOf(common) + 1), ...b.slice(0, b.indexOf(common)).reverse()];
}

export function route(from: NodeId, target: RouteTarget, via71: boolean): NodeId[] {
  if (target === "plex") return segment(from, "plex");
  if (target === "ts") return segment(from, "ts");
  if (via71 && from !== "ow") {
    return [...segment(from, "ow"), ...segment("ow", "ont").slice(1)];
  }
  return segment(from, "ont");
}

/** Check whether an undirected tree edge (child <-> parent) is traversed by the computed path. */
export function isEdgeInPath(path: readonly NodeId[], childId: NodeId): boolean {
  const parent = byId(childId).parent;
  if (!parent || path.length < 2) return false;
  for (let i = 0; i < path.length - 1; i++) {
    if ((path[i] === childId && path[i + 1] === parent) || (path[i] === parent && path[i + 1] === childId)) {
      return true;
    }
  }
  return false;
}

/** Check whether the horizontal switch bus between two top-level switch branches is traversed. */
export function activeBusColumns(path: readonly NodeId[]): { left: boolean; right: boolean } {
  const cols: number[] = [];
  if (isEdgeInPath(path, "pve")) cols.push(0);
  if (isEdgeInPath(path, "backup")) cols.push(1);
  if (isEdgeInPath(path, "ap")) cols.push(2);
  if (isEdgeInPath(path, "sw")) cols.push(1); // trunk connects at center column (1)
  if (cols.length < 2) return { left: false, right: false };
  const min = Math.min(...cols);
  const max = Math.max(...cols);
  return {
    left: min <= 0 && max >= 1,
    right: min <= 1 && max >= 2,
  };
}
