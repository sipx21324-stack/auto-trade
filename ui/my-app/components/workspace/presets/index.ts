import type { LayoutNode, WorkspacePresetId } from "../registry/types";
import { FUTURES_DEFAULT_LAYOUT } from "./futuresDefaultLayout";

export {
  FUTURES_DEFAULT_LAYOUT,
  DEFAULT_WORKSPACE_ID,
  DEFAULT_WORKSPACE_NAME,
  cloneFuturesDefaultLayout,
} from "./futuresDefaultLayout";

/** Chart-heavy scalping desk: bigger tape + book, compact positions. */
export const SCALPING_DEFAULT_LAYOUT: LayoutNode = {
  type: "split",
  id: "root",
  direction: "row",
  sizes: [72, 28],
  children: [
    {
      type: "split",
      id: "main",
      direction: "column",
      sizes: [78, 22],
      children: [
        {
          type: "split",
          id: "top",
          direction: "row",
          sizes: [68, 32],
          children: [
            {
              type: "panel",
              id: "panel-chart",
              widgetId: "chart",
              closable: false,
            },
            {
              type: "split",
              id: "flow",
              direction: "column",
              sizes: [55, 45],
              children: [
                {
                  type: "panel",
                  id: "panel-orderbook",
                  widgetId: "orderbook",
                },
                {
                  type: "panel",
                  id: "panel-trades",
                  widgetId: "trades",
                },
              ],
            },
          ],
        },
        {
          type: "panel",
          id: "panel-positions",
          widgetId: "positions",
          closable: false,
        },
      ],
    },
    {
      type: "panel",
      id: "panel-ticket",
      widgetId: "ticket",
      closable: false,
    },
  ],
};

/** Spot-oriented: movers + chart + ticket, lighter positions. */
export const SPOT_DEFAULT_LAYOUT: LayoutNode = {
  type: "split",
  id: "root",
  direction: "row",
  sizes: [76, 24],
  children: [
    {
      type: "split",
      id: "main",
      direction: "column",
      sizes: [72, 28],
      children: [
        {
          type: "split",
          id: "top",
          direction: "row",
          sizes: [22, 78],
          children: [
            {
              type: "panel",
              id: "panel-movers",
              widgetId: "movers",
            },
            {
              type: "panel",
              id: "panel-chart",
              widgetId: "chart",
              closable: false,
            },
          ],
        },
        {
          type: "tabs",
          id: "tabs-bottom",
          activeId: "panel-positions",
          panels: [
            {
              id: "panel-positions",
              widgetId: "positions",
              title: "Positions",
              closable: false,
            },
            {
              id: "panel-trades",
              widgetId: "trades",
              title: "Trades",
            },
            {
              id: "panel-orderbook",
              widgetId: "orderbook",
              title: "Order Book",
            },
          ],
        },
      ],
    },
    {
      type: "panel",
      id: "panel-ticket",
      widgetId: "ticket",
      closable: false,
    },
  ],
};

export const PRESET_LAYOUTS: Record<
  Exclude<WorkspacePresetId, "custom">,
  LayoutNode
> = {
  futures: FUTURES_DEFAULT_LAYOUT,
  scalping: SCALPING_DEFAULT_LAYOUT,
  spot: SPOT_DEFAULT_LAYOUT,
};

export const PRESET_META: {
  id: WorkspacePresetId;
  name: string;
  description: string;
}[] = [
  {
    id: "futures",
    name: "Futures",
    description: "Classic chart · book · ticket · positions",
  },
  {
    id: "scalping",
    name: "Scalping",
    description: "Order flow focused — book + tape stacked",
  },
  {
    id: "spot",
    name: "Spot",
    description: "Movers sidebar with tabbed bottom strip",
  },
  {
    id: "custom",
    name: "Custom",
    description: "Blank slate from futures base",
  },
];

export function clonePresetLayout(
  preset: WorkspacePresetId,
): LayoutNode {
  if (preset === "custom" || preset === "futures") {
    return structuredClone(FUTURES_DEFAULT_LAYOUT);
  }
  return structuredClone(PRESET_LAYOUTS[preset]);
}

export function presetName(preset: WorkspacePresetId): string {
  return PRESET_META.find((p) => p.id === preset)?.name ?? "Custom";
}
