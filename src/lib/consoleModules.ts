// Feature flags tailored for this read-only OpenWrt side-router deployment.
export const showHostTools = false;
export const showWriteControls = false;
export const showFloorplan = false;
export const showBluetooth = false;

export function visibleModule(id: string) {
  if (!showHostTools && (id === "docker" || id === "drive")) return false;
  if (!showWriteControls && id === "policy") return false;
  return true;
}
