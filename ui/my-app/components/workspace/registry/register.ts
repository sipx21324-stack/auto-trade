import type { WidgetDefinition } from "./types";

const registry = new Map<string, WidgetDefinition>();

export function registerWidget(def: WidgetDefinition): void {
  registry.set(def.id, def);
}

export function getWidget(id: string): WidgetDefinition | undefined {
  return registry.get(id);
}

export function listWidgets(opts?: {
  includeHidden?: boolean;
}): WidgetDefinition[] {
  const all = [...registry.values()];
  if (opts?.includeHidden) return all;
  return all.filter((w) => !w.hidden);
}

export function hasWidget(id: string): boolean {
  return registry.has(id);
}
