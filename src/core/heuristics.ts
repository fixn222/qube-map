import path from 'node:path';
import type { FileClassification, ParsedFile } from './types.js';

/**
 * 0ms deterministic pre-classifier for trivial, config, test, barrel, and obvious files.
 * Returns null when the file warrants semantic classification by Ollama.
 */
export function classifyByHeuristics(file: ParsedFile): FileClassification | null {
  const rel = file.relativePath.toLowerCase();
  const base = path.posix.basename(rel);

  // 1. Test / Spec files
  if (
    rel.includes('__tests__/') ||
    rel.includes('/test/') ||
    rel.includes('/tests/') ||
    /\.(test|spec)\.(ts|tsx|js|jsx|mts|cts)$/.test(base)
  ) {
    return {
      role: 'test',
      summary: `Automated test suite for ${base.replace(/\.(test|spec)\.[^.]+$/, '')}.`,
      tags: ['test'],
      classifiedBy: 'heuristic',
    };
  }

  // 2. Config / Build / Tooling files
  if (
    /^(vite|vitest|jest|tailwind|postcss|eslint|prettier|babel|webpack|rollup|tsconfig|next|nuxt|drizzle|playwright)\.config\./.test(base) ||
    rel.startsWith('.github/') ||
    base === 'env.ts' ||
    base === 'config.ts'
  ) {
    return {
      role: 'config',
      summary: `Project configuration and tooling setup (${base}).`,
      tags: ['config'],
      classifiedBy: 'heuristic',
    };
  }

  // 3. Barrel files (mostly re-exports, few or zero local symbols)
  if (
    (base === 'index.ts' || base === 'index.tsx' || base === 'index.js') &&
    file.reExports.length > 0 &&
    file.symbols.length <= 2
  ) {
    return {
      role: 'barrel',
      summary: `Barrel module re-exporting ${file.reExports.length} module(s).`,
      tags: ['barrel', 're-export'],
      classifiedBy: 'heuristic',
    };
  }

  // 4. Pure TypeScript type/interface/enum definition files
  const exportedSymbols = file.symbols.filter((s) => s.exported);
  const allTypes =
    exportedSymbols.length > 0 &&
    exportedSymbols.every((s) => s.kind === 'interface' || s.kind === 'type' || s.kind === 'enum');
  if (allTypes || base === 'types.ts' || base === 'schema.ts' || rel.includes('/types/')) {
    return {
      role: 'types',
      summary: `Type definitions and schemas (${exportedSymbols.slice(0, 4).map((s) => s.name).join(', ') || 'shared types'}).`,
      tags: ['types', 'schema'],
      classifiedBy: 'heuristic',
    };
  }

  // 5. CLI / App entrypoints
  if (
    rel.startsWith('bin/') ||
    base === 'main.ts' ||
    base === 'main.tsx' ||
    base === 'cli.ts' ||
    base === 'server.ts'
  ) {
    return {
      role: 'entrypoint',
      summary: `Application entrypoint (${base}) initializing execution.`,
      tags: ['entrypoint'],
      classifiedBy: 'heuristic',
    };
  }

  // 6. Custom React hooks
  if (/^use[A-Z]/.test(path.posix.basename(file.relativePath)) || rel.includes('/hooks/')) {
    return {
      role: 'hook',
      summary: `React hook module (${base.replace(/\.[^.]+$/, '')}).`,
      tags: ['react', 'hook'],
      classifiedBy: 'heuristic',
    };
  }

  // 7. Tiny trivial files (< 15 lines and <= 1 symbol)
  if (file.linesOfCode < 15 && file.symbols.length <= 1) {
    return {
      role: 'util',
      summary: `Small helper module (${base}).`,
      tags: ['util', 'minimal'],
      classifiedBy: 'heuristic',
    };
  }

  return null;
}

/**
 * Fallback deterministic classifier when Ollama is disabled or unavailable.
 */
export function fallbackClassify(file: ParsedFile): FileClassification {
  const heuristic = classifyByHeuristics(file);
  if (heuristic) return heuristic;

  const rel = file.relativePath.toLowerCase();
  const hasComponents = file.symbols.some((s) => s.kind === 'component');

  if (hasComponents || rel.endsWith('.tsx') || rel.endsWith('.jsx') || rel.includes('/components/') || rel.includes('/web/')) {
    const names = file.symbols.filter((s) => s.exported).slice(0, 3).map((s) => s.name).join(', ');
    return {
      role: 'ui',
      summary: names ? `UI module exporting ${names}.` : 'Frontend UI component module.',
      tags: ['ui', 'component'],
      classifiedBy: 'heuristic',
    };
  }

  if (rel.includes('/api/') || rel.includes('/routes/') || rel.includes('client')) {
    return {
      role: 'api',
      summary: `API / client integration module (${path.posix.basename(file.relativePath)}).`,
      tags: ['api'],
      classifiedBy: 'heuristic',
    };
  }

  if (rel.includes('/store/') || rel.includes('/state/')) {
    return {
      role: 'store',
      summary: `State management module (${path.posix.basename(file.relativePath)}).`,
      tags: ['state'],
      classifiedBy: 'heuristic',
    };
  }

  if (rel.includes('/core/') || rel.includes('/engine/')) {
    const names = file.symbols.filter((s) => s.exported).slice(0, 3).map((s) => s.name).join(', ');
    return {
      role: 'core',
      summary: names ? `Core module exporting ${names}.` : `Core domain logic (${path.posix.basename(file.relativePath)}).`,
      tags: ['core'],
      classifiedBy: 'heuristic',
    };
  }

  if (rel.includes('/services/')) {
    return {
      role: 'service',
      summary: `Service layer module (${path.posix.basename(file.relativePath)}).`,
      tags: ['service'],
      classifiedBy: 'heuristic',
    };
  }

  const exportedNames = file.symbols.filter((s) => s.exported).slice(0, 3).map((s) => s.name).join(', ');
  return {
    role: 'util',
    summary: exportedNames ? `Module exporting ${exportedNames}.` : `Utility module (${path.posix.basename(file.relativePath)}).`,
    tags: ['module'],
    classifiedBy: 'heuristic',
  };
}
