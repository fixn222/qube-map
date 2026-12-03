#!/usr/bin/env node
import path from 'node:path';
import fs from 'node:fs/promises';
import { runScan } from '../src/core/scanner.js';
import { DEFAULT_OLLAMA_MODEL, DEFAULT_OLLAMA_URL } from '../src/core/ollamaClient.js';

function printHelp(): void {
  console.log(`
qube-map — Local AST Reverse-Engineering & agents.md Generator

Usage:
  npx tsx bin/qube-map.ts <target-dir> [options]

Options:
  --out <dir>         Output directory for agents.md & repo-map.json (defaults to <target-dir>)
  --no-llm            Skip Ollama classification and use 0ms deterministic heuristics only
  --force             Ignore SHA-256 cache and re-scan all files
  --model <name>      Ollama model name (default: ${DEFAULT_OLLAMA_MODEL})
  --ollama-url <url>  Ollama server URL (default: ${DEFAULT_OLLAMA_URL})
  -h, --help          Show this help message
`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes('-h') || args.includes('--help')) {
    printHelp();
    process.exit(args.length === 0 ? 1 : 0);
  }

  let targetDir = '';
  let outDir: string | undefined;
  let useLlm = true;
  let force = false;
  let model = DEFAULT_OLLAMA_MODEL;
  let ollamaUrl = DEFAULT_OLLAMA_URL;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--no-llm') {
      useLlm = false;
    } else if (arg === '--force') {
      force = true;
    } else if (arg === '--out' && args[i + 1]) {
      outDir = args[++i];
    } else if (arg === '--model' && args[i + 1]) {
      model = args[++i];
    } else if (arg === '--ollama-url' && args[i + 1]) {
      ollamaUrl = args[++i];
    } else if (!arg.startsWith('-')) {
      targetDir = arg;
    }
  }

  if (!targetDir) {
    console.error('Error: Please provide a <target-dir>.');
    printHelp();
    process.exit(1);
  }

  const resolvedTarget = path.resolve(targetDir);
  try {
    const stat = await fs.stat(resolvedTarget);
    if (!stat.isDirectory()) {
      console.error(`Error: "${resolvedTarget}" is not a directory.`);
      process.exit(1);
    }
  } catch {
    console.error(`Error: Directory "${resolvedTarget}" does not exist.`);
    process.exit(1);
  }

  const startedAt = Date.now();
  const result = await runScan({
    rootDir: resolvedTarget,
    outDir,
    useLlm,
    force,
    model,
    ollamaUrl,
    onProgress: (msg) => console.log(`[qube-map] ${msg}`),
  });

  const elapsedMs = Date.now() - startedAt;
  const { stats } = result.graph;

  console.log('');
  console.log('=== Qube Map Summary ===');
  console.log(`Repository : ${result.graph.repoName} (${result.graph.rootDir})`);
  console.log(`Files      : ${stats.totalFiles} | Edges: ${stats.totalEdges} | Symbols: ${stats.totalSymbols} | LOC: ${stats.totalLines}`);
  console.log(`Classify   : ${stats.cacheHits} cached, ${stats.heuristicClassified} heuristic, ${stats.ollamaClassified} ollama (${result.graph.modelUsed})`);
  console.log(`agents.md  : ${result.agentsMdPath} (~${stats.estimatedTokens} / 2500 tokens)`);
  console.log(`repo-map   : ${result.repoMapPath}`);
  console.log(`Elapsed    : ${elapsedMs}ms`);
}

main().catch((err) => {
  console.error('[qube-map] Fatal error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
