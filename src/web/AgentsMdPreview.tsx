import React, { useState } from 'react';
import { Check, Copy, Download, FileText } from 'lucide-react';
import { estimateTokens, TOKEN_BUDGET } from '../core/agentsMdWriter.js';

interface AgentsMdPreviewProps {
  content: string;
  repoName: string;
}

export const AgentsMdPreview: React.FC<AgentsMdPreviewProps> = ({ content, repoName }) => {
  const [copied, setCopied] = useState(false);

  const tokens = estimateTokens(content);
  const pct = Math.min(100, Math.round((tokens / TOKEN_BUDGET) * 100));
  const withinBudget = tokens <= TOKEN_BUDGET;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${repoName}-agents.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      style={{
        height: '100%',
        overflowY: 'auto',
        padding: '24px 32px',
        background: '#09090b',
      }}
    >
      <div style={{ maxWidth: 920, margin: '0 auto' }}>
        {/* Header Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            padding: '14px 18px',
            background: '#111114',
            border: '1px solid #27272a',
            borderRadius: 12,
            marginBottom: 18,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 8,
                background: 'rgba(99, 102, 241, 0.15)',
                border: '1px solid rgba(99, 102, 241, 0.35)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#818cf8',
              }}
            >
              <FileText size={17} />
            </div>
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 600, color: '#fafafa' }}>
                agents.md Blueprint
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 3 }}>
                <span
                  className="mono"
                  style={{
                    fontSize: 11.5,
                    color: withinBudget ? '#6ee7b7' : '#fca5a5',
                  }}
                >
                  ~{tokens.toLocaleString()} / {TOKEN_BUDGET.toLocaleString()} tokens ({pct}%)
                </span>
                <div
                  style={{
                    width: 110,
                    height: 5,
                    background: '#27272a',
                    borderRadius: 999,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${pct}%`,
                      height: '100%',
                      background: withinBudget ? '#10b981' : '#ef4444',
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              onClick={handleCopy}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                background: '#18181b',
                border: '1px solid #27272a',
                borderRadius: 8,
                color: '#fafafa',
                fontSize: 12.5,
                fontWeight: 500,
                padding: '7px 12px',
                cursor: 'pointer',
              }}
            >
              {copied ? <Check size={14} color="#10b981" /> : <Copy size={14} />}
              <span>{copied ? 'Copied' : 'Copy Markdown'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownload}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                background: '#6366f1',
                border: 'none',
                borderRadius: 8,
                color: '#ffffff',
                fontSize: 12.5,
                fontWeight: 500,
                padding: '7px 13px',
                cursor: 'pointer',
              }}
            >
              <Download size={14} />
              <span>Download</span>
            </button>
          </div>
        </div>

        {/* Markdown Source Box */}
        <pre
          className="mono"
          style={{
            margin: 0,
            padding: '22px 24px',
            background: '#111114',
            border: '1px solid #27272a',
            borderRadius: 12,
            color: '#e4e4e7',
            fontSize: 12.5,
            lineHeight: 1.65,
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
          }}
        >
          {content}
        </pre>
      </div>
    </div>
  );
};
