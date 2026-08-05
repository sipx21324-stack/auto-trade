export { default as WorkspaceHost } from "./engine/WorkspaceHost";
export { default as LayoutEngine } from "./engine/LayoutEngine";
export { default as FloatingLayer } from "./engine/FloatingLayer";
export { registerWidget, getWidget, listWidgets } from "./registry/register";
export { ensureDefaultWidgetsRegistered } from "./registry/defaultWidgets";
export { PRESET_META, clonePresetLayout } from "./presets";
export type {
  LayoutNode,
  WidgetDefinition,
  WorkspaceRecord,
  DockEdge,
  MarketChannel,
  FloatingPanel,
  WorkspacePresetId,
} from "./registry/types";
