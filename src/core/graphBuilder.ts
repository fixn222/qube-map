import path from 'node:path';
import type { AliasLookup } from './pathAliases.js';
import type { ApiConnection, FileClassification, FileNode, GraphEdge, ParsedFile } from './types.js';

const RESOLVE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mts', '.cts', '.mjs', '.cjs'];

export function resolveImport(
  fromRelativePath: string,
  specifier: string,
  knownFiles: Set<string>,
  lookupAlias: AliasLookup = () => [],
): string | null {
  if (specifier.startsWith('.')) {
    const fromDir = path.posix.dirname(fromRelativePath);
    return findKnownFile(path.posix.normalize(path.posix.join(fromDir, specifier)), knownFiles);
  }

  for (const candidate of lookupAlias(fromRelativePath, specifier)) {
    const found = findKnownFile(candidate, knownFiles);
    if (found) return found;
  }
  return null;
}

function findKnownFile(joined: string, knownFiles: Set<string>): string | null {
  // Direct match
  if (knownFiles.has(joined)) return joined;

  // Strip .js/.jsx/.mjs/.cjs extension (ESM TypeScript imports often use .js -> .ts)
  const ext = path.posix.extname(joined);
  if (['.js', '.jsx', '.mjs', '.cjs'].includes(ext)) {
    const stem = joined.slice(0, -ext.length);
    for (const candidateExt of RESOLVE_EXTENSIONS) {
      const candidate = `${stem}${candidateExt}`;
      if (knownFiles.has(candidate)) return candidate;
    }
  }

  // Try appending extensions
  for (const candidateExt of RESOLVE_EXTENSIONS) {
    const candidate = `${joined}${candidateExt}`;
    if (knownFiles.has(candidate)) return candidate;
  }

  // Try index files in directory
  for (const candidateExt of RESOLVE_EXTENSIONS) {
    const candidate = path.posix.join(joined, `index${candidateExt}`);
    if (knownFiles.has(candidate)) return candidate;
  }

  return null;
}

export interface GraphBuildResult {
  nodes: FileNode[];
  edges: GraphEdge[];
  apiConnections: ApiConnection[];
}

export function buildDependencyGraph(
  parsedFiles: ParsedFile[],
  classifications: Map<string, FileClassification>,
  lookupAlias?: AliasLookup,
): GraphBuildResult {
  const knownFiles = new Set(parsedFiles.map((f) => f.relativePath));
  const edgeMap = new Map<string, GraphEdge>();
  const dependenciesMap = new Map<string, Set<string>>();
  const dependentsMap = new Map<string, Set<string>>();

  for (const file of parsedFiles) {
    dependenciesMap.set(file.relativePath, new Set());
    dependentsMap.set(file.relativePath, new Set());
  }

  for (const file of parsedFiles) {
    for (const imp of file.rawImports) {
      const target = resolveImport(file.relativePath, imp.specifier, knownFiles, lookupAlias);
      if (!target || target === file.relativePath) continue;

      const edgeId = `${file.relativePath}->${target}`;
      const existing = edgeMap.get(edgeId);
      if (existing) {
        const merged = new Set([...existing.importedNames, ...imp.importedNames]);
        existing.importedNames = Array.from(merged);
        existing.isTypeOnly = existing.isTypeOnly && imp.isTypeOnly;
      } else {
        edgeMap.set(edgeId, {
          id: edgeId,
          source: file.relativePath,
          target,
          importedNames: Array.from(new Set(imp.importedNames)),
          isTypeOnly: imp.isTypeOnly,
        });
      }

      dependenciesMap.get(file.relativePath)?.add(target);
      dependentsMap.get(target)?.add(file.relativePath);
    }
  }

  const edges = Array.from(edgeMap.values()).sort((a, b) => a.id.localeCompare(b.id));

  // Compute centrality: weighted fan-in + fan-out
  // High fan-in indicates foundational/core modules; fan-out indicates orchestrators/entrypoints
  const rawNodes: FileNode[] = parsedFiles.map((file) => {
    const deps = Array.from(dependenciesMap.get(file.relativePath) ?? []).sort();
    const dependents = Array.from(dependentsMap.get(file.relativePath) ?? []).sort();
    const fanIn = dependents.length;
    const fanOut = deps.length;
    const exportedCount = file.symbols.filter((s) => s.exported).length;
    const centralityScore = Number((fanIn * 2.0 + fanOut * 1.0 + Math.min(exportedCount, 10) * 0.2).toFixed(2));
    const classification = classifications.get(file.relativePath) ?? {
      role: 'unknown',
      summary: 'Unclassified module.',
      tags: [],
      classifiedBy: 'heuristic',
    };

    const isEntryPoint =
      classification.role === 'entrypoint' ||
      (fanIn === 0 && fanOut > 0 && !classification.role.match(/^(test|config)$/));

    return {
      ...file,
      ...classification,
      fanIn,
      fanOut,
      centralityScore,
      isEntryPoint,
      isHub: false,
      dependencies: deps,
      dependents,
    };
  });

  // Mark top hubs (fanIn >= 3 or top 15% centrality with fanIn >= 2)
  const maxFanIn = Math.max(0, ...rawNodes.map((n) => n.fanIn));
  const hubThreshold = Math.max(2, Math.ceil(maxFanIn * 0.5));
  for (const node of rawNodes) {
    if (node.fanIn >= hubThreshold && node.fanIn >= 2) {
      node.isHub = true;
    }
  }

  rawNodes.sort((a, b) => b.centralityScore - a.centralityScore || a.relativePath.localeCompare(b.relativePath));

  // Match UI fetch/axios calls to backend API endpoints
  const apiConnections: ApiConnection[] = [];
  const seenConn = new Set<string>();

  for (const callerFile of rawNodes) {
    for (const call of callerFile.fetchCalls) {
      const normalizedUrl = call.url.replace(/\/+$/, '') || '/';
      for (const apiFile of rawNodes) {
        for (const ep of apiFile.apiEndpoints) {
          const normalizedEp = ep.path.replace(/\/+$/, '') || '/';
          const pathMatches =
            normalizedUrl === normalizedEp ||
            normalizedUrl.endsWith(normalizedEp) ||
            normalizedEp.endsWith(normalizedUrl);
          const methodMatches =
            ep.method === 'USE' || ep.method === 'ALL' || ep.method === call.method;

          if (pathMatches && methodMatches) {
            const connId = `${callerFile.relativePath}:${call.callerFunction}->${apiFile.relativePath}:${ep.method}:${ep.path}`;
            if (!seenConn.has(connId)) {
              seenConn.add(connId);
              apiConnections.push({
                id: connId,
                uiFile: callerFile.relativePath,
                callerFunction: call.callerFunction,
                apiFile: apiFile.relativePath,
                handlerName: ep.handlerName,
                method: ep.method,
                path: ep.path,
                securityStatus: apiFile.security.status,
              });
            }
          }
        }
      }
    }
  }

  return { nodes: rawNodes, edges, apiConnections };
}
