import type { ComponentType } from "react";

export type DockEdge =
  | "left"
  | "right"
  | "top"
  | "bottom"
  | "tab"
  | "float";

export type WidgetCategory =
  | "market"
  | "trading"
  | "portfolio"
  | "ai"
  | "info"
  | "marketplace";

export type PanelInstance = {
  id: string;
  widgetId: string;
  title?: string;
  props?: Record<string, unknown>;
  closable?: boolean;
};

export type FloatingPanel = {
  id: string;
  widgetId: string;
  title?: string;
  props?: Record<string, unknown>;
  closable?: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  minimized?: boolean;
  maximized?: boolean;
  /** Bounds before maximize — used on restore */
  restore?: { x: number; y: number; width: number; height: number };
};

export type LayoutNode =
  | {
      type: "split";
      id: string;
      direction: "row" | "column";
      /** Percent sizes (0–100), one per child */
      sizes: number[];
      children: LayoutNode[];
    }
  | {
      type: "tabs";
      id: string;
      activeId: string;
      panels: PanelInstance[];
    }
  | {
      type: "panel";
      id: string;
      widgetId: string;
      props?: Record<string, unknown>;
      closable?: boolean;
    };

export type LayoutSnapshot = {
  layout: LayoutNode;
  floats: FloatingPanel[];
};

export type WidgetDefinition = {
  id: string;
  title: string;
  component: ComponentType<Record<string, unknown>>;
  minWidth?: number;
  minHeight?: number;
  defaultSize?: { width?: number; height?: number };
  category?: WidgetCategory;
  description?: string;
  /** Marketplace / premium badge */
  marketplace?: boolean;
  /** Hide from Add Widget menu */
  hidden?: boolean;
};

export type WorkspacePresetId =
  | "futures"
  | "scalping"
  | "spot"
  | "custom";

export type WorkspaceRecord = {
  id: string;
  name: string;
  layout: LayoutNode;
  floats: FloatingPanel[];
  preset?: WorkspacePresetId;
  updatedAt: number;
  createdAt: number;
};

export type MarketChannel =
  | "BTC_PRICE"
  | "ORDERBOOK"
  | "TRADES"
  | "POSITIONS"
  | "LIQUIDATIONS"
  | "NEWS";
