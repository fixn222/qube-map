import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileCode2,
  Folder,
  FolderOpen,
  Loader2,
  Search,
} from 'lucide-react';
import type { ArchitecturalRole, FileNode, RepoGraph } from '../core/types.js';

const ROLE_DOT: Record<ArchitecturalRole, string> = {
  entrypoint: '#10b981',
  core: '#6366f1',
  service: '#0ea5e9',
  ui: '#ec4899',
  hook: '#a855f7',
  store: '#f59e0b',
  api: '#06b6d4',
  types: '#8b5cf6',
  util: '#71717a',
  config: '#eab308',
  test: '#22c55e',
  barrel: '#64748b',
  unknown: '#52525b',
};

interface TreeDir {
  kind: 'dir';
  name: string;
  path: string;
  children: TreeNode[];
}

interface TreeFile {
  kind: 'file';
  name: string;
  path: string;
  node: FileNode;
}

type TreeNode = TreeDir | TreeFile;

function buildFileTree(nodes: FileNode[]): TreeDir {
  const root: TreeDir = { kind: 'dir', name: '', path: '', children: [] };

  const sorted = [...nodes].sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  for (const fileNode of sorted) {
    const parts = fileNode.relativePath.split('/');
    let current = root;
    let accumPath = '';

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      accumPath = accumPath ? `${accumPath}/${part}` : part;
      const isLeaf = i === parts.length - 1;

      if (isLeaf) {
        current.children.push({
          kind: 'file',
          name: part,
          path: fileNode.relativePath,
          node: fileNode,
        });
      } else {
        let dir = current.children.find(
          (c): c is TreeDir => c.kind === 'dir' && c.name === part,
        );
        if (!dir) {
          dir = { kind: 'dir', name: part, path: accumPath, children: [] };
          current.children.push(dir);
        }
        current = dir;
      }
    }
  }

  const sortTree = (dir: TreeDir): void => {
    dir.children.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'dir' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const child of dir.children) {
      if (child.kind === 'dir') sortTree(child);
    }
  };
  sortTree(root);
  return root;
}

interface FileBrowserProps {
  graph: RepoGraph;
}

export const FileBrowser: React.FC<FileBrowserProps> = ({ graph }) => {
  const [filter, setFilter] = useState('');
  const [selectedPath, setSelectedPath] = useState<string>(
    graph.nodes[0]?.relativePath ?? '',
  );
  const [collapsedDirs, setCollapsedDirs] = useState<Set<string>>(() => new Set());
  const [fileContent, setFileContent] = useState<string>('');
  const [loadingFile, setLoadingFile] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [highlightedLine, setHighlightedLine] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  const codeContainerRef = useRef<HTMLDivElement | null>(null);

  const filteredNodes = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return graph.nodes;
    return graph.nodes.filter(
      (n) =>
        n.relativePath.toLowerCase().includes(q) ||
        n.role.toLowerCase().includes(q) ||
        n.symbols.some((s) => s.name.toLowerCase().includes(q)),
    );
  }, [graph.nodes, filter]);

  const tree = useMemo(() => buildFileTree(filteredNodes), [filteredNodes]);

  const selectedNode = useMemo(
    () => graph.nodes.find((n) => n.relativePath === selectedPath) ?? null,
    [graph.nodes, selectedPath],
  );

  useEffect(() => {
    if (!selectedPath && graph.nodes[0]) {
      setSelectedPath(graph.nodes[0].relativePath);
    }
  }, [graph.nodes, selectedPath]);

  useEffect(() => {
    if (!selectedPath) return;
    let cancelled = false;
    setLoadingFile(true);
    setFileError(null);
    setHighlightedLine(null);

    const params = new URLSearchParams({
      root: graph.rootDir,
      path: selectedPath,
    });

    fetch(`/api/file?${params.toString()}`)
      .then(async (res) => {
        const data = (await res.json()) as { content?: string; error?: string };
        if (!res.ok || data.error) {
          throw new Error(data.error ?? 'Failed to load file');
        }
        if (!cancelled) {
          setFileContent(data.content ?? '');
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setFileError(err instanceof Error ? err.message : 'Unable to load file');
          setFileContent('');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingFile(false);
      });

    return () => {
      cancelled = true;
    };
  }, [graph.rootDir, selectedPath]);

  const toggleDir = (dirPath: string) => {
    setCollapsedDirs((prev) => {
      const next = new Set(prev);
      if (next.has(dirPath)) next.delete(dirPath);
      else next.add(dirPath);
      return next;
    });
  };

  const jumpToLine = (line: number) => {
    setHighlightedLine(line);
    const el = codeContainerRef.current?.querySelector(`[data-line="${line}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleCopySource = async () => {
    if (!fileContent) return;
    await navigator.clipboard.writeText(fileContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const renderTreeNodes = (nodes: TreeNode[], depth = 0): React.ReactNode =>
    nodes.map((item) => {
      if (item.kind === 'dir') {
        const isCollapsed = collapsedDirs.has(item.path) && !filter.trim();
        return (
          <div key={item.path}>
            <button
              type="button"
              onClick={() => toggleDir(item.path)}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: `5px 10px 5px ${10 + depth * 14}px`,
                background: 'transparent',
                border: 'none',
                color: '#a1a1aa',
                fontSize: 12,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
              {isCollapsed ? (
                <Folder size={13} color="#71717a" />
              ) : (
                <FolderOpen size={13} color="#818cf8" />
              )}
              <span className="mono" style={{ fontWeight: 500 }}>
                {item.name}
              </span>
            </button>
            {!isCollapsed && renderTreeNodes(item.children, depth + 1)}
          </div>
        );
      }

      const isSelected = item.path === selectedPath;
      const dotColor = ROLE_DOT[item.node.role] ?? ROLE_DOT.unknown;

      return (
        <button
          key={item.path}
          type="button"
          onClick={() => setSelectedPath(item.path)}
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: `5px 10px 5px ${22 + depth * 14}px`,
            background: isSelected ? 'rgba(99, 102, 241, 0.14)' : 'transparent',
            border: 'none',
            borderLeft: isSelected ? '2px solid #6366f1' : '2px solid transparent',
            color: isSelected ? '#fafafa' : '#d4d4d8',
            fontSize: 12,
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <FileCode2 size={13} color={isSelected ? '#818cf8' : '#71717a'} style={{ flexShrink: 0 }} />
            <span
              className="mono"
              style={{
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {item.name}
            </span>
          </span>
          <span
            title={item.node.role}
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: dotColor,
              flexShrink: 0,
            }}
          />
        </button>
      );
    });

  const lines = useMemo(() => fileContent.split(/\r?\n/), [fileContent]);

  return (
    <div style={{ display: 'flex', height: '100%', width: '100%', background: '#09090b' }}>
      {/* Left Sidebar: Repository File Tree */}
      <aside
        style={{
          width: 300,
          borderRight: '1px solid #27272a',
          background: '#111114',
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
        }}
      >
        <div style={{ padding: '10px 12px', borderBottom: '1px solid #27272a' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              background: '#09090b',
              border: '1px solid #27272a',
              borderRadius: 8,
              padding: '6px 9px',
            }}
          >
            <Search size={13} color="#71717a" />
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter files or symbols..."
              style={{
                flex: 1,
                background: 'transparent',
                border: 'none',
                outline: 'none',
                color: '#fafafa',
                fontSize: 12,
              }}
            />
          </div>
          <div className="mono" style={{ fontSize: 10.5, color: '#71717a', marginTop: 6 }}>
            {filteredNodes.length} of {graph.nodes.length} file(s)
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '6px 0' }}>
          {filteredNodes.length === 0 ? (
            <div style={{ padding: 16, fontSize: 12, color: '#71717a' }}>
              No matching files.
            </div>
          ) : (
            renderTreeNodes(tree.children)
          )}
        </div>
      </aside>

      {/* Right Pane: File Source + AST Symbol Bar */}
      <section style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, height: '100%' }}>
        {/* File Header */}
        <div
          style={{
            padding: '10px 18px',
            borderBottom: '1px solid #27272a',
            background: '#111114',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <span className="mono" style={{ fontSize: 13, fontWeight: 600, color: '#fafafa' }}>
              {selectedPath || 'No file selected'}
            </span>
            {selectedNode && (
              <span
                className="mono"
                style={{
                  fontSize: 10.5,
                  textTransform: 'uppercase',
                  padding: '2px 7px',
                  borderRadius: 5,
                  background: '#18181b',
                  border: '1px solid #27272a',
                  color: ROLE_DOT[selectedNode.role],
                }}
              >
                {selectedNode.role}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {selectedNode && (
              <span className="mono" style={{ fontSize: 11.5, color: '#71717a' }}>
                {selectedNode.linesOfCode} LOC · {selectedNode.symbols.length} symbols
              </span>
            )}
            <button
              type="button"
              onClick={handleCopySource}
              disabled={!fileContent}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                background: '#18181b',
                border: '1px solid #27272a',
                borderRadius: 7,
                color: '#e4e4e7',
                fontSize: 12,
                padding: '5px 10px',
                cursor: fileContent ? 'pointer' : 'not-allowed',
              }}
            >
              {copied ? <Check size={13} color="#10b981" /> : <Copy size={13} />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>

        {/* AST Summary & Jump-to-Symbol Strip */}
        {selectedNode && (
          <div
            style={{
              padding: '9px 18px',
              borderBottom: '1px solid #27272a',
              background: '#0d0d10',
              display: 'flex',
              flexDirection: 'column',
              gap: 7,
            }}
          >
            <div style={{ fontSize: 12, color: '#a1a1aa' }}>{selectedNode.summary}</div>
            {selectedNode.symbols.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                {selectedNode.symbols.slice(0, 12).map((sym, idx) => (
                  <button
                    key={`${sym.name}-${sym.line}-${idx}`}
                    type="button"
                    onClick={() => jumpToLine(sym.line)}
                    className="mono"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      background: highlightedLine === sym.line ? 'rgba(99, 102, 241, 0.2)' : '#18181b',
                      border: `1px solid ${highlightedLine === sym.line ? '#6366f1' : '#27272a'}`,
                      borderRadius: 6,
                      padding: '2px 7px',
                      fontSize: 11,
                      color: '#e4e4e7',
                      cursor: 'pointer',
                    }}
                    title={`Jump to line ${sym.line}`}
                  >
                    <span style={{ color: '#818cf8' }}>{sym.kind}</span>
                    <span>{sym.name}</span>
                    <span style={{ color: '#71717a' }}>:{sym.line}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Code Viewer */}
        <div
          ref={codeContainerRef}
          style={{
            flex: 1,
            overflow: 'auto',
            padding: '12px 0',
            background: '#09090b',
          }}
        >
          {loadingFile ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: 24,
                color: '#a1a1aa',
                fontSize: 13,
              }}
            >
              <Loader2 size={15} />
              <span>Loading file…</span>
            </div>
          ) : fileError ? (
            <div style={{ padding: 24, color: '#fca5a5', fontSize: 13 }}>
              Error: {fileError}
            </div>
          ) : (
            <div className="mono" style={{ fontSize: 12.5, lineHeight: 1.6 }}>
              {lines.map((lineText, idx) => {
                const lineNum = idx + 1;
                const isHighlighted = highlightedLine === lineNum;
                return (
                  <div
                    key={lineNum}
                    data-line={lineNum}
                    style={{
                      display: 'flex',
                      padding: '0 18px',
                      background: isHighlighted ? 'rgba(99, 102, 241, 0.16)' : 'transparent',
                    }}
                  >
                    <span
                      style={{
                        width: 46,
                        flexShrink: 0,
                        userSelect: 'none',
                        textAlign: 'right',
                        paddingRight: 16,
                        color: isHighlighted ? '#a5b4fc' : '#52525b',
                      }}
                    >
                      {lineNum}
                    </span>
                    <span
                      style={{
                        color: '#e4e4e7',
                        whiteSpace: 'pre',
                      }}
                    >
                      {lineText || ' '}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
