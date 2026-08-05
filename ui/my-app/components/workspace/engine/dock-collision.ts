import {
  closestCenter,
  pointerWithin,
  rectIntersection,
  type CollisionDetection,
  type Collision,
} from "@dnd-kit/core";

function edgePriority(id: string): number {
  // Lower = preferred when multiple drop zones overlap under the pointer
  if (id.includes("-tab")) return 0;
  if (id.includes("-left") || id.includes("-right")) return 1;
  if (id.includes("-top") || id.includes("-bottom")) return 1;
  if (id.includes("-float")) return 2;
  return 3;
}

/**
 * Prefer precise pointer hits on dock zones / tabs; fall back to rect + center.
 * When several drop zones overlap, pick the most specific edge (tab > side > float).
 */
export const dockCollisionDetection: CollisionDetection = (args) => {
  const pointerHits = pointerWithin(args);
  if (pointerHits.length > 0) {
    const drops = pointerHits.filter((c) => String(c.id).startsWith("drop-"));
    const tabs = pointerHits.filter((c) => String(c.id).startsWith("tab-"));
    if (drops.length > 0) {
      return [...drops].sort(
        (a, b) => edgePriority(String(a.id)) - edgePriority(String(b.id)),
      ) as Collision[];
    }
    if (tabs.length > 0) return tabs;
    return pointerHits;
  }

  const rectHits = rectIntersection(args);
  if (rectHits.length > 0) {
    const drops = rectHits.filter((c) => String(c.id).startsWith("drop-"));
    if (drops.length > 0) {
      return [...drops].sort(
        (a, b) => edgePriority(String(a.id)) - edgePriority(String(b.id)),
      ) as Collision[];
    }
    return rectHits;
  }

  return closestCenter(args);
};
