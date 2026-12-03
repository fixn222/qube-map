import React from 'react';
import { ArrowRight, Globe, Lock, ShieldAlert, ShieldCheck, Shield } from 'lucide-react';
import type { RepoGraph, SecurityProfile } from '../core/types.js';

interface SecurityAuthViewProps {
  graph: RepoGraph;
}

const STATUS_STYLE: Record<SecurityProfile['status'], { color: string; bg: string; label: string }> = {
  protected: { color: '#6ee7b7', bg: 'rgba(16, 185, 129, 0.14)', label: 'Protected' },
  validated: { color: '#67e8f9', bg: 'rgba(6, 182, 212, 0.14)', label: 'Validated' },
  public: { color: '#a1a1aa', bg: 'rgba(113, 113, 122, 0.16)', label: 'Public / Local' },
  warning: { color: '#fcd34d', bg: 'rgba(245, 158, 11, 0.15)', label: 'Needs Review' },
};

export const SecurityAuthView: React.FC<SecurityAuthViewProps> = ({ graph }) => {
  const allEndpoints = graph.nodes.flatMap((n) =>
    (n.apiEndpoints ?? []).map((ep) => ({
      ...ep,
      file: n.relativePath,
      security: n.security,
    })),
  );

  const allFetchCalls = graph.nodes.flatMap((n) =>
    (n.fetchCalls ?? []).map((fc) => ({
      ...fc,
      file: n.relativePath,
    })),
  );

  const allFindings = graph.nodes.flatMap((n) =>
    (n.security?.findings ?? []).map((f) => ({
      ...f,
      file: n.relativePath,
    })),
  );

  const authFiles = graph.nodes.filter((n) => (n.security?.authSignals?.length ?? 0) > 0);
  const connections = graph.apiConnections ?? [];

  return (
    <div style={{ height: '100%', overflowY: 'auto', padding: '24px 32px', background: '#09090b' }}>
      <div style={{ maxWidth: 1080, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 22 }}>
        {/* Summary Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
          {[
            { label: 'API Endpoints', value: allEndpoints.length, icon: <Globe size={15} color="#06b6d4" /> },
            { label: 'UI Fetch Calls', value: allFetchCalls.length, icon: <ArrowRight size={15} color="#818cf8" /> },
            { label: 'UI ↔ API Links', value: connections.length, icon: <ShieldCheck size={15} color="#10b981" /> },
            { label: 'Auth-Guarded Files', value: authFiles.length, icon: <Lock size={15} color="#6ee7b7" /> },
            { label: 'Security Findings', value: allFindings.length, icon: <ShieldAlert size={15} color="#f59e0b" /> },
          ].map((card) => (
            <div
              key={card.label}
              style={{
                background: '#111114',
                border: '1px solid #27272a',
                borderRadius: 12,
                padding: '14px 16px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#a1a1aa', fontSize: 12 }}>
                <span>{card.label}</span>
                {card.icon}
              </div>
              <div className="mono" style={{ fontSize: 22, fontWeight: 700, color: '#fafafa', marginTop: 6 }}>
                {card.value}
              </div>
            </div>
          ))}
        </div>

        {/* UI <-> API Connections */}
        <section style={{ background: '#111114', border: '1px solid #27272a', borderRadius: 12, padding: 18 }}>
          <h3 style={{ margin: '0 0 12px 0', fontSize: 14, fontWeight: 600, color: '#fafafa' }}>
            UI ↔ API Fetch Connections ({connections.length})
          </h3>
          {connections.length === 0 ? (
            <div style={{ fontSize: 13, color: '#71717a' }}>
              No matched UI fetch() → backend API endpoint flows detected.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {connections.map((c) => {
                const st = STATUS_STYLE[c.securityStatus] ?? STATUS_STYLE.public;
                return (
                  <div
                    key={c.id}
                    className="mono"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: 10,
                      padding: '10px 12px',
                      background: '#18181b',
                      border: '1px solid #27272a',
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ color: '#f9a8d4' }}>
                        {c.uiFile} ({c.callerFunction})
                      </span>
                      <ArrowRight size={13} color="#71717a" />
                      <span
                        style={{
                          padding: '2px 7px',
                          borderRadius: 5,
                          background: 'rgba(6, 182, 212, 0.16)',
                          color: '#67e8f9',
                          fontWeight: 600,
                        }}
                      >
                        {c.method} {c.path}
                      </span>
                      <ArrowRight size={13} color="#71717a" />
                      <span style={{ color: '#a5b4fc' }}>{c.apiFile}</span>
                    </div>
                    <span
                      style={{
                        fontSize: 11,
                        padding: '2px 8px',
                        borderRadius: 999,
                        background: st.bg,
                        color: st.color,
                      }}
                    >
                      {st.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Detected API Endpoints */}
        <section style={{ background: '#111114', border: '1px solid #27272a', borderRadius: 12, padding: 18 }}>
          <h3 style={{ margin: '0 0 12px 0', fontSize: 14, fontWeight: 600, color: '#fafafa' }}>
            Backend API Endpoints ({allEndpoints.length})
          </h3>
          {allEndpoints.length === 0 ? (
            <div style={{ fontSize: 13, color: '#71717a' }}>No HTTP API route handlers detected.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {allEndpoints.map((ep, idx) => (
                <div
                  key={`${ep.file}-${ep.path}-${idx}`}
                  className="mono"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 10,
                    padding: '9px 12px',
                    background: '#18181b',
                    border: '1px solid #27272a',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ color: '#67e8f9', fontWeight: 700, minWidth: 48 }}>{ep.method}</span>
                    <span style={{ color: '#fafafa', fontWeight: 600 }}>{ep.path}</span>
                    <span style={{ color: '#71717a' }}>
                      {ep.file}:L{ep.line}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11 }}>
                    <span style={{ color: ep.hasAuthGuard ? '#6ee7b7' : '#fcd34d' }}>
                      {ep.hasAuthGuard ? 'Auth Guard' : 'No Auth Guard'}
                    </span>
                    <span style={{ color: '#52525b' }}>|</span>
                    <span style={{ color: ep.hasValidation ? '#67e8f9' : '#a1a1aa' }}>
                      {ep.hasValidation ? 'Validated' : 'No Schema'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Security Findings */}
        <section style={{ background: '#111114', border: '1px solid #27272a', borderRadius: 12, padding: 18 }}>
          <h3 style={{ margin: '0 0 12px 0', fontSize: 14, fontWeight: 600, color: '#fafafa' }}>
            Security &amp; Auth Findings ({allFindings.length})
          </h3>
          {allFindings.length === 0 ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#6ee7b7' }}>
              <Shield size={15} />
              <span>No security warnings or unguarded sinks detected.</span>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {allFindings.map((f, idx) => {
                const color =
                  f.severity === 'high' ? '#fca5a5' : f.severity === 'warn' ? '#fcd34d' : '#a1a1aa';
                return (
                  <div
                    key={`${f.file}-${f.code}-${idx}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      padding: '9px 12px',
                      background: '#18181b',
                      border: '1px solid #27272a',
                      borderRadius: 8,
                      fontSize: 12.5,
                    }}
                  >
                    <div>
                      <span className="mono" style={{ color, fontWeight: 600, marginRight: 8 }}>
                        [{f.severity.toUpperCase()}]
                      </span>
                      <span style={{ color: '#e4e4e7' }}>{f.message}</span>
                    </div>
                    <span className="mono" style={{ fontSize: 11.5, color: '#71717a', flexShrink: 0 }}>
                      {f.file}
                      {f.line ? `:L${f.line}` : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
