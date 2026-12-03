import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage } from 'node:http';
import { runScan } from './src/core/scanner.js';

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
    });
    req.on('end', () => {
      try {
        resolve(data ? (JSON.parse(data) as Record<string, unknown>) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function qubeMapApiPlugin(): Plugin {
  return {
    name: 'qube-map-api',
    configureServer(server) {
      server.middlewares.use('/api/initial', async (_req, res) => {
        const defaultPath = process.cwd();
        try {
          const [mapRaw, mdRaw] = await Promise.all([
            fs.readFile(path.join(defaultPath, 'repo-map.json'), 'utf8'),
            fs.readFile(path.join(defaultPath, 'agents.md'), 'utf8'),
          ]);
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              defaultPath,
              graph: JSON.parse(mapRaw),
              agentsMdContent: mdRaw,
            }),
          );
        } catch {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ defaultPath, graph: null, agentsMdContent: null }));
        }
      });

      server.middlewares.use('/api/browse', async (req, res) => {
        if (req.method !== 'GET') {
          res.statusCode = 405;
          res.end('Method Not Allowed');
          return;
        }
        try {
          const url = new URL(req.url ?? '', 'http://localhost');
          const requestedDir = url.searchParams.get('dir') || process.cwd();
          const currentDir = path.resolve(requestedDir);
          const entries = await fs.readdir(currentDir, { withFileTypes: true });

          const dirs: Array<{ name: string; path: string; isProject: boolean }> = [];
          for (const entry of entries) {
            if (!entry.isDirectory()) continue;
            if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
            const fullPath = path.join(currentDir, entry.name);
            let isProject = false;
            try {
              await fs.access(path.join(fullPath, 'package.json'));
              isProject = true;
            } catch {
              // Not a Node/TS project root
            }
            dirs.push({ name: entry.name, path: fullPath, isProject });
          }

          dirs.sort((a, b) => Number(b.isProject) - Number(a.isProject) || a.name.localeCompare(b.name));
          const parentDir = path.dirname(currentDir);

          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              currentDir,
              parentDir: parentDir !== currentDir ? parentDir : null,
              homeDir: os.homedir(),
              workspaceDir: process.cwd(),
              directories: dirs,
            }),
          );
        } catch (err) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'Unable to browse directory',
            }),
          );
        }
      });

      server.middlewares.use('/api/file', async (req, res) => {
        if (req.method !== 'GET') {
          res.statusCode = 405;
          res.end('Method Not Allowed');
          return;
        }
        try {
          const url = new URL(req.url ?? '', 'http://localhost');
          const rootDir = url.searchParams.get('root') || process.cwd();
          const relPath = url.searchParams.get('path') || '';

          if (!relPath) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Missing path parameter' }));
            return;
          }

          const resolvedRoot = path.resolve(rootDir);
          const resolvedFile = path.resolve(resolvedRoot, relPath);
          if (
            resolvedFile !== resolvedRoot &&
            !resolvedFile.startsWith(`${resolvedRoot}${path.sep}`)
          ) {
            res.statusCode = 403;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Access denied outside repository root' }));
            return;
          }

          const stat = await fs.stat(resolvedFile);
          if (!stat.isFile()) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Target is not a file' }));
            return;
          }

          if (stat.size > 512 * 1024) {
            res.statusCode = 413;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'File exceeds 512 KB preview limit' }));
            return;
          }

          const content = await fs.readFile(resolvedFile, 'utf8');
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              relativePath: relPath,
              sizeBytes: stat.size,
              content,
            }),
          );
        } catch (err) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'Unable to read file',
            }),
          );
        }
      });

      server.middlewares.use('/api/scan', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end('Method Not Allowed');
          return;
        }
        try {
          const body = await readJsonBody(req);
          const targetDir = typeof body.targetDir === 'string' && body.targetDir.trim()
            ? body.targetDir.trim()
            : process.cwd();
          const useLlm = typeof body.useLlm === 'boolean' ? body.useLlm : true;
          const force = typeof body.force === 'boolean' ? body.force : false;

          const resolved = path.resolve(targetDir);
          const stat = await fs.stat(resolved);
          if (!stat.isDirectory()) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: `Not a directory: ${resolved}` }));
            return;
          }

          const result = await runScan({
            rootDir: resolved,
            useLlm,
            force,
          });

          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              graph: result.graph,
              agentsMdContent: result.agentsMdContent,
              ollamaAvailable: result.ollamaAvailable,
            }),
          );
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'Scan failed',
            }),
          );
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), qubeMapApiPlugin()],
  server: {
    port: 5173,
    strictPort: false,
  },
});
