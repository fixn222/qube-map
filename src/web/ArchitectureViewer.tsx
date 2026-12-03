import React, { useMemo, useState, useEffect } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  MarkerType,
  useNodesState,
  useEdgesState,
  type Node,
  type Edge,
  type NodeProps,
} from '@xyflow/react';
import dagre from '@dagrejs/dagre';
import {
  Search,
  ArrowRight,
  ArrowDown,
  X,
  Box,
  GitBranch,
  ArrowUpRight,
  ArrowDownLeft,
  Sparkles,
  Cpu,
} from 'lucide-react';
import type { ArchitecturalRole, FileNode, RepoGraph } from '../core/types.js';

const ROLE_COLORS: Record<ArchitecturalRole, { bg: string; border: string; text: string; dot: string }> = {
  entrypoint: { bg: 'rgba(16, 185, 129, 0.14)', border: '#10b981', text: '#6ee7b7', dot: '#10b981' },
  core: { bg: 'rgba(99, 102, 241, 0.16)', border: '#6366f1', text: '#a5b4fc', dot: '#6366f1' },
  service: { bg: 'rgba(14, 165, 233, 0.15)', border: '#0ea5e9', text: '#7dd3fc', dot: '#0ea5e9' },
  ui: { bg: 'rgba(236, 72, 153, 0.14)', border: '#ec4899', text: '#f9a8d4', dot: '#ec4899' },
  hook: { bg: 'rgba(168, 85, 247, 0.15)', border: '#a855f7', text: '#d8b4fe', dot: '#a855f7' },
  store: { bg: 'rgba(245, 158, 11, 0.15)', border: '#f59e0b', text: '#fcd34d', dot: '#f59e0b' },
  api: { bg: 'rgba(6, 182, 212, 0.15)', border: '#06b6d4', text: '#67e8f9', dot: '#06b6d4' },
  types: { bg: 'rgba(139, 92, 246, 0.14)', border: '#8b5cf6', text: '#c4b5fd', dot: '#8b5cf6' },
  util: { bg: 'rgba(113, 113, 122, 0.18)', border: '#71717a', text: '#d4d4d8', dot: '#71717a' },
  config: { bg: 'rgba(234, 179, 8, 0.14)', border: '#eab308', text: '#fde047', dot: '#eab308' },
  test: { bg: 'rgba(34, 197, 94, 0.12)', border: '#22c55e', text: '#86efac', dot: '#22c55e' },
  barrel: { bg: 'rgba(100, 116, 139, 0.16)', border: '#64748b', text: '#cbd5e1', dot: '#64748b' },
  unknown: { bg: 'rgba(82, 82, 91, 0.18)', border: '#52525b', text: '#a1a1aa', dot: '#52525b' },
};

interface ModuleNodeData extends Record<string, unknown> {
  fileNode: FileNode;
  isSelected: boolean;
  isConnected: boolean;
  dimmed: boolean;
}

const NODE_WIDTH = 248;
const NODE_HEIGHT = 82;

function ModuleFlowNode({ data }: NodeProps<Node<ModuleNodeData>>) {
  const { fileNode, isSelected, isConnected, dimmed } = data;
  const palette = ROLE_COLORS[fileNode.role] ?? ROLE_COLORS.unknown;
  const fileName = fileNode.relativePath.split('/').pop() ?? fileNode.relativePath;
  const dirName = fileNode.relativePath.includes('/')
    ? fileNode.relativePath.slice(0, fileNode.relativePath.lastIndexOf('/'))
    : '.';

  return (
    <div
      style={{
        width: NODE_WIDTH,
        minHeight: NODE_HEIGHT,
        background: isSelected ? '#1a1a22' : '#111114',
        border: `1px solid ${isSelected ? palette.border : isConnected ? '#52525b' : '#27272a'}`,
        boxShadow: isSelected
          ? `0 0 0 1px ${palette.border}, 0 10px 30px rgba(0,0,0,0.6)`
          : '0 4px 16px rgba(0,0,0,0.35)',
        borderRadius: 10,
        padding: '10px 12px',
        opacity: dimmed ? 0.28 : 1,
        transition: 'opacity 150ms ease, border-color 150ms ease, box-shadow 150ms ease',
        cursor: 'pointer',
      }}
    >
      <Handle type="target" position={Position.Left} style={{ background: palette.dot, width: 7, height: 7, border: 'none' }} />
      <Handle type="source" position={Position.Right} style={{ background: palette.dot, width: 7, height: 7, border: 'none' }} />

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
        <span
          className="mono"
          style={{
            fontSize: 10,
            fontWeight: 600,
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            padding: '2px 6px',
            borderRadius: 5,
            background: palette.bg,
            color: palette.text,
            border: `1px solid ${palette.border}40`,
          }}
        >
          {fileNode.role}
        </span>

        <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10, color: '#71717a' }}>
          {fileNode.isHub && (
            <span style={{ color: '#fbbf24', fontWeight: 600 }} title="High-centrality hub">
              HUB
            </span>
          )}
          <span title="Fan-in / Fan-out">
            {fileNode.fanIn}↓ {fileNode.fanOut}↑
          </span>
        </div>
      </div>

      <div
        className="mono"
        style={{
          fontSize: 12.5,
          fontWeight: 600,
          color: '#fafafa',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
        title={fileNode.relativePath}
      >
        {fileName}
      </div>

      <div
        className="mono"
        style={{
          fontSize: 10.5,
          color: '#71717a',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          marginTop: 2,
        }}
      >
        {dirName} · {fileNode.symbols.length} sym
      </div>
    </div>
  );
}

const nodeTypes = { moduleNode: ModuleFlowNode };

function computeDagreLayout(
  fileNodes: FileNode[],
  graphEdges: RepoGraph['edges'],
  direction: 'LR' | 'TB',
  selectedId: string | null,
  connectedSet: Set<string>,
): { nodes: Node<ModuleNodeData>[]; edges: Edge[] } {
  const dagreGraph = new dagre.graphlib.Graph();
  dagreGraph.setDefaultEdgeLabel(() => ({}));
  dagreGraph.setGraph({
    rankdir: direction,
    nodesep: direction === 'LR' ? 36 : 44,
    ranksep: direction === 'LR' ? 90 : 72,
    marginx: 24,
    marginy: 24,
  });

  const visibleIds = new Set(fileNodes.map((n) => n.relativePath));

  for (const n of fileNodes) {
    dagreGraph.setNode(n.relativePath, { width: NODE_WIDTH, height: NODE_HEIGHT });
  }

  for (const e of graphEdges) {
    if (visibleIds.has(e.source) && visibleIds.has(e.target)) {
      dagreGraph.setEdge(e.source, e.target);
    }
  }

  dagre.layout(dagreGraph);

  const nodes: Node<ModuleNodeData>[] = fileNodes.map((fileNode) => {
    const pos = dagreGraph.node(fileNode.relativePath);
    const isSelected = selectedId === fileNode.relativePath;
    const isConnected = connectedSet.has(fileNode.relativePath);
    const dimmed = Boolean(selectedId && !isSelected && !isConnected);

    return {
      id: fileNode.relativePath,
      type: 'moduleNode',
      position: {
        x: (pos?.x ?? 0) - NODE_WIDTH / 2,
        y: (pos?.y ?? 0) - NODE_HEIGHT / 2,
      },
      data: {
        fileNode,
        isSelected,
        isConnected,
        dimmed,
      },
    };
  });

  const edges: Edge[] = graphEdges
    .filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target))
    .map((e) => {
      const highlighted = selectedId === e.source || selectedId === e.target;
      const dimmed = Boolean(selectedId && !highlighted);
      return {
        id: e.id,
        source: e.source,
        target: e.target,
        animated: highlighted && !e.isTypeOnly,
        style: {
          stroke: highlighted ? '#818cf8' : e.isTypeOnly ? '#3f3f46' : '#52525b',
          strokeWidth: highlighted ? 2 : 1.25,
          strokeDasharray: e.isTypeOnly ? '4 4' : undefined,
          opacity: dimmed ? 0.16 : 0.9,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: highlighted ? '#818cf8' : '#52525b',
          width: 14,
          height: 14,
        },
      };
    });

  return { nodes, edges };
}

interface ArchitectureViewerProps {
  graph: RepoGraph;
}

export const ArchitectureViewer: React.FC<ArchitectureViewerProps> = ({ graph }) => {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [direction, setDirection] = useState<'LR' | 'TB'>('LR');
  const [selectedId, setSelectedId] = useState<string | null>(
    graph.nodes[0]?.relativePath ?? null,
  );

  const availableRoles = useMemo(() => {
    const roles = new Set(graph.nodes.map((n) => n.role));
    return ['all', ...Array.from(roles).sort()];
  }, [graph.nodes]);

  const filteredNodes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return graph.nodes.filter((n) => {
      if (roleFilter !== 'all' && n.role !== roleFilter) return false;
      if (!q) return true;
      return (
        n.relativePath.toLowerCase().includes(q) ||
        n.summary.toLowerCase().includes(q) ||
        n.symbols.some((s) => s.name.toLowerCase().includes(q))
      );
    });
  }, [graph.nodes, search, roleFilter]);

  const selectedNode = useMemo(
    () => graph.nodes.find((n) => n.relativePath === selectedId) ?? null,
    [graph.nodes, selectedId],
  );

  const connectedSet = useMemo(() => {
    const set = new Set<string>();
    if (!selectedNode) return set;
    for (const d of selectedNode.dependencies) set.add(d);
    for (const d of selectedNode.dependents) set.add(d);
    return set;
  }, [selectedNode]);

  const layout = useMemo(
    () => computeDagreLayout(filteredNodes, graph.edges, direction, selectedId, connectedSet),
    [filteredNodes, graph.edges, direction, selectedId, connectedSet],
  );

  const [nodes, setNodes, onNodesChange] = useNodesState(layout.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(layout.edges);

  useEffect(() => {
    setNodes(layout.nodes);
    setEdges(layout.edges);
  }, [layout, setNodes, setEdges]);

  return (
    <div style={{ display: 'flex', height: '100%', width: '100%', position: 'relative' }}>
      {/* Main Graph Canvas */}
      <div style={{ flex: 1, position: 'relative', height: '100%' }}>
        {/* Floating Filter Toolbar */}
        <div
          style={{
            position: 'absolute',
            top: 14,
            left: 14,
            zIndex: 10,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            background: 'rgba(17, 17, 20, 0.9)',
            backdropFilter: 'blur(10px)',
            border: '1px solid #27272a',
            borderRadius: 10,
            padding: '6px 10px',
            boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#a1a1aa' }}>
            <Search size={14} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter files or symbols..."
              style={{
                background: 'transparent',
                border: 'none',
                outline: 'none',
                color: '#fafafa',
                fontSize: 12.5,
                width: 180,
              }}
            />
          </div>

          <div style={{ width: 1, height: 18, background: '#27272a' }} />

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            style={{
              background: '#18181b',
              border: '1px solid #27272a',
              borderRadius: 6,
              color: '#e4e4e7',
              fontSize: 12,
              padding: '4px 8px',
              outline: 'none',
              cursor: 'pointer',
            }}
          >
            {availableRoles.map((r) => (
              <option key={r} value={r}>
                {r === 'all' ? 'All Roles' : r}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setDirection((d) => (d === 'LR' ? 'TB' : 'LR'))}
            title="Toggle layout direction"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              background: '#18181b',
              border: '1px solid #27272a',
              borderRadius: 6,
              color: '#e4e4e7',
              fontSize: 12,
              padding: '4px 9px',
              cursor: 'pointer',
            }}
          >
            {direction === 'LR' ? <ArrowRight size={13} /> : <ArrowDown size={13} />}
            <span>{direction}</span>
          </button>
        </div>

        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          nodeTypes={nodeTypes}
          onNodeClick={(_evt, node) => setSelectedId(node.id)}
          onPaneClick={() => setSelectedId(null)}
          fitView
          fitViewOptions={{ padding: 0.18 }}
          minZoom={0.15}
          maxZoom={2}
        >
          <Background color="#27272a" gap={20} size={1} />
          <Controls />
          <MiniMap
            nodeColor={(n) => {
              const fn = (n.data as ModuleNodeData | undefined)?.fileNode;
              return fn ? (ROLE_COLORS[fn.role]?.dot ?? '#6366f1') : '#6366f1';
            }}
            maskColor="rgba(9, 9, 11, 0.72)"
          />
        </ReactFlow>
      </div>

      {/* Right-hand Symbol Inspector */}
      {selectedNode && (
        <aside
          style={{
            width: 360,
            borderLeft: '1px solid #27272a',
            background: '#111114',
            display: 'flex',
            flexDirection: 'column',
            height: '100%',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              padding: '14px 16px',
              borderBottom: '1px solid #27272a',
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                <span
                  className="mono"
                  style={{
                    fontSize: 10.5,
                    fontWeight: 600,
                    textTransform: 'uppercase',
                    padding: '2px 7px',
                    borderRadius: 5,
                    background: ROLE_COLORS[selectedNode.role].bg,
                    color: ROLE_COLORS[selectedNode.role].text,
                    border: `1px solid ${ROLE_COLORS[selectedNode.role].border}50`,
                  }}
                >
                  {selectedNode.role}
                </span>
                <span
                  className="mono"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 10.5,
                    color: '#a1a1aa',
                    background: '#18181b',
                    border: '1px solid #27272a',
                    padding: '2px 6px',
                    borderRadius: 5,
                  }}
                >
                  {selectedNode.classifiedBy === 'ollama' ? (
                    <Sparkles size={10} color="#818cf8" />
                  ) : (
                    <Cpu size={10} color="#71717a" />
                  )}
                  {selectedNode.classifiedBy}
                </span>
              </div>
              <div
                className="mono"
                style={{ fontSize: 13, fontWeight: 600, color: '#fafafa', wordBreak: 'break-all' }}
              >
                {selectedNode.relativePath}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedId(null)}
              style={{
                background: 'transparent',
                border: 'none',
                color: '#71717a',
                cursor: 'pointer',
                padding: 4,
              }}
              title="Close inspector"
            >
              <X size={16} />
            </button>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 18 }}>
            {/* Summary */}
            <div>
              <div style={{ fontSize: 11, fontWeight: 600, color: '#71717a', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>
                Architectural Summary
              </div>
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: '#d4d4d8' }}>
                {selectedNode.summary}
              </p>
            </div>

            {/* Metrics Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
              {[
                { label: 'Fan-In', value: selectedNode.fanIn },
                { label: 'Fan-Out', value: selectedNode.fanOut },
                { label: 'Score', value: selectedNode.centralityScore },
                { label: 'LOC', value: selectedNode.linesOfCode },
              ].map((m) => (
                <div
                  key={m.label}
                  style={{
                    background: '#18181b',
                    border: '1px solid #27272a',
                    borderRadius: 8,
                    padding: '8px 10px',
                  }}
                >
                  <div style={{ fontSize: 10.5, color: '#71717a' }}>{m.label}</div>
                  <div className="mono" style={{ fontSize: 14, fontWeight: 600, color: '#fafafa', marginTop: 2 }}>
                    {m.value}
                  </div>
                </div>
              ))}
            </div>

            {/* Symbols */}
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 11,
                  fontWeight: 600,
                  color: '#71717a',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  marginBottom: 8,
                }}
              >
                <Box size={12} />
                <span>Symbols ({selectedNode.symbols.length})</span>
              </div>
              {selectedNode.symbols.length === 0 ? (
                <div style={{ fontSize: 12, color: '#71717a' }}>No top-level symbols extracted.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {selectedNode.symbols.map((sym, idx) => (
                    <div
                      key={`${sym.name}-${sym.line}-${idx}`}
                      style={{
                        background: '#18181b',
                        border: '1px solid #27272a',
                        borderRadius: 7,
                        padding: '7px 10px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <span className="mono" style={{ fontSize: 12, fontWeight: 600, color: '#e4e4e7' }}>
                          {sym.name}
                        </span>
                        <span className="mono" style={{ fontSize: 10.5, color: '#818cf8' }}>
                          {sym.kind} · L{sym.line}
                        </span>
                      </div>
                      {sym.signature && (
                        <div
                          className="mono"
                          style={{
                            fontSize: 11,
                            color: '#71717a',
                            marginTop: 3,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                          title={sym.signature}
                        >
                          {sym.signature}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Dependencies */}
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 11,
                  fontWeight: 600,
                  color: '#71717a',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  marginBottom: 8,
                }}
              >
                <ArrowUpRight size={12} />
                <span>Imports ({selectedNode.dependencies.length})</span>
              </div>
              {selectedNode.dependencies.length === 0 ? (
                <div style={{ fontSize: 12, color: '#71717a' }}>No internal dependencies.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {selectedNode.dependencies.map((dep) => (
                    <button
                      key={dep}
                      type="button"
                      onClick={() => setSelectedId(dep)}
                      className="mono"
                      style={{
                        textAlign: 'left',
                        background: '#18181b',
                        border: '1px solid #27272a',
                        borderRadius: 6,
                        padding: '6px 9px',
                        color: '#a5b4fc',
                        fontSize: 11.5,
                        cursor: 'pointer',
                      }}
                    >
                      {dep}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Dependents */}
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 11,
                  fontWeight: 600,
                  color: '#71717a',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  marginBottom: 8,
                }}
              >
                <ArrowDownLeft size={12} />
                <span>Imported By ({selectedNode.dependents.length})</span>
              </div>
              {selectedNode.dependents.length === 0 ? (
                <div style={{ fontSize: 12, color: '#71717a' }}>No internal dependents.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {selectedNode.dependents.map((dep) => (
                    <button
                      key={dep}
                      type="button"
                      onClick={() => setSelectedId(dep)}
                      className="mono"
                      style={{
                        textAlign: 'left',
                        background: '#18181b',
                        border: '1px solid #27272a',
                        borderRadius: 6,
                        padding: '6px 9px',
                        color: '#6ee7b7',
                        fontSize: 11.5,
                        cursor: 'pointer',
                      }}
                    >
                      {dep}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* SHA-256 */}
            <div style={{ borderTop: '1px solid #27272a', paddingTop: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#71717a' }}>
                <GitBranch size={12} />
                <span className="mono">SHA-256: {selectedNode.sha256.slice(0, 16)}…</span>
              </div>
            </div>
          </div>
        </aside>
      )}
    </div>
  );
};
