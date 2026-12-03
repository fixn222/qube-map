import React, { useEffect, useState } from 'react';
import {
  Boxes,
  FileText,
  FolderGit2,
  FolderOpen,
  FolderTree,
  FunctionSquare,
  Loader2,
  Network,
  Play,
  RefreshCw,
  Shield,
  Sparkles,
} from 'lucide-react';
import type { RepoGraph } from '../core/types.js';
import { ArchitectureViewer } from './ArchitectureViewer.js';
import { AgentsMdPreview } from './AgentsMdPreview.js';
import { FileBrowser } from './FileBrowser.js';
import { FolderPickerModal } from './FolderPickerModal.js';
import { FunctionApiVisualizer } from './FunctionApiVisualizer.js';
import { SecurityAuthView } from './SecurityAuthView.js';

type ActiveTab = 'graph' | 'functions' | 'security' | 'files' | 'agents';

export function App() {
  const [repoPath, setRepoPath] = useState('');
  const [useLlm, setUseLlm] = useState(true);
  const [forceRescan, setForceRescan] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('graph');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [graph, setGraph] = useState<RepoGraph | null>(null);
  const [agentsMd, setAgentsMd] = useState<string>('');
  const [folderPickerOpen, setFolderPickerOpen] = useState(false);

  useEffect(() => {
    fetch('/api/initial')
      .then((r) => r.json())
      .then((data: { defaultPath?: string; graph?: RepoGraph | null; agentsMdContent?: string | null }) => {
        if (data.defaultPath) setRepoPath(data.defaultPath);
        if (data.graph) setGraph(data.graph);
        if (data.agentsMdContent) setAgentsMd(data.agentsMdContent);
      })
      .catch(() => {
        // Ignore initial fetch errors
      });
  }, []);

  const runScanForDir = async (targetDir: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetDir,
          useLlm,
          force: forceRescan,
        }),
      });
      const data = (await res.json()) as {
        graph?: RepoGraph;
        agentsMdContent?: string;
        error?: string;
      };
      if (!res.ok || data.error) {
        throw new Error(data.error ?? 'Scan failed');
      }
      if (data.graph) setGraph(data.graph);
      if (data.agentsMdContent) setAgentsMd(data.agentsMdContent);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected error during scan');
    } finally {
      setLoading(false);
    }
  };

  const handleScan = async (e?: React.FormEvent) => {
    e?.preventDefault();
    await runScanForDir(repoPath);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', width: '100vw', background: '#09090b' }}>
      {/* Top Navigation & Scan Bar */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          padding: '10px 18px',
          background: '#111114',
          borderBottom: '1px solid #27272a',
          flexWrap: 'wrap',
        }}
      >
        {/* Brand */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
              background: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              boxShadow: '0 2px 10px rgba(99, 102, 241, 0.35)',
            }}
          >
            <Boxes size={17} />
          </div>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, letterSpacing: '-0.01em', color: '#fafafa' }}>
              Qube Map
            </div>
            <div style={{ fontSize: 11, color: '#71717a' }}>
              Local AST &amp; agents.md Engine
            </div>
          </div>
        </div>

        {/* Repo Input & Scan Trigger */}
        <form
          onSubmit={handleScan}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flex: 1,
            maxWidth: 680,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flex: 1,
              background: '#09090b',
              border: '1px solid #27272a',
              borderRadius: 8,
              padding: '6px 10px',
            }}
          >
            <FolderGit2 size={14} color="#71717a" />
            <input
              type="text"
              value={repoPath}
              onChange={(e) => setRepoPath(e.target.value)}
              placeholder="/path/to/repository"
              className="mono"
              style={{
                flex: 1,
                background: 'transparent',
                border: 'none',
                outline: 'none',
                color: '#fafafa',
                fontSize: 12.5,
              }}
            />
          </div>

          <button
            type="button"
            onClick={() => setFolderPickerOpen(true)}
            title="Browse & open any project folder"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              background: '#18181b',
              border: '1px solid #27272a',
              borderRadius: 8,
              color: '#e4e4e7',
              fontSize: 12,
              fontWeight: 500,
              padding: '7px 11px',
              cursor: 'pointer',
            }}
          >
            <FolderOpen size={13} color="#818cf8" />
            <span>Open</span>
          </button>

          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 12,
              color: '#a1a1aa',
              cursor: 'pointer',
              userSelect: 'none',
            }}
            title="Use local Ollama (qwen3.5:4b) for semantic classification"
          >
            <input
              type="checkbox"
              checked={useLlm}
              onChange={(e) => setUseLlm(e.target.checked)}
              style={{ accentColor: '#6366f1' }}
            />
            <Sparkles size={13} color={useLlm ? '#818cf8' : '#71717a'} />
            <span>Ollama</span>
          </label>

          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 12,
              color: '#a1a1aa',
              cursor: 'pointer',
              userSelect: 'none',
            }}
            title="Bypass SHA-256 cache"
          >
            <input
              type="checkbox"
              checked={forceRescan}
              onChange={(e) => setForceRescan(e.target.checked)}
              style={{ accentColor: '#6366f1' }}
            />
            <RefreshCw size={12} />
            <span>Force</span>
          </label>

          <button
            type="submit"
            disabled={loading}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              background: '#6366f1',
              border: 'none',
              borderRadius: 8,
              color: '#ffffff',
              fontSize: 12.5,
              fontWeight: 600,
              padding: '7px 14px',
              cursor: loading ? 'not-allowed' : 'pointer',
              opacity: loading ? 0.7 : 1,
            }}
          >
            {loading ? <Loader2 size={14} className="spin" /> : <Play size={13} />}
            <span>{loading ? 'Scanning…' : 'Scan'}</span>
          </button>
        </form>

        {/* Tab Switcher */}
        <div
          style={{
            display: 'flex',
            background: '#09090b',
            border: '1px solid #27272a',
            borderRadius: 8,
            padding: 3,
            gap: 2,
          }}
        >
          <button
            type="button"
            onClick={() => setActiveTab('graph')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 11px',
              borderRadius: 6,
              border: 'none',
              fontSize: 12,
              fontWeight: 500,
              cursor: 'pointer',
              background: activeTab === 'graph' ? '#27272a' : 'transparent',
              color: activeTab === 'graph' ? '#fafafa' : '#a1a1aa',
            }}
          >
            <Network size={13} />
            <span>Architecture</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('functions')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 11px',
              borderRadius: 6,
              border: 'none',
              fontSize: 12,
              fontWeight: 500,
              cursor: 'pointer',
              background: activeTab === 'functions' ? '#27272a' : 'transparent',
              color: activeTab === 'functions' ? '#fafafa' : '#a1a1aa',
            }}
          >
            <FunctionSquare size={13} />
            <span>Functions &amp; API</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('security')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 11px',
              borderRadius: 6,
              border: 'none',
              fontSize: 12,
              fontWeight: 500,
              cursor: 'pointer',
              background: activeTab === 'security' ? '#27272a' : 'transparent',
              color: activeTab === 'security' ? '#fafafa' : '#a1a1aa',
            }}
          >
            <Shield size={13} />
            <span>Security</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('files')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 11px',
              borderRadius: 6,
              border: 'none',
              fontSize: 12,
              fontWeight: 500,
              cursor: 'pointer',
              background: activeTab === 'files' ? '#27272a' : 'transparent',
              color: activeTab === 'files' ? '#fafafa' : '#a1a1aa',
            }}
          >
            <FolderTree size={13} />
            <span>Files</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('agents')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 11px',
              borderRadius: 6,
              border: 'none',
              fontSize: 12,
              fontWeight: 500,
              cursor: 'pointer',
              background: activeTab === 'agents' ? '#27272a' : 'transparent',
              color: activeTab === 'agents' ? '#fafafa' : '#a1a1aa',
            }}
          >
            <FileText size={13} />
            <span>agents.md</span>
          </button>
        </div>
      </header>

      {/* Stats / Status Strip */}
      {graph && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '7px 18px',
            background: '#0d0d10',
            borderBottom: '1px solid #27272a',
            fontSize: 11.5,
            color: '#a1a1aa',
            gap: 16,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }} className="mono">
            <span>
              <strong style={{ color: '#fafafa' }}>{graph.stats.totalFiles}</strong> files
            </span>
            <span>
              <strong style={{ color: '#fafafa' }}>{graph.stats.totalEdges}</strong> edges
            </span>
            <span>
              <strong style={{ color: '#fafafa' }}>{graph.stats.totalSymbols}</strong> symbols
            </span>
            <span>
              <strong style={{ color: '#fafafa' }}>{graph.stats.totalLines.toLocaleString()}</strong> LOC
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }} className="mono">
            <span>
              model: <strong style={{ color: '#a5b4fc' }}>{graph.modelUsed}</strong>
            </span>
            <span>
              cache: <strong style={{ color: '#fafafa' }}>{graph.stats.cacheHits}</strong> | heuristic:{' '}
              <strong style={{ color: '#fafafa' }}>{graph.stats.heuristicClassified}</strong> | ollama:{' '}
              <strong style={{ color: '#fafafa' }}>{graph.stats.ollamaClassified}</strong>
            </span>
          </div>
        </div>
      )}

      {error && (
        <div
          style={{
            padding: '9px 18px',
            background: 'rgba(239, 68, 68, 0.14)',
            borderBottom: '1px solid rgba(239, 68, 68, 0.35)',
            color: '#fca5a5',
            fontSize: 12.5,
          }}
        >
          Error: {error}
        </div>
      )}

      {/* Main Content */}
      <main style={{ flex: 1, minHeight: 0, position: 'relative' }}>
        {!graph ? (
          <div
            style={{
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 12,
              color: '#71717a',
            }}
          >
            <Boxes size={38} color="#6366f1" />
            <div style={{ fontSize: 15, fontWeight: 600, color: '#e4e4e7' }}>
              Ready to reverse-engineer a codebase
            </div>
            <div style={{ fontSize: 13 }}>
              Enter a local repository path above and click <strong>Scan</strong>.
            </div>
          </div>
        ) : activeTab === 'graph' ? (
          <ArchitectureViewer graph={graph} />
        ) : activeTab === 'functions' ? (
          <FunctionApiVisualizer graph={graph} />
        ) : activeTab === 'security' ? (
          <SecurityAuthView graph={graph} />
        ) : activeTab === 'files' ? (
          <FileBrowser graph={graph} />
        ) : (
          <AgentsMdPreview content={agentsMd} repoName={graph.repoName} />
        )}
      </main>

      {folderPickerOpen && (
        <FolderPickerModal
          initialDir={repoPath}
          onClose={() => setFolderPickerOpen(false)}
          onSelect={(selectedDir) => {
            setRepoPath(selectedDir);
            setFolderPickerOpen(false);
            void runScanForDir(selectedDir);
          }}
        />
      )}
    </div>
  );
}

export default App;
