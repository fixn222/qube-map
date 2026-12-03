import ts from 'typescript';
import type {
  ApiEndpointInfo,
  FetchCallInfo,
  FunctionCallRef,
  ParsedFile,
  RawImport,
  SecurityFinding,
  SecurityProfile,
  SymbolInfo,
  SymbolKind,
} from './types.js';
import type { WalkedFile } from './walker.js';

const HTTP_ROUTE_METHODS = new Set(['get', 'post', 'put', 'delete', 'patch', 'use', 'all']);
const NEXT_ROUTE_HANDLERS = new Set(['GET', 'POST', 'PUT', 'DELETE', 'PATCH']);
const NOISY_CALLEES = new Set([
  'log', 'warn', 'error', 'info', 'debug',
  'map', 'filter', 'reduce', 'forEach', 'find', 'some', 'every', 'slice', 'splice', 'join', 'split', 'trim',
  'push', 'pop', 'shift', 'unshift', 'sort', 'concat', 'includes', 'startsWith', 'endsWith', 'replace',
  'toLowerCase', 'toUpperCase', 'toString', 'valueOf', 'has', 'get', 'set', 'add', 'delete', 'clear',
  'keys', 'values', 'entries', 'from', 'isArray', 'stringify', 'parse', 'json', 'text',
  'useState', 'useEffect', 'useMemo', 'useCallback', 'useRef', 'createElement',
  'resolve', 'reject', 'all', 'then', 'catch', 'finally', 'setTimeout', 'clearTimeout',
  'abort', 'max', 'min', 'ceil', 'floor', 'round',
]);

function getScriptKind(filePath: string): ts.ScriptKind {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.tsx')) return ts.ScriptKind.TSX;
  if (lower.endsWith('.jsx')) return ts.ScriptKind.JSX;
  if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) {
    return ts.ScriptKind.JS;
  }
  return ts.ScriptKind.TS;
}

function hasExportModifier(node: ts.Node): boolean {
  if (!ts.canHaveModifiers(node)) return false;
  const modifiers = ts.getModifiers(node);
  return Boolean(modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
}

function getLineNumber(sourceFile: ts.SourceFile, pos: number): number {
  return sourceFile.getLineAndCharacterOfPosition(pos).line + 1;
}

function formatParams(params: ts.NodeArray<ts.ParameterDeclaration>, sourceFile: ts.SourceFile): string {
  const parts = params.slice(0, 4).map((p) => {
    const name = p.name.getText(sourceFile);
    const type = p.type ? `: ${p.type.getText(sourceFile)}` : '';
    const opt = p.questionToken ? '?' : '';
    return `${name}${opt}${type}`.replace(/\s+/g, ' ').slice(0, 40);
  });
  if (params.length > 4) parts.push('...');
  return parts.join(', ');
}

function isLikelyComponent(name: string, filePath: string): boolean {
  return /^[A-Z]/.test(name) && (filePath.endsWith('.tsx') || filePath.endsWith('.jsx'));
}

function extractUrlFromExpression(expr: ts.Expression): string | null {
  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
    return expr.text;
  }
  if (ts.isTemplateExpression(expr)) {
    // e.g. `/api/file?${params}` -> `/api/file`
    const head = expr.head.text;
    return head.split('?')[0] || head;
  }
  return null;
}

function extractFetchMethod(optionsArg: ts.Expression | undefined, sourceFile: ts.SourceFile): string {
  if (!optionsArg || !ts.isObjectLiteralExpression(optionsArg)) return 'GET';
  for (const prop of optionsArg.properties) {
    if (
      ts.isPropertyAssignment(prop) &&
      prop.name.getText(sourceFile).replace(/['"]/g, '') === 'method' &&
      ts.isStringLiteral(prop.initializer)
    ) {
      return prop.initializer.text.toUpperCase();
    }
  }
  return 'GET';
}

function detectMethodInMiddlewareBody(bodyText: string): string {
  const match = bodyText.match(/req\.method\s*!==?\s*['"]([A-Z]+)['"]/);
  if (match) return match[1].toUpperCase();
  if (/readJsonBody|req\.on\(\s*['"]data['"]/.test(bodyText)) return 'POST';
  return 'GET';
}

function analyzeSecurity(
  content: string,
  endpoints: ApiEndpointInfo[],
  sourceFile: ts.SourceFile,
): SecurityProfile {
  const authSignals: string[] = [];
  const validationSignals: string[] = [];
  const findings: SecurityFinding[] = [];

  const authPatterns: Array<[RegExp, string]> = [
    [/\b(jwt|jsonwebtoken|verifyToken|jwtVerify)\b/i, 'JWT Verification'],
    [/\b(requireAuth|authenticate|isAuthenticated|withAuth|authMiddleware)\b/, 'Auth Middleware'],
    [/\b(getSession|getServerSession|req\.session|req\.user)\b/, 'Session Context'],
    [/\b(authorization|bearer)\b/i, 'Bearer / Auth Header'],
    [/\b(cookies|cookieParser)\b/, 'Cookie Auth'],
  ];

  for (const [regex, label] of authPatterns) {
    if (regex.test(content)) authSignals.push(label);
  }

  const validationPatterns: Array<[RegExp, string]> = [
    [/\b(zod|safeParse|\.parse\()\b/, 'Zod Schema'],
    [/path\.resolve\([\s\S]{0,160}startsWith\(/, 'Path Traversal Guard'],
    [/\b(helmet|cors|rateLimit)\b/, 'HTTP Security Middleware'],
  ];

  for (const [regex, label] of validationPatterns) {
    if (regex.test(content)) validationSignals.push(label);
  }

  // Check dangerous sinks
  const lines = content.split(/\r?\n/);
  lines.forEach((lineText, idx) => {
    const lineNum = idx + 1;
    if (/\beval\s*\(/.test(lineText) || /new\s+Function\s*\(/.test(lineText)) {
      findings.push({
        severity: 'high',
        code: 'dynamic-code-exec',
        message: 'Dynamic code execution (`eval` / `new Function`) detected.',
        line: lineNum,
      });
    }
    if (/dangerouslySetInnerHTML|\.innerHTML\s*=/.test(lineText)) {
      findings.push({
        severity: 'warn',
        code: 'dom-xss-sink',
        message: 'Direct HTML injection sink (`dangerouslySetInnerHTML` / `innerHTML`).',
        line: lineNum,
      });
    }
    if (/(?:API_KEY|SECRET|PASSWORD|PRIVATE_KEY)\s*[:=]\s*['"][^'"]{8,}['"]/.test(lineText)) {
      findings.push({
        severity: 'high',
        code: 'hardcoded-secret',
        message: 'Potential hardcoded secret or credential literal.',
        line: lineNum,
      });
    }
  });

  // Evaluate each API endpoint
  for (const ep of endpoints) {
    const isMutating = ['POST', 'PUT', 'DELETE', 'PATCH'].includes(ep.method);
    if (!ep.hasAuthGuard && authSignals.length === 0) {
      findings.push({
        severity: isMutating ? 'high' : 'info',
        code: 'unauthenticated-endpoint',
        message: `${ep.method} ${ep.path} has no detected authentication guard.`,
        line: ep.line,
      });
    }
    if (isMutating && !ep.hasValidation && validationSignals.length === 0) {
      findings.push({
        severity: 'warn',
        code: 'unvalidated-mutation',
        message: `${ep.method} ${ep.path} accepts input without detected schema validation.`,
        line: ep.line,
      });
    }
  }

  // Avoid unused parameter lint warning
  void sourceFile;

  const hasHigh = findings.some((f) => f.severity === 'high');
  let status: SecurityProfile['status'] = 'public';
  if (hasHigh) status = 'warning';
  else if (authSignals.length > 0) status = 'protected';
  else if (validationSignals.length > 0) status = 'validated';

  return {
    status,
    authSignals,
    validationSignals,
    findings,
  };
}

export function parseFileAst(file: WalkedFile): ParsedFile {
  const sourceFile = ts.createSourceFile(
    file.relativePath,
    file.content,
    ts.ScriptTarget.Latest,
    true,
    getScriptKind(file.relativePath),
  );

  const symbols: SymbolInfo[] = [];
  const rawImports: RawImport[] = [];
  const reExports: string[] = [];
  const apiEndpoints: ApiEndpointInfo[] = [];
  const fetchCalls: FetchCallInfo[] = [];
  const functionCalls: FunctionCallRef[] = [];
  const seenFuncCalls = new Set<string>();

  const isRouteFile = /\/api\/|route\.(ts|js)$|server\.(ts|js)$|vite\.config\./.test(file.relativePath);

  const visit = (node: ts.Node, currentFn: string): void => {
    if (ts.isImportDeclaration(node)) {
      if (ts.isStringLiteral(node.moduleSpecifier)) {
        const specifier = node.moduleSpecifier.text;
        const importedNames: string[] = [];
        let isTypeOnly = Boolean(node.importClause?.isTypeOnly);

        if (node.importClause) {
          if (node.importClause.name) {
            importedNames.push(node.importClause.name.text);
          }
          const bindings = node.importClause.namedBindings;
          if (bindings) {
            if (ts.isNamespaceImport(bindings)) {
              importedNames.push(`* as ${bindings.name.text}`);
            } else if (ts.isNamedImports(bindings)) {
              for (const el of bindings.elements) {
                importedNames.push(el.name.text);
                if (el.isTypeOnly) isTypeOnly = true;
              }
            }
          }
        }

        rawImports.push({
          specifier,
          importedNames,
          isTypeOnly,
          isDynamic: false,
          line: getLineNumber(sourceFile, node.getStart(sourceFile)),
        });
      }
      return;
    }

    if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      const specifier = node.moduleSpecifier.text;
      reExports.push(specifier);
      const importedNames: string[] = [];
      if (node.exportClause && ts.isNamedExports(node.exportClause)) {
        for (const el of node.exportClause.elements) {
          importedNames.push(el.name.text);
        }
      } else {
        importedNames.push('*');
      }
      rawImports.push({
        specifier,
        importedNames,
        isTypeOnly: Boolean(node.isTypeOnly),
        isDynamic: false,
        line: getLineNumber(sourceFile, node.getStart(sourceFile)),
      });
      return;
    }

    let nextFn = currentFn;

    if (ts.isFunctionDeclaration(node) && node.name) {
      const name = node.name.text;
      nextFn = name;
      const exported = hasExportModifier(node);
      const ret = node.type ? `: ${node.type.getText(sourceFile).replace(/\s+/g, ' ').slice(0, 40)}` : '';
      const kind: SymbolKind = isLikelyComponent(name, file.relativePath) ? 'component' : 'function';
      const line = getLineNumber(sourceFile, node.getStart(sourceFile));
      symbols.push({
        name,
        kind,
        exported,
        signature: `(${formatParams(node.parameters, sourceFile)})${ret}`,
        line,
      });

      if (exported && isRouteFile && NEXT_ROUTE_HANDLERS.has(name)) {
        const bodyText = node.getText(sourceFile);
        apiEndpoints.push({
          method: name,
          path: `/${file.relativePath.replace(/^src\/app\//, '').replace(/\/route\.(ts|js)$/, '')}`,
          handlerName: name,
          line,
          hasAuthGuard: /\b(auth|getSession|verifyToken|requireAuth|authorization)\b/i.test(bodyText),
          hasValidation: /\b(safeParse|parse|zod)\b/.test(bodyText),
        });
      }
    } else if (ts.isClassDeclaration(node) && node.name) {
      nextFn = node.name.text;
      symbols.push({
        name: node.name.text,
        kind: 'class',
        exported: hasExportModifier(node),
        line: getLineNumber(sourceFile, node.getStart(sourceFile)),
      });
    } else if (ts.isInterfaceDeclaration(node)) {
      symbols.push({
        name: node.name.text,
        kind: 'interface',
        exported: hasExportModifier(node),
        line: getLineNumber(sourceFile, node.getStart(sourceFile)),
      });
    } else if (ts.isTypeAliasDeclaration(node)) {
      symbols.push({
        name: node.name.text,
        kind: 'type',
        exported: hasExportModifier(node),
        line: getLineNumber(sourceFile, node.getStart(sourceFile)),
      });
    } else if (ts.isEnumDeclaration(node)) {
      symbols.push({
        name: node.name.text,
        kind: 'enum',
        exported: hasExportModifier(node),
        line: getLineNumber(sourceFile, node.getStart(sourceFile)),
      });
    } else if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      const name = node.name.text;
      if (
        node.initializer &&
        (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))
      ) {
        nextFn = name;
      }
    }

    if (ts.isVariableStatement(node)) {
      const exported = hasExportModifier(node);
      if (exported) {
        for (const decl of node.declarationList.declarations) {
          if (!ts.isIdentifier(decl.name)) continue;
          const name = decl.name.text;
          let kind: SymbolKind = 'const';
          let signature: string | undefined;

          if (decl.initializer && (ts.isArrowFunction(decl.initializer) || ts.isFunctionExpression(decl.initializer))) {
            kind = isLikelyComponent(name, file.relativePath) ? 'component' : 'function';
            const ret = decl.initializer.type
              ? `: ${decl.initializer.type.getText(sourceFile).replace(/\s+/g, ' ').slice(0, 40)}`
              : '';
            signature = `(${formatParams(decl.initializer.parameters, sourceFile)})${ret}`;
          }

          symbols.push({
            name,
            kind,
            exported: true,
            signature,
            line: getLineNumber(sourceFile, decl.getStart(sourceFile)),
          });
        }
      }
    }

    // Detect CallExpressions: dynamic import, fetch(), axios, express/vite routes, and function calls
    if (ts.isCallExpression(node)) {
      const line = getLineNumber(sourceFile, node.getStart(sourceFile));

      // Dynamic import
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        const arg = node.arguments[0];
        if (arg && ts.isStringLiteral(arg)) {
          rawImports.push({
            specifier: arg.text,
            importedNames: ['dynamic'],
            isTypeOnly: false,
            isDynamic: true,
            line,
          });
        }
      }

      // fetch('/api/...')
      if (ts.isIdentifier(node.expression) && node.expression.text === 'fetch') {
        const urlArg = node.arguments[0];
        if (urlArg) {
          const url = extractUrlFromExpression(urlArg);
          if (url) {
            fetchCalls.push({
              method: extractFetchMethod(node.arguments[1], sourceFile),
              url: url.split('?')[0],
              callerFunction: nextFn,
              line,
            });
          }
        }
      }

      // PropertyAccessExpression calls: router.get('/api/...'), axios.post('/api/...'), etc.
      if (ts.isPropertyAccessExpression(node.expression)) {
        const propName = node.expression.name.text;
        const propLower = propName.toLowerCase();
        const receiverText = node.expression.expression.getText(sourceFile);

        // axios.get/post/put/delete/patch
        if (
          receiverText === 'axios' &&
          ['get', 'post', 'put', 'delete', 'patch'].includes(propLower)
        ) {
          const url = node.arguments[0] ? extractUrlFromExpression(node.arguments[0]) : null;
          if (url) {
            fetchCalls.push({
              method: propLower.toUpperCase(),
              url: url.split('?')[0],
              callerFunction: nextFn,
              line,
            });
          }
        }

        // Route registration: app.get('/api/...'), server.middlewares.use('/api/...'), router.post(...)
        if (
          HTTP_ROUTE_METHODS.has(propLower) &&
          node.arguments.length >= 2 &&
          ts.isStringLiteral(node.arguments[0]) &&
          node.arguments[0].text.startsWith('/')
        ) {
          const routePath = node.arguments[0].text;
          const callText = node.getText(sourceFile);
          const method =
            propLower === 'use' || propLower === 'all'
              ? detectMethodInMiddlewareBody(callText)
              : propLower.toUpperCase();
          const lastArg = node.arguments[node.arguments.length - 1];
          const handlerName = ts.isIdentifier(lastArg)
            ? lastArg.text
            : `${method} ${routePath}`;

          apiEndpoints.push({
            method,
            path: routePath,
            handlerName,
            line,
            hasAuthGuard: /\b(requireAuth|authenticate|isAuthenticated|verifyToken|jwt|getSession|authorization)\b/i.test(
              callText,
            ),
            hasValidation: /\b(safeParse|parse|zod|path\.resolve)\b/.test(callText),
          });
        }

        // Record method call if not noisy
        if (!NOISY_CALLEES.has(propName) && nextFn !== '<module>') {
          const key = `${nextFn}->${propName}`;
          if (!seenFuncCalls.has(key)) {
            seenFuncCalls.add(key);
            functionCalls.push({ caller: nextFn, callee: propName, line });
          }
        }
      } else if (ts.isIdentifier(node.expression)) {
        const callee = node.expression.text;
        if (callee !== 'fetch' && !NOISY_CALLEES.has(callee) && nextFn !== '<module>') {
          const key = `${nextFn}->${callee}`;
          if (!seenFuncCalls.has(key)) {
            seenFuncCalls.add(key);
            functionCalls.push({ caller: nextFn, callee, line });
          }
        }
      }
    }

    ts.forEachChild(node, (child) => visit(child, nextFn));
  };

  visit(sourceFile, '<module>');

  const linesOfCode = file.content.split(/\r?\n/).length;
  const security = analyzeSecurity(file.content, apiEndpoints, sourceFile);

  return {
    relativePath: file.relativePath,
    absolutePath: file.absolutePath,
    sha256: file.sha256,
    sizeBytes: file.sizeBytes,
    linesOfCode,
    symbols,
    rawImports,
    reExports,
    apiEndpoints,
    fetchCalls,
    functionCalls,
    security,
  };
}
