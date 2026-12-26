import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { runScan } from '../src/core/scanner.js';

/** Writes the files to a temporary repo, scans it and returns its edge ids. */
async function scanEdges(t: TestContext, files: Record<string, string>): Promise<string[]> {
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'qube-map-'));
  t.after(() => fs.rm(rootDir, { recursive: true, force: true }));
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(rootDir, name);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, content);
  }
  const { graph } = await runScan({ rootDir, useLlm: false });
  return graph.edges.map((edge) => edge.id);
}

const config = (compilerOptions: object, rest: object = {}) => JSON.stringify({ compilerOptions, ...rest });
const source = 'export const a = 1;';

test('follows @/ imports, index files and relative imports', async (t) => {
  const edges = await scanEdges(t, {
    'tsconfig.json': `{
      // comments and trailing commas are allowed
      "compilerOptions": { "paths": { "@/*": ["./*"] }, },
    }`,
    'app/page.tsx': `import { a } from '@/lib/a'; import { b } from '@/ui'; import { c } from './c'; import React from 'react';`,
    'app/c.ts': 'export const c = 1;',
    'lib/a.ts': source,
    'ui/index.ts': 'export const b = 1;',
  });
  assert.deepEqual(edges, ['app/page.tsx->app/c.ts', 'app/page.tsx->lib/a.ts', 'app/page.tsx->ui/index.ts']);
});

test('prefers exact names, then the longest prefix, and tries each target in order', async (t) => {
  const edges = await scanEdges(t, {
    'tsconfig.json': config({
      paths: { '@/*': ['./src/*'], '@/ui/*': ['./missing/*', './design/*'], '@/ui/theme': ['./theme.ts'] },
    }),
    'src/main.ts': `import '@/ui/button'; import '@/ui/theme'; import '@/a';`,
    'src/a.ts': source,
    'src/ui/button.ts': source,
    'design/button.ts': source,
    'design/theme.ts': source,
    'theme.ts': source,
  });
  assert.deepEqual(edges, ['src/main.ts->design/button.ts', 'src/main.ts->src/a.ts', 'src/main.ts->theme.ts']);
});

test('uses the closest config in a monorepo', async (t) => {
  const alias = config({ paths: { '@/*': ['./src/*'] } });
  const edges = await scanEdges(t, {
    'apps/web/tsconfig.json': alias,
    'apps/web/src/page.ts': `import '@/util';`,
    'apps/web/src/util.ts': source,
    'apps/api/tsconfig.json': alias,
    'apps/api/src/main.ts': `import '@/util';`,
    'apps/api/src/util.ts': source,
  });
  assert.deepEqual(edges, ['apps/api/src/main.ts->apps/api/src/util.ts', 'apps/web/src/page.ts->apps/web/src/util.ts']);
});

test('resolves inherited paths from the config that defines them', async (t) => {
  const edges = await scanEdges(t, {
    'tsconfig.base.json': config({ paths: { '#shared/*': ['./shared/*'] } }),
    'app/tsconfig.json': JSON.stringify({ extends: '../tsconfig.base.json' }),
    'app/main.ts': `import '#shared/a';`,
    'shared/a.ts': source,
  });
  assert.deepEqual(edges, ['app/main.ts->shared/a.ts']);
});

test('reads paths from referenced configs, as in Vite templates', async (t) => {
  const edges = await scanEdges(t, {
    'tsconfig.json': JSON.stringify({ files: [], references: [{ path: './tsconfig.app.json' }] }),
    'tsconfig.app.json': config({ paths: { '@/*': ['./src/*'] } }),
    'src/main.ts': `import '@/a';`,
    'src/a.ts': source,
  });
  assert.deepEqual(edges, ['src/main.ts->src/a.ts']);
});

test('supports baseUrl in jsconfig.json', async (t) => {
  const edges = await scanEdges(t, {
    'jsconfig.json': config({ baseUrl: 'src' }),
    'src/main.js': `import 'lib/a';`,
    'src/lib/a.js': source,
  });
  assert.deepEqual(edges, ['src/main.js->src/lib/a.js']);
});

test('leaves aliased imports unresolved without a usable config', async (t) => {
  const files = { 'main.ts': `import '@/a';`, 'a.ts': source };
  assert.deepEqual(await scanEdges(t, files), []);
  assert.deepEqual(await scanEdges(t, { ...files, 'tsconfig.json': '{ broken' }), []);
});
