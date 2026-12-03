import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import type { CacheEntry, CacheManifest } from './types.js';

export const CACHE_VERSION = '1.1.0';
export const CACHE_FILENAME = '.qube-map-cache.json';

const SUPPORTED_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mts',
  '.cts',
  '.mjs',
  '.cjs',
]);

const DEFAULT_IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'out',
  '.next',
  '.nuxt',
  '.svelte-kit',
  'coverage',
  '.turbo',
  '.cache',
  '.qube-map',
  '.vscode',
  '.idea',
  '__pycache__',
]);

const DEFAULT_IGNORED_FILES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  '.qube-map-cache.json',
  'repo-map.json',
]);

export interface WalkedFile {
  relativePath: string;
  absolutePath: string;
  content: string;
  sha256: string;
  sizeBytes: number;
}

export function computeSha256(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

async function loadGitignorePatterns(rootDir: string): Promise<string[]> {
  try {
    const gitignorePath = path.join(rootDir, '.gitignore');
    const raw = await fs.readFile(gitignorePath, 'utf8');
    return raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith('#') && !line.startsWith('!'))
      .map((line) => line.replace(/^\//, '').replace(/\/$/, ''));
  } catch {
    return [];
  }
}

function isIgnoredByPattern(relativePosix: string, name: string, patterns: string[]): boolean {
  for (const pattern of patterns) {
    if (!pattern) continue;
    if (pattern === name || pattern === relativePosix) return true;
    if (pattern.startsWith('*.') && name.endsWith(pattern.slice(1))) return true;
    if (relativePosix.startsWith(`${pattern}/`)) return true;
  }
  return false;
}

export async function walkRepository(rootDir: string): Promise<WalkedFile[]> {
  const resolvedRoot = path.resolve(rootDir);
  const gitignorePatterns = await loadGitignorePatterns(resolvedRoot);
  const results: WalkedFile[] = [];

  async function walk(currentDir: string): Promise<void> {
    const entries = await fs.readdir(currentDir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      const relPath = path.relative(resolvedRoot, fullPath);
      const relPosix = relPath.split(path.sep).join('/');

      if (entry.isDirectory()) {
        if (DEFAULT_IGNORED_DIRS.has(entry.name)) continue;
        if (entry.name.startsWith('.') && entry.name !== '.github') continue;
        if (isIgnoredByPattern(relPosix, entry.name, gitignorePatterns)) continue;
        await walk(fullPath);
        continue;
      }

      if (!entry.isFile()) continue;
      if (DEFAULT_IGNORED_FILES.has(entry.name)) continue;
      if (entry.name.endsWith('.d.ts')) continue;
      if (isIgnoredByPattern(relPosix, entry.name, gitignorePatterns)) continue;

      const ext = path.extname(entry.name).toLowerCase();
      if (!SUPPORTED_EXTENSIONS.has(ext)) continue;

      const stat = await fs.stat(fullPath);
      if (stat.size > 512 * 1024) continue; // Skip huge generated bundles (>512 KB)

      const content = await fs.readFile(fullPath, 'utf8');
      const sha256 = computeSha256(content);

      results.push({
        relativePath: relPosix,
        absolutePath: fullPath,
        content,
        sha256,
        sizeBytes: stat.size,
      });
    }
  }

  await walk(resolvedRoot);
  return results;
}

export async function loadCache(outDir: string): Promise<CacheManifest> {
  const cachePath = path.join(outDir, CACHE_FILENAME);
  try {
    const raw = await fs.readFile(cachePath, 'utf8');
    const parsed = JSON.parse(raw) as CacheManifest;
    if (parsed && parsed.version === CACHE_VERSION && parsed.entries) {
      return parsed;
    }
  } catch {
    // Cache does not exist or is invalid; start fresh
  }
  return { version: CACHE_VERSION, entries: {} };
}

export async function saveCache(outDir: string, entries: Record<string, CacheEntry>): Promise<void> {
  const cachePath = path.join(outDir, CACHE_FILENAME);
  const manifest: CacheManifest = {
    version: CACHE_VERSION,
    entries,
  };
  await fs.writeFile(cachePath, JSON.stringify(manifest, null, 2), 'utf8');
}
