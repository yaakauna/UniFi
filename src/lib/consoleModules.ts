// Keep optional host tools available for deployments that also run containers or storage.
export const showHostTools = false;

export function visibleModule(id: string) {
  return showHostTools || (id !== "docker" && id !== "drive");
}
