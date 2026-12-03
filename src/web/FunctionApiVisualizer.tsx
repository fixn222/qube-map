import React, { useEffect, useMemo, useState } from 'react';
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
import { Search, Shield, ShieldAlert, ShieldCheck, Globe, FunctionSquare } from 'lucide-react';
import type { RepoGraph, SecurityProfile } from '../core/types.js';

type FnNodeKind = 'function' | 'component' | 'endpoint';

interface FnNodeBase {
  kind: FnNodeKind;
  label: string;
  sublabel: string;
  filePath: string;
  line: number;
  signature?: string;
  method?: string;
  securityStatus?: SecurityProfile['status'];
}

type FnNodeData = FnNodeBase & Record<string, unknown> & { isSelected: boolean };

const NODE_W = 240;
const NODE_H = 74;

const SECURITY_COLOR: Record<SecurityProfile['status'], string> = {
  protected: '#10b981',
  validated: '#06b6d4',
  public: '#71717a',
  warning: '#f59e0b',
};

function FunctionMapNode({ data }: NodeProps<Node<FnNodeData>>) {
  const isEndpoint = data.kind === 'endpoint';
  const accent = isEndpoint
    ? SECURITY_COLOR[data.securityStatus ?? 'public']
    : data.kind === 'component'
      ? '#ec4899'
      : '#6366f1';

  return (
    <div
      style={{
        width: NODE_W,
        minHeight: NODE_H,
        background: data.isSelected ? '#1a1a22' : '#111114',
        border: `1px solid ${data.isSelected ? accent : '#27272a'}`,
        boxShadow: data.isSelected ? `0 0 0 1px ${accent}, 0 10px 28px rgba(0,0,0,0.6)` : '0 4px 14px rgba(0,0,0,0.35)',
        borderRadius: 10,
        padding: '9px 12px',
        cursor: 'pointer',
      }}
    >
      <Handle type="target" position={Position.Left} style={{ background: accent, width: 7, height: 7, border: 'none' }} />
      <Handle type="source" position={Position.Right} style={{ background: accent, width: 7, height: 7, border: 'none' }} />

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 4 }}>
        <span
          className="mono"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            fontSize: 10,
            fontWeight: 600,
            textTransform: 'uppercase',
            padding: '2px 6px',
            borderRadius: 5,
            background: `${accent}22`,
            color: accent,
            border: `1px solid ${accent}44`,
          }}
        >
          {isEndpoint ? <Globe size={10} /> : <FunctionSquare size={10} />}
          {isEndpoint ? data.method ?? 'API' : data.kind}
        </span>

        {isEndpoint && data.securityStatus && (
          <span className="mono" style={{ fontSize: 10, color: SECURITY_COLOR[data.securityStatus] }}>
            {data.securityStatus}
          </span>
        )}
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
        title={data.label}
      >
        {data.label}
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
        {data.sublabel} :L{data.line}
      </div>
    </div>
  );
}

const nodeTypes = { fnNode: FunctionMapNode };

interface FunctionApiVisualizerProps {
  graph: RepoGraph;
}

export const FunctionApiVisualizer: React.FC<FunctionApiVisualizerProps> = ({ graph }) => {
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'endpoints' | 'functions'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const built = useMemo(() => {
    const rawNodes = new Map<string, FnNodeBase>();
    const rawEdges: Array<{ id: string; source: string; target: string; label?: string; isFetch?: boolean }> = [];
    const fnNameToIds = new Map<string, string[]>();

    // 1. Register functions & components from AST
    for (const file of graph.nodes) {
      for (const sym of file.symbols) {
        if (sym.kind !== 'function' && sym.kind !== 'component') continue;
        const id = `fn:${file.relativePath}:${sym.name}`;
        rawNodes.set(id, {
          kind: sym.kind === 'component' ? 'component' : 'function',
          label: sym.name,
          sublabel: file.relativePath.split('/').pop() ?? file.relativePath,
          filePath: file.relativePath,
          line: sym.line,
          signature: sym.signature,
        });
        const list = fnNameToIds.get(sym.name) ?? [];
        list.push(id);
        fnNameToIds.set(sym.name, list);
      }

      // 2. Register API endpoints
      for (const ep of file.apiEndpoints) {
        const id = `ep:${file.relativePath}:${ep.method}:${ep.path}`;
        rawNodes.set(id, {
          kind: 'endpoint',
          label: ep.path,
          sublabel: file.relativePath.split('/').pop() ?? file.relativePath,
          filePath: file.relativePath,
          line: ep.line,
          method: ep.method,
          securityStatus: file.security.status,
        });
      }
    }

    // 3. Connect UI fetch calls -> API endpoints
    for (const conn of graph.apiConnections ?? []) {
      const sourceCandidates = fnNameToIds.get(conn.callerFunction) ?? [];
      const sourceId =
        sourceCandidates.find((id) => id.startsWith(`fn:${conn.uiFile}:`)) ??
        `fn:${conn.uiFile}:${conn.callerFunction}`;

      if (!rawNodes.has(sourceId)) {
        rawNodes.set(sourceId, {
          kind: 'component',
          label: conn.callerFunction,
          sublabel: conn.uiFile.split('/').pop() ?? conn.uiFile,
          filePath: conn.uiFile,
          line: 1,
        });
      }

      const targetId = `ep:${conn.apiFile}:${conn.method}:${conn.path}`;
      if (rawNodes.has(targetId)) {
        rawEdges.push({
          id: `fetch:${sourceId}->${targetId}`,
          source: sourceId,
          target: targetId,
          label: `fetch ${conn.method}`,
          isFetch: true,
        });
      }
    }

    // 4. Connect function -> function calls (same file or unique exported symbol)
    const seenEdge = new Set<string>(rawEdges.map((e) => `${e.source}->${e.target}`));
    for (const file of graph.nodes) {
      for (const call of file.functionCalls ?? []) {
        const callerId = `fn:${file.relativePath}:${call.caller}`;
        if (!rawNodes.has(callerId)) continue;

        const targets = fnNameToIds.get(call.callee) ?? [];
        const sameFile = targets.find((t) => t.startsWith(`fn:${file.relativePath}:`));
        const targetId = sameFile ?? (targets.length === 1 ? targets[0] : undefined);
        if (!targetId || targetId === callerId) continue;

        const edgeKey = `${callerId}->${targetId}`;
        if (seenEdge.has(edgeKey)) continue;
        seenEdge.add(edgeKey);

        rawEdges.push({
          id: `call:${edgeKey}`,
          source: callerId,
          target: targetId,
        });
      }
    }

    // Filter nodes
    const q = search.trim().toLowerCase();
    const visibleIds = new Set<string>();
    for (const [id, data] of rawNodes.entries()) {
      if (kindFilter === 'endpoints' && data.kind !== 'endpoint') continue;
      if (kindFilter === 'functions' && data.kind === 'endpoint') continue;
      if (q && !data.label.toLowerCase().includes(q) && !data.filePath.toLowerCase().includes(q)) {
        continue;
      }
      visibleIds.add(id);
    }

    // Dagre layout
    const g = new dagre.graphlib.Graph();
    g.setDefaultEdgeLabel(() => ({}));
    g.setGraph({ rankdir: 'LR', nodesep: 32, ranksep: 88, marginx: 24, marginy: 24 });

    for (const id of visibleIds) {
      g.setNode(id, { width: NODE_W, height: NODE_H });
    }
    const visibleEdges = rawEdges.filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target));
    for (const e of visibleEdges) {
      g.setEdge(e.source, e.target);
    }
    dagre.layout(g);

    const nodes: Node<FnNodeData>[] = Array.from(visibleIds).map((id) => {
      const pos = g.node(id);
      const base = rawNodes.get(id)!;
      return {
        id,
        type: 'fnNode',
        position: { x: (pos?.x ?? 0) - NODE_W / 2, y: (pos?.y ?? 0) - NODE_H / 2 },
        data: { ...base, isSelected: selectedId === id },
      };
    });

    const edges: Edge[] = visibleEdges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      label: e.label,
      animated: Boolean(e.isFetch),
      labelStyle: { fill: '#67e8f9', fontSize: 10, fontFamily: 'var(--font-mono)' },
      labelBgStyle: { fill: '#111114', fillOpacity: 0.9 },
      style: {
        stroke: e.isFetch ? '#06b6d4' : '#52525b',
        strokeWidth: e.isFetch ? 2 : 1.25,
      },
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: e.isFetch ? '#06b6d4' : '#52525b',
        width: 14,
        height: 14,
      },
    }));

    return { nodes, edges, rawNodes };
  }, [graph, search, kindFilter, selectedId]);

  const [nodes, setNodes, onNodesChange] = useNodesState(built.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(built.edges);

  useEffect(() => {
    setNodes(built.nodes);
    setEdges(built.edges);
  }, [built.nodes, built.edges, setNodes, setEdges]);

  const selectedData = selectedId ? built.rawNodes.get(selectedId) ?? null : null;
  const selectedFile = selectedData
    ? graph.nodes.find((n) => n.relativePath === selectedData.filePath) ?? null
    : null;

  return (
    <div style={{ display: 'flex', height: '100%', width: '100%', position: 'relative' }}>
      <div style={{ flex: 1, position: 'relative', height: '100%' }}>
        <div
          style={{
            position: 'absolute',
            top: 14,
            left: 14,
            zIndex: 10,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            background: 'rgba(17, 17, 20, 0.92)',
            border: '1px solid #27272a',
            borderRadius: 10,
            padding: '6px 10px',
          }}
        >
          <Search size={14} color="#a1a1aa" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter functions or /api routes..."
            style={{
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: '#fafafa',
              fontSize: 12.5,
              width: 200,
            }}
          />
          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as 'all' | 'endpoints' | 'functions')}
            style={{
              background: '#18181b',
              border: '1px solid #27272a',
              borderRadius: 6,
              color: '#e4e4e7',
              fontSize: 12,
              padding: '4px 8px',
            }}
          >
            <option value="all">Functions + APIs</option>
            <option value="endpoints">API Endpoints Only</option>
            <option value="functions">Functions Only</option>
          </select>
        </div>

        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          nodeTypes={nodeTypes}
          onNodeClick={(_e, n) => setSelectedId(n.id)}
          onPaneClick={() => setSelectedId(null)}
          fitView
          fitViewOptions={{ padding: 0.2 }}
          minZoom={0.15}
          maxZoom={2}
        >
          <Background color="#27272a" gap={20} size={1} />
          <Controls />
          <MiniMap maskColor="rgba(9, 9, 11, 0.72)" />
        </ReactFlow>
      </div>

      {selectedData && (
        <aside
          style={{
            width: 340,
            borderLeft: '1px solid #27272a',
            background: '#111114',
            padding: 16,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <div>
            <div className="mono" style={{ fontSize: 11, color: '#818cf8', textTransform: 'uppercase' }}>
              {selectedData.kind === 'endpoint' ? `${selectedData.method} Endpoint` : selectedData.kind}
            </div>
            <div className="mono" style={{ fontSize: 14, fontWeight: 600, color: '#fafafa', marginTop: 4 }}>
              {selectedData.label}
            </div>
            <div className="mono" style={{ fontSize: 11.5, color: '#71717a', marginTop: 3 }}>
              {selectedData.filePath} :L{selectedData.line}
            </div>
          </div>

          {selectedData.signature && (
            <div
              className="mono"
              style={{
                background: '#18181b',
                border: '1px solid #27272a',
                borderRadius: 8,
                padding: '8px 10px',
                fontSize: 11.5,
                color: '#d4d4d8',
              }}
            >
              {selectedData.label}
              {selectedData.signature}
            </div>
          )}

          {selectedFile && (
            <div
              style={{
                background: '#18181b',
                border: '1px solid #27272a',
                borderRadius: 8,
                padding: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: '#fafafa', marginBottom: 6 }}>
                {selectedFile.security.status === 'protected' ? (
                  <ShieldCheck size={14} color="#10b981" />
                ) : selectedFile.security.status === 'warning' ? (
                  <ShieldAlert size={14} color="#f59e0b" />
                ) : (
                  <Shield size={14} color="#06b6d4" />
                )}
                <span>Security: {selectedFile.security.status}</span>
              </div>
              <div style={{ fontSize: 12, color: '#a1a1aa' }}>
                Auth signals: {selectedFile.security.authSignals.join(', ') || 'None detected'}
              </div>
              <div style={{ fontSize: 12, color: '#a1a1aa', marginTop: 4 }}>
                Validation: {selectedFile.security.validationSignals.join(', ') || 'None detected'}
              </div>
            </div>
          )}
        </aside>
      )}
    </div>
  );
};
