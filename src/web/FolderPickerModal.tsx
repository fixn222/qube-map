import React, { useEffect, useState } from 'react';
import {
  ArrowUp,
  Boxes,
  Folder,
  FolderOpen,
  Home,
  Loader2,
  X,
} from 'lucide-react';

interface BrowseDir {
  name: string;
  path: string;
  isProject: boolean;
}

interface BrowseResponse {
  currentDir: string;
  parentDir: string | null;
  homeDir: string;
  workspaceDir: string;
  directories: BrowseDir[];
  error?: string;
}

interface FolderPickerModalProps {
  initialDir: string;
  onSelect: (dirPath: string) => void;
  onClose: () => void;
}

export const FolderPickerModal: React.FC<FolderPickerModalProps> = ({
  initialDir,
  onSelect,
  onClose,
}) => {
  const [currentDir, setCurrentDir] = useState(initialDir);
  const [data, setData] = useState<BrowseResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDir = async (dirPath: string) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (dirPath) params.set('dir', dirPath);
      const res = await fetch(`/api/browse?${params.toString()}`);
      const json = (await res.json()) as BrowseResponse;
      if (!res.ok || json.error) {
        throw new Error(json.error ?? 'Failed to list directory');
      }
      setData(json);
      setCurrentDir(json.currentDir);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to browse directory');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDir(initialDir);
  }, [initialDir]);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        background: 'rgba(0, 0, 0, 0.72)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 620,
          maxHeight: '80vh',
          background: '#111114',
          border: '1px solid #27272a',
          borderRadius: 14,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.65)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '14px 18px',
            borderBottom: '1px solid #27272a',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <FolderOpen size={17} color="#818cf8" />
            <span style={{ fontSize: 14, fontWeight: 600, color: '#fafafa' }}>
              Open Project Folder
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#71717a',
              cursor: 'pointer',
              padding: 4,
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Navigation Bar */}
        <div
          style={{
            padding: '10px 18px',
            borderBottom: '1px solid #27272a',
            background: '#0d0d10',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            disabled={!data?.parentDir}
            onClick={() => data?.parentDir && loadDir(data.parentDir)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              background: '#18181b',
              border: '1px solid #27272a',
              borderRadius: 6,
              color: data?.parentDir ? '#e4e4e7' : '#52525b',
              fontSize: 12,
              padding: '4px 9px',
              cursor: data?.parentDir ? 'pointer' : 'not-allowed',
            }}
          >
            <ArrowUp size={13} />
            <span>Up</span>
          </button>

          {data?.homeDir && (
            <button
              type="button"
              onClick={() => loadDir(data.homeDir)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                background: '#18181b',
                border: '1px solid #27272a',
                borderRadius: 6,
                color: '#e4e4e7',
                fontSize: 12,
                padding: '4px 9px',
                cursor: 'pointer',
              }}
            >
              <Home size={13} />
              <span>Home</span>
            </button>
          )}

          {data?.workspaceDir && (
            <button
              type="button"
              onClick={() => loadDir(data.workspaceDir)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                background: '#18181b',
                border: '1px solid #27272a',
                borderRadius: 6,
                color: '#a5b4fc',
                fontSize: 12,
                padding: '4px 9px',
                cursor: 'pointer',
              }}
            >
              <Boxes size={13} />
              <span>Workspace</span>
            </button>
          )}
        </div>

        {/* Current Path */}
        <div
          className="mono"
          style={{
            padding: '8px 18px',
            borderBottom: '1px solid #27272a',
            fontSize: 12,
            color: '#a1a1aa',
            background: '#09090b',
            wordBreak: 'break-all',
          }}
        >
          {currentDir}
        </div>

        {/* Directory List */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '8px 10px' }}>
          {loading ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 16, color: '#a1a1aa', fontSize: 13 }}>
              <Loader2 size={15} />
              <span>Reading folders…</span>
            </div>
          ) : error ? (
            <div style={{ padding: 16, color: '#fca5a5', fontSize: 13 }}>Error: {error}</div>
          ) : !data || data.directories.length === 0 ? (
            <div style={{ padding: 16, color: '#71717a', fontSize: 13 }}>
              No subdirectories in this folder.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {data.directories.map((dir) => (
                <button
                  key={dir.path}
                  type="button"
                  onClick={() => loadDir(dir.path)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '7px 10px',
                    background: 'transparent',
                    border: 'none',
                    borderRadius: 7,
                    color: '#e4e4e7',
                    fontSize: 12.5,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <Folder size={15} color={dir.isProject ? '#818cf8' : '#71717a'} />
                    <span className="mono">{dir.name}</span>
                  </span>
                  {dir.isProject && (
                    <span
                      className="mono"
                      style={{
                        fontSize: 10,
                        padding: '2px 6px',
                        borderRadius: 5,
                        background: 'rgba(99, 102, 241, 0.16)',
                        color: '#a5b4fc',
                        border: '1px solid rgba(99, 102, 241, 0.35)',
                      }}
                    >
                      project
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '12px 18px',
            borderTop: '1px solid #27272a',
            background: '#111114',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 10,
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              background: '#18181b',
              border: '1px solid #27272a',
              borderRadius: 8,
              color: '#d4d4d8',
              fontSize: 12.5,
              padding: '7px 14px',
              cursor: 'pointer',
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSelect(currentDir)}
            style={{
              background: '#6366f1',
              border: 'none',
              borderRadius: 8,
              color: '#ffffff',
              fontSize: 12.5,
              fontWeight: 600,
              padding: '7px 15px',
              cursor: 'pointer',
            }}
          >
            Select &amp; Scan Folder
          </button>
        </div>
      </div>
    </div>
  );
};
