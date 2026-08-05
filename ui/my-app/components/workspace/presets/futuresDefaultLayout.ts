import type { LayoutNode } from "../registry/types";

/** Mirrors the classic futures desk grid:
 *  chart | market | ticket
 *  positions (span) | ticket
 */
export const FUTURES_DEFAULT_LAYOUT: LayoutNode = {
  type: "split",
  id: "root",
  direction: "row",
  sizes: [74, 26],
  children: [
    {
      type: "split",
      id: "main",
      direction: "column",
      sizes: [70, 30],
      children: [
        {
          type: "split",
          id: "top",
          direction: "row",
          sizes: [78, 22],
          children: [
            {
              type: "panel",
              id: "panel-chart",
              widgetId: "chart",
              closable: false,
            },
            {
              type: "tabs",
              id: "tabs-market",
              activeId: "panel-orderbook",
              panels: [
                {
                  id: "panel-orderbook",
                  widgetId: "orderbook",
                  title: "Order Book",
                  closable: true,
                },
                {
                  id: "panel-trades",
                  widgetId: "trades",
                  title: "Trades",
                  closable: true,
                },
                {
                  id: "panel-movers",
                  widgetId: "movers",
                  title: "Scanner",
                  closable: true,
                },
                {
                  id: "panel-coininfo",
                  widgetId: "coininfo",
                  title: "Info",
                  closable: true,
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

export const DEFAULT_WORKSPACE_ID = "futures-default";
export const DEFAULT_WORKSPACE_NAME = "Futures";

export function cloneFuturesDefaultLayout(): LayoutNode {
  return structuredClone(FUTURES_DEFAULT_LAYOUT);
}
