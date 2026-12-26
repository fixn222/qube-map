import path from 'node:path';
import type { CacheEntry, FileClassification, ParsedFile, RepoGraph, ScanOptions } from './types.js';
import { loadCache, saveCache, walkRepository } from './walker.js';
import { parseFileAst } from './astParser.js';
import { classifyByHeuristics, fallbackClassify } from './heuristics.js';
import {
  classifyWithOllama,
  DEFAULT_OLLAMA_MODEL,
  DEFAULT_OLLAMA_URL,
  isOllamaReachable,
} from './ollamaClient.js';
import { buildDependencyGraph } from './graphBuilder.js';
import { createAliasLookup } from './pathAliases.js';
import { writeOutputs } from './agentsMdWriter.js';

export interface ScanResult {
  graph: RepoGraph;
  agentsMdContent: string;
  agentsMdPath: string;
  repoMapPath: string;
  ollamaAvailable: boolean;
}

export async function runScan(options: ScanOptions): Promise<ScanResult> {
  const rootDir = path.resolve(options.rootDir);
  const outDir = path.resolve(options.outDir ?? rootDir);
  const useLlm = options.useLlm ?? true;
  const force = options.force ?? false;
  const model = options.model ?? DEFAULT_OLLAMA_MODEL;
  const ollamaUrl = options.ollamaUrl ?? DEFAULT_OLLAMA_URL;
  const log = options.onProgress ?? (() => {});

  log(`Scanning ${rootDir}...`);
  const walkedFiles = await walkRepository(rootDir);
  log(`Discovered ${walkedFiles.length} source file(s).`);

  const cache = force ? { version: '1.0.0', entries: {} } : await loadCache(outDir);
  const nextCacheEntries: Record<string, CacheEntry> = {};

  let ollamaAvailable = false;
  if (useLlm) {
    const status = await isOllamaReachable(ollamaUrl, model);
    ollamaAvailable = status.reachable && status.hasModel;
    if (ollamaAvailable) {
      log(`Ollama connected (${model}).`);
    } else if (status.reachable) {
      log(`Ollama reachable, but model "${model}" not found. Using deterministic heuristics.`);
    } else {
      log(`Ollama not reachable at ${ollamaUrl}. Using deterministic heuristics.`);
    }
  } else {
    log(`LLM classification disabled (--no-llm). Using deterministic heuristics.`);
  }

  const parsedFiles: ParsedFile[] = [];
  const classifications = new Map<string, FileClassification>();

  let cacheHits = 0;
  let heuristicClassified = 0;
  let ollamaClassified = 0;

  for (const file of walkedFiles) {
    const cached = cache.entries[file.relativePath];
    if (!force && cached && cached.sha256 === file.sha256 && cached.classification) {
      cacheHits++;
      parsedFiles.push(cached.parsed);
      classifications.set(file.relativePath, {
        ...cached.classification,
        classifiedBy: 'cache',
      });
      nextCacheEntries[file.relativePath] = cached;
      continue;
    }

    const parsed = parseFileAst(file);
    parsedFiles.push(parsed);

    let classification = classifyByHeuristics(parsed);
    if (classification) {
      heuristicClassified++;
    } else if (ollamaAvailable) {
      log(`Classifying ${file.relativePath} via ${model}...`);
      classification = await classifyWithOllama(parsed, { ollamaUrl, model });
      if (classification.classifiedBy === 'ollama') {
        ollamaClassified++;
      } else {
        heuristicClassified++;
      }
    } else {
      classification = fallbackClassify(parsed);
      heuristicClassified++;
    }

    classifications.set(file.relativePath, classification);
    nextCacheEntries[file.relativePath] = {
      sha256: file.sha256,
      parsed,
      classification,
      updatedAt: new Date().toISOString(),
    };
  }

  const { nodes, edges, apiConnections } = buildDependencyGraph(
    parsedFiles,
    classifications,
    createAliasLookup(rootDir),
  );

  const totalSymbols = nodes.reduce((sum, n) => sum + n.symbols.length, 0);
  const totalLines = nodes.reduce((sum, n) => sum + n.linesOfCode, 0);

  const graph: RepoGraph = {
    version: '1.0.0',
    repoName: path.basename(rootDir),
    rootDir,
    scannedAt: new Date().toISOString(),
    modelUsed: ollamaAvailable ? model : 'deterministic-heuristics',
    stats: {
      totalFiles: nodes.length,
      totalEdges: edges.length,
      totalSymbols,
      totalLines,
      cacheHits,
      heuristicClassified,
      ollamaClassified,
      estimatedTokens: 0,
    },
    nodes,
    edges,
    apiConnections,
  };

  await saveCache(outDir, nextCacheEntries);
  const { agentsMdPath, repoMapPath, agentsMdContent } = await writeOutputs(outDir, graph);

  log(`Wrote ${agentsMdPath} (${graph.stats.estimatedTokens} tokens) and ${repoMapPath}.`);

  return {
    graph,
    agentsMdContent,
    agentsMdPath,
    repoMapPath,
    ollamaAvailable,
  };
}
