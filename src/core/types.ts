export type ArchitecturalRole =
  | 'entrypoint'
  | 'core'
  | 'service'
  | 'ui'
  | 'hook'
  | 'store'
  | 'api'
  | 'types'
  | 'util'
  | 'config'
  | 'test'
  | 'barrel'
  | 'unknown';

export type SymbolKind =
  | 'function'
  | 'class'
  | 'interface'
  | 'type'
  | 'enum'
  | 'const'
  | 'component';

export interface SymbolInfo {
  name: string;
  kind: SymbolKind;
  exported: boolean;
  signature?: string;
  line: number;
}

export interface RawImport {
  specifier: string;
  importedNames: string[];
  isTypeOnly: boolean;
  isDynamic: boolean;
  line: number;
}

export interface ApiEndpointInfo {
  method: string;
  path: string;
  handlerName: string;
  line: number;
  hasAuthGuard: boolean;
  hasValidation: boolean;
}

export interface FetchCallInfo {
  method: string;
  url: string;
  callerFunction: string;
  line: number;
}

export interface FunctionCallRef {
  caller: string;
  callee: string;
  line: number;
}

export interface SecurityFinding {
  severity: 'info' | 'warn' | 'high';
  code: string;
  message: string;
  line?: number;
}

export interface SecurityProfile {
  status: 'protected' | 'validated' | 'public' | 'warning';
  authSignals: string[];
  validationSignals: string[];
  findings: SecurityFinding[];
}

export interface ApiConnection {
  id: string;
  uiFile: string;
  callerFunction: string;
  apiFile: string;
  handlerName: string;
  method: string;
  path: string;
  securityStatus: SecurityProfile['status'];
}

export interface ParsedFile {
  relativePath: string;
  absolutePath: string;
  sha256: string;
  sizeBytes: number;
  linesOfCode: number;
  symbols: SymbolInfo[];
  rawImports: RawImport[];
  reExports: string[];
  apiEndpoints: ApiEndpointInfo[];
  fetchCalls: FetchCallInfo[];
  functionCalls: FunctionCallRef[];
  security: SecurityProfile;
}

export interface FileClassification {
  role: ArchitecturalRole;
  summary: string;
  tags: string[];
  classifiedBy: 'heuristic' | 'ollama' | 'cache';
}

export interface FileNode extends ParsedFile, FileClassification {
  fanIn: number;
  fanOut: number;
  centralityScore: number;
  isEntryPoint: boolean;
  isHub: boolean;
  dependencies: string[];
  dependents: string[];
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  importedNames: string[];
  isTypeOnly: boolean;
}

export interface RepoGraphStats {
  totalFiles: number;
  totalEdges: number;
  totalSymbols: number;
  totalLines: number;
  cacheHits: number;
  heuristicClassified: number;
  ollamaClassified: number;
  estimatedTokens: number;
}

export interface RepoGraph {
  version: string;
  repoName: string;
  rootDir: string;
  scannedAt: string;
  modelUsed: string;
  stats: RepoGraphStats;
  nodes: FileNode[];
  edges: GraphEdge[];
  apiConnections: ApiConnection[];
}

export interface CacheEntry {
  sha256: string;
  parsed: ParsedFile;
  classification?: FileClassification;
  updatedAt: string;
}

export interface CacheManifest {
  version: string;
  entries: Record<string, CacheEntry>;
}

export interface ScanOptions {
  rootDir: string;
  outDir?: string;
  useLlm?: boolean;
  force?: boolean;
  model?: string;
  ollamaUrl?: string;
  onProgress?: (message: string) => void;
}
