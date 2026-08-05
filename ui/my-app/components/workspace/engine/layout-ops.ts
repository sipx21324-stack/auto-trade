import type {
  DockEdge,
  FloatingPanel,
  LayoutNode,
  LayoutSnapshot,
  PanelInstance,
} from "../registry/types";

function newId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

export function collectPanelIds(node: LayoutNode): string[] {
  if (node.type === "panel") return [node.id];
  if (node.type === "tabs") return node.panels.map((p) => p.id);
  return node.children.flatMap(collectPanelIds);
}

export function collectWidgetIds(
  node: LayoutNode,
  floats: FloatingPanel[] = [],
): string[] {
  const fromTree =
    node.type === "panel"
      ? [node.widgetId]
      : node.type === "tabs"
        ? node.panels.map((p) => p.widgetId)
        : node.children.flatMap((c) => collectWidgetIds(c));
  return [...fromTree, ...floats.map((f) => f.widgetId)];
}

export function findPanel(
  node: LayoutNode,
  panelId: string,
): PanelInstance | null {
  if (node.type === "panel") {
    return node.id === panelId
      ? {
          id: node.id,
          widgetId: node.widgetId,
          props: node.props,
          closable: node.closable,
        }
      : null;
  }
  if (node.type === "tabs") {
    return node.panels.find((p) => p.id === panelId) ?? null;
  }
  for (const child of node.children) {
    const hit = findPanel(child, panelId);
    if (hit) return hit;
  }
  return null;
}

export function updateSplitSizes(
  node: LayoutNode,
  splitId: string,
  sizes: number[],
): LayoutNode {
  if (node.type === "split") {
    if (node.id === splitId) return { ...node, sizes };
    return {
      ...node,
      children: node.children.map((c) => updateSplitSizes(c, splitId, sizes)),
    };
  }
  return node;
}

export function setTabsActive(
  node: LayoutNode,
  tabsId: string,
  activeId: string,
): LayoutNode {
  if (node.type === "tabs" && node.id === tabsId) {
    return { ...node, activeId };
  }
  if (node.type === "split") {
    return {
      ...node,
      children: node.children.map((c) => setTabsActive(c, tabsId, activeId)),
    };
  }
  return node;
}

export function reorderTabs(
  node: LayoutNode,
  tabsId: string,
  activeId: string,
  overId: string,
): LayoutNode {
  if (node.type === "tabs" && node.id === tabsId) {
    const from = node.panels.findIndex((p) => p.id === activeId);
    const to = node.panels.findIndex((p) => p.id === overId);
    if (from < 0 || to < 0 || from === to) return node;
    const panels = [...node.panels];
    const [moved] = panels.splice(from, 1);
    panels.splice(to, 0, moved!);
    return { ...node, panels, activeId };
  }
  if (node.type === "split") {
    return {
      ...node,
      children: node.children.map((c) =>
        reorderTabs(c, tabsId, activeId, overId),
      ),
    };
  }
  return node;
}

export function removePanel(
  node: LayoutNode,
  panelId: string,
): LayoutNode | null {
  if (node.type === "panel") {
    return node.id === panelId ? null : node;
  }
  if (node.type === "tabs") {
    const panels = node.panels.filter((p) => p.id !== panelId);
    if (panels.length === 0) return null;
    const activeId =
      node.activeId === panelId ? panels[0]!.id : node.activeId;
    return { ...node, panels, activeId };
  }
  const children = node.children
    .map((c) => removePanel(c, panelId))
    .filter((c): c is LayoutNode => c != null);
  if (children.length === 0) return null;
  if (children.length === 1) return children[0]!;
  const sizes = children.map(() => 100 / children.length);
  return { ...node, children, sizes };
}

function toLeaf(panel: PanelInstance): LayoutNode {
  return {
    type: "panel",
    id: panel.id,
    widgetId: panel.widgetId,
    props: panel.props,
    closable: panel.closable ?? true,
  };
}

export function addPanelToRoot(
  root: LayoutNode,
  panel: PanelInstance,
  edge: DockEdge = "right",
): LayoutNode {
  const leaf = toLeaf(panel);

  if (edge === "tab" && root.type === "tabs") {
    return {
      ...root,
      panels: [...root.panels, panel],
      activeId: panel.id,
    };
  }

  if (edge === "top") {
    return {
      type: "split",
      id: newId("split"),
      direction: "column",
      sizes: [30, 70],
      children: [leaf, root],
    };
  }

  if (edge === "bottom") {
    return {
      type: "split",
      id: newId("split"),
      direction: "column",
      sizes: [70, 30],
      children: [root, leaf],
    };
  }

  if (edge === "left") {
    return {
      type: "split",
      id: newId("split"),
      direction: "row",
      sizes: [30, 70],
      children: [leaf, root],
    };
  }

  // right / float-as-dock fallback
  return {
    type: "split",
    id: newId("split"),
    direction: "row",
    sizes: [70, 30],
    children: [root, leaf],
  };
}

export function dockPanel(
  root: LayoutNode,
  panelId: string,
  targetId: string,
  edge: DockEdge,
): LayoutNode {
  const found = findPanel(root, panelId);
  if (!found) return root;
  const panel: PanelInstance = found;
  const without = removePanel(root, panelId);
  if (!without) {
    return toLeaf(panel);
  }

  if (edge === "float") {
    // Caller should use floatPanel — keep tree without the panel
    return without;
  }

  function insert(node: LayoutNode): LayoutNode {
    if (node.type === "panel" && node.id === targetId) {
      if (edge === "tab") {
        return {
          type: "tabs",
          id: newId("tabs"),
          activeId: panel.id,
          panels: [
            {
              id: node.id,
              widgetId: node.widgetId,
              props: node.props,
              closable: node.closable,
            },
            panel,
          ],
        };
      }
      const leaf = toLeaf(panel);
      const direction: "row" | "column" =
        edge === "top" || edge === "bottom" ? "column" : "row";
      const children =
        edge === "left" || edge === "top" || edge === "bottom"
          ? edge === "bottom"
            ? [node, leaf]
            : [leaf, node]
          : [node, leaf];
      return {
        type: "split",
        id: newId("split"),
        direction,
        sizes: [50, 50],
        children,
      };
    }
    if (node.type === "tabs" && (node.id === targetId || edge === "tab")) {
      const hitTab =
        node.id === targetId ||
        node.panels.some((p) => p.id === targetId);
      if (hitTab) {
        return {
          ...node,
          panels: [...node.panels, panel],
          activeId: panel.id,
        };
      }
    }
    if (node.type === "split") {
      return {
        ...node,
        children: node.children.map(insert),
      };
    }
    return node;
  }

  return insert(without);
}

export function createPanelInstance(widgetId: string): PanelInstance {
  return {
    id: newId(`panel-${widgetId}`),
    widgetId,
    closable: true,
  };
}

export function createFloatingPanel(
  panel: PanelInstance,
  opts?: Partial<Pick<FloatingPanel, "x" | "y" | "width" | "height" | "zIndex">>,
): FloatingPanel {
  return {
    id: panel.id,
    widgetId: panel.widgetId,
    title: panel.title,
    props: panel.props,
    closable: panel.closable ?? true,
    x: opts?.x ?? 80,
    y: opts?.y ?? 80,
    width: opts?.width ?? 380,
    height: opts?.height ?? 420,
    zIndex: opts?.zIndex ?? 40,
  };
}

/** Detach panel from tree into a floating window. */
export function floatPanelFromTree(
  snapshot: LayoutSnapshot,
  panelId: string,
  position?: { x: number; y: number },
): LayoutSnapshot {
  const found = findPanel(snapshot.layout, panelId);
  if (!found) {
    // maybe already floating
    return snapshot;
  }
  const nextLayout = removePanel(snapshot.layout, panelId);
  const float = createFloatingPanel(found, {
    x: position?.x ?? 96,
    y: position?.y ?? 96,
    zIndex:
      (snapshot.floats.reduce((m, f) => Math.max(m, f.zIndex), 30) || 30) + 1,
  });
  return {
    layout: nextLayout ?? snapshot.layout,
    floats: [...snapshot.floats.filter((f) => f.id !== panelId), float],
  };
}

/** Dock a floating panel back into the layout tree. */
export function dockFloatingPanel(
  snapshot: LayoutSnapshot,
  floatId: string,
  targetId: string,
  edge: DockEdge,
): LayoutSnapshot {
  const float = snapshot.floats.find((f) => f.id === floatId);
  if (!float) return snapshot;
  const panel: PanelInstance = {
    id: float.id,
    widgetId: float.widgetId,
    title: float.title,
    props: float.props,
    closable: float.closable,
  };
  const floats = snapshot.floats.filter((f) => f.id !== floatId);
  if (edge === "float") {
    return { layout: snapshot.layout, floats: [...floats, float] };
  }
  const temp: LayoutNode = {
    type: "split",
    id: newId("tmp"),
    direction: "row",
    sizes: [90, 10],
    children: [snapshot.layout, toLeaf(panel)],
  };
  return { layout: dockPanel(temp, panel.id, targetId, edge), floats };
}

export function updateFloat(
  floats: FloatingPanel[],
  id: string,
  patch: Partial<FloatingPanel>,
): FloatingPanel[] {
  return floats.map((f) =>
    f.id === id ? { ...f, ...patch, id: f.id, widgetId: f.widgetId } : f,
  );
}

export function closeFloat(
  floats: FloatingPanel[],
  id: string,
): FloatingPanel[] {
  return floats.filter((f) => f.id !== id);
}

export function cloneSnapshot(s: LayoutSnapshot): LayoutSnapshot {
  return structuredClone(s);
}
