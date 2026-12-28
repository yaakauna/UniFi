import { tr } from "../../i18n/index.ts";
import { useDeferPageUpdate, keepPageFor } from "../../engine/pageUpdate.ts";
import { useRef, useState } from "react";

import { HardwareGlyph } from "../HardwareGlyph";
import type { DeviceKind } from "../../types/network";
const icons = {
  "mac-mini": "Mac mini",
  "macbook": "MacBook",
  "iphone": "iPhone",
  "ipad": "iPad",
  "watch": "手表",
  "apple-tv": "Apple TV",
  "homepod": "HomePod",
  "pc-tower": "台式机",
  "laptop": "笔记本",
  "phone": "手机",
  "phone-xiaomi": "小米手机",
  "phone-huawei": "华为手机",
  "phone-samsung": "三星手机",
  "router-ap": "路由器",
  "mesh-ap": "Mesh AP",
  "ethernet-adapter": "网卡",
  "tv": "电视",
  "console": "游戏机",
  "camera": "摄像头",
  "projector": "投影仪",
  "speaker": "音箱",
  "proxy-node": "代理服务器 / 虚拟机",
  "smart-hub": "智能网关",
  "smart-plug": "插座",
  "ceiling-light": "灯具",
  "vacuum": "扫地机",
  "ac": "空调",
  "appliance": "家电",
  "iot": "物联网设备"
} satisfies Partial<Record<DeviceKind,string>>;

export function AliasForm({ initial, save, close, initialIcon, placeholder }: {
  initialIcon?: string;
  placeholder?: string;
  initial: string;
  save: (alias: string, icon?: string) => Promise<boolean>;
  close: () => void;
}) {
  const [icon,setIcon] = useState(initialIcon);
  const [draft, setDraft] = useState(initial);
  useDeferPageUpdate(true);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const saving = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  return (
    <form ref={form} className="flex w-full min-w-0 flex-wrap items-center justify-end gap-2"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !e.nativeEvent.isComposing) {
          e.stopPropagation();
          if (!saving.current) close();
        }
      }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (saving.current) return;
        saving.current = true;
        setBusy(true);
        setFailed(false);
        try {
          const ok = await keepPageFor(save(draft.trim(), icon));
          if (!form.current) return;
          if (ok) close();
          else setFailed(true);
        } catch (err) {
          console.warn("[AliasForm]", err);
          setFailed(true);
        } finally {
          saving.current = false;
          setBusy(false);
        }
      }}>
      <input placeholder={placeholder} aria-label={tr("设备别名")} autoFocus maxLength={64} value={draft} disabled={busy}
        onChange={(e) => setDraft(e.target.value)}
        className="u5-input md:w-60 md:flex-1" />
      {icon !== undefined && <label className="flex w-full items-center gap-2">
        {icon && <HardwareGlyph kind={icon as DeviceKind} size="sm" />}
        <select aria-label="设备图标" className="u5-input min-w-0 flex-1" disabled={busy} value={icon} onChange={e => setIcon(e.target.value)}>
          <option value="">图标 · 自动识别</option>
          {Object.entries(icons).map(([id,name]) => <option value={id} key={id}>{name}</option>)}
        </select>
      </label>}
      <button type="button" disabled={busy} onClick={close} className="u5-btn u5-btn-secondary">{tr("取消")}</button>
      <button type="submit" disabled={busy} className="u5-btn u5-btn-primary">{busy ? tr("保存中…") : tr("保存")}</button>
      {failed && <span role="alert" className="w-full text-[length:var(--u5-fs-sm)] text-[var(--u5-bad)]">{tr("保存失败，修改已保留，请重试")}</span>}
    </form>
  );
}
