/**
 * Web Worker for heavy market computations (depth aggregation, liq clusters).
 * Phase 3 contract — postMessage API.
 */

export type WorkerRequest =
  | {
      type: "aggregateDepth";
      id: string;
      bids: Array<{ price: number; qty: number }>;
      asks: Array<{ price: number; qty: number }>;
      tick: number;
      rows: number;
    }
  | {
      type: "liqClusters";
      id: string;
      mark: number;
      levels: number[];
    };

export type WorkerResponse =
  | {
      type: "aggregateDepth";
      id: string;
      bids: Array<{ price: number; qty: number; total: number }>;
      asks: Array<{ price: number; qty: number; total: number }>;
    }
  | {
      type: "liqClusters";
      id: string;
      clusters: Array<{ price: number; intensity: number }>;
    };

function groupLevels(
  levels: Array<{ price: number; qty: number }>,
  tick: number,
  side: "bid" | "ask",
  rows: number,
) {
  if (!(tick > 0) || levels.length === 0) return [];
  const map = new Map<number, number>();
  for (const l of levels) {
    const bucket =
      side === "bid"
        ? Math.floor(l.price / tick) * tick
        : Math.ceil(l.price / tick) * tick;
    map.set(bucket, (map.get(bucket) ?? 0) + l.qty);
  }
  const sorted = [...map.entries()]
    .map(([price, qty]) => ({ price, qty }))
    .sort((a, b) => (side === "bid" ? b.price - a.price : a.price - b.price))
    .slice(0, rows);
  let total = 0;
  return sorted.map((l) => {
    total += l.qty;
    return { ...l, total };
  });
}

self.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data;
  if (msg.type === "aggregateDepth") {
    const bids = groupLevels(msg.bids, msg.tick, "bid", msg.rows);
    const asks = groupLevels(msg.asks, msg.tick, "ask", msg.rows);
    const res: WorkerResponse = {
      type: "aggregateDepth",
      id: msg.id,
      bids,
      asks,
    };
    (self as unknown as Worker).postMessage(res);
    return;
  }
  if (msg.type === "liqClusters") {
    const clusters = msg.levels.map((price, i) => ({
      price,
      intensity: Math.max(
        0,
        1 - Math.abs(price - msg.mark) / Math.max(msg.mark * 0.05, 1),
      ) * ((i % 5) + 1),
    }));
    const res: WorkerResponse = {
      type: "liqClusters",
      id: msg.id,
      clusters,
    };
    (self as unknown as Worker).postMessage(res);
  }
};

export {};
