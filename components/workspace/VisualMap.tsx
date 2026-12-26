"use client";
import { memo, useCallback, useMemo } from "react";
import { Background, Controls, Handle, MiniMap, Position, ReactFlow, type Node, type NodeProps, type Edge, type NodeChange, applyNodeChanges } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { AlertTriangle, BookOpen, Circle, ShieldCheck, Waypoints } from "lucide-react";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import type { StudyNode } from "@/types/workspace";
import { cn } from "@/lib/utils";
import { useIsDark } from "@/components/theme/theme";

type FlowData = { n: StudyNode; selected: boolean };

const StudyFlowNode = memo(function StudyFlowNode({ data }: NodeProps<Node<FlowData>>) {
  const { n, selected } = data;
  const root = n.level === 0;
  return (
    <div
      className={cn(
        "w-[200px] rounded-2xl border px-3 py-2.5 text-left shadow-[var(--shadow-soft)] transition-all duration-150",
        selected
          ? "border-blue-500 bg-blue-600 text-white ring-4 ring-blue-500/20"
          : root
            ? "border-slate-300 bg-slate-50 text-slate-900"
            : "border-slate-200 bg-surface text-slate-900 hover:border-blue-300 hover:shadow-[var(--shadow-lift)]",
      )}
    >
      <Handle type="target" position={Position.Top} className="!h-1.5 !w-1.5 !border-0 !bg-slate-300" />
      <div className="flex items-center gap-1.5">
        {root ? <BookOpen className="h-3.5 w-3.5 shrink-0 opacity-70" /> : n.level === 1 ? <Waypoints className="h-3.5 w-3.5 shrink-0 opacity-70" /> : <Circle className="h-3 w-3 shrink-0 opacity-60" />}
        <span className="truncate text-[12.5px] font-semibold">{n.label}</span>
        <span className="ml-auto flex shrink-0 items-center gap-1">
          {n.flags.length > 0 && <AlertTriangle className={cn("h-3.5 w-3.5", selected ? "text-amber-200" : "text-amber-500")} />}
          {n.lastEditedBy === "human" && <ShieldCheck className={cn("h-3.5 w-3.5", selected ? "text-emerald-200" : "text-emerald-600")} />}
        </span>
      </div>
      <p className={cn("mt-1 line-clamp-2 text-[11px] leading-snug", selected ? "text-blue-100" : "text-slate-500")}>{n.summary}</p>
      <p className={cn("mt-1.5 text-[10px] font-medium", selected ? "text-blue-200" : "text-blue-600/80")}>p. {n.sources.slice(0, 3).join(", ")}</p>
      <Handle type="source" position={Position.Bottom} className="!h-1.5 !w-1.5 !border-0 !bg-slate-300" />
    </div>
  );
});

const nodeTypes = { study: StudyFlowNode };

export function VisualMap() {
  const dark = useIsDark();
  const study = useWorkspaceStore((s) => s.study);
  const selectedId = useWorkspaceStore((s) => s.selectedId);
  const select = useWorkspaceStore((s) => s.select);
  const moveNode = useWorkspaceStore((s) => s.moveNode);

  const nodes: Node<FlowData>[] = useMemo(
    () => (study?.nodes ?? []).map((n) => ({ id: n.id, type: "study", position: { x: n.x, y: n.y }, data: { n, selected: n.id === selectedId } })),
    [study?.nodes, selectedId],
  );
  const edges: Edge[] = useMemo(
    () =>
      (study?.edges ?? []).map((e) => ({
        ...e,
        type: "smoothstep",
        animated: e.source === selectedId || e.target === selectedId,
        style: e.source === selectedId || e.target === selectedId ? { stroke: "var(--color-blue-500)", strokeWidth: 2 } : undefined,
      })),
    [study?.edges, selectedId],
  );

  const onNodesChange = useCallback(
    (changes: NodeChange<Node<FlowData>>[]) => {
      const next = applyNodeChanges(changes, nodes);
      for (const c of changes) if (c.type === "position" && c.position && !c.dragging) {
        const n = next.find((x) => x.id === c.id);
        if (n) moveNode(n.id, n.position.x, n.position.y);
      }
    },
    [nodes, moveNode],
  );

  return (
    <div className="dot-grid h-full w-full">
      <ReactFlow
        colorMode={dark ? "dark" : "light"}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onNodeClick={(_, n) => select(n.id)}
        onPaneClick={() => select(null)}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        minZoom={0.3}
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={18} color="var(--color-slate-200)" />
        <Controls showInteractive={false} position="bottom-left" />
        <MiniMap className="!hidden sm:!block" pannable zoomable position="bottom-right" style={{ width: 150, height: 96 }} nodeColor={(n) => ((n.data as FlowData).selected ? "var(--color-blue-500)" : "var(--color-slate-300)")} maskColor="color-mix(in oklab, var(--color-canvas) 70%, transparent)" />
      </ReactFlow>
    </div>
  );
}
