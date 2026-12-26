import path from 'node:path';
import ts from 'typescript';

const CONFIG_NAMES = ['tsconfig.json', 'jsconfig.json'];

interface AliasRule {
  prefix: string;
  suffix: string;
  isExact: boolean;
  /** Repo-relative targets; `*` stands for the matched text. */
  targets: string[];
}

export interface AliasConfig {
  rules: AliasRule[];
  /** Repo-relative directory that bare imports resolve from. */
  baseUrl?: string;
}

/** Returns the repo-relative paths an aliased import may point to, best match first. */
export type AliasLookup = (fromRelativePath: string, specifier: string) => string[];

const toPosix = (value: string) => value.split(path.sep).join('/');

function readConfig(configPath: string, rootDir: string, seen = new Set<string>()): AliasConfig | null {
  if (seen.has(configPath) || !ts.sys.fileExists(configPath)) return null;
  seen.add(configPath);

  const { config } = ts.readConfigFile(configPath, ts.sys.readFile);
  if (!config) return null;

  // Only the options matter here, so skip listing the project's files.
  const host: ts.ParseConfigHost = { ...ts.sys, readDirectory: () => [] };
  const configDir = path.dirname(configPath);
  const parsed = ts.parseJsonConfigFileContent(config, host, configDir, undefined, configPath);
  const { paths, baseUrl, pathsBasePath } = parsed.options;

  if (paths || baseUrl) {
    const base = baseUrl ?? (typeof pathsBasePath === 'string' ? pathsBasePath : configDir);
    const rules = Object.entries(paths ?? {}).map(([pattern, targets]): AliasRule => {
      const star = pattern.indexOf('*');
      return {
        prefix: star === -1 ? pattern : pattern.slice(0, star),
        suffix: star === -1 ? '' : pattern.slice(star + 1),
        isExact: star === -1,
        targets: targets.map((target) => toPosix(path.relative(rootDir, path.resolve(base, target)))),
      };
    });
    // Like TypeScript: exact names first, then the longest prefix.
    rules.sort((a, b) => Number(b.isExact) - Number(a.isExact) || b.prefix.length - a.prefix.length);
    return { rules, baseUrl: baseUrl && toPosix(path.relative(rootDir, baseUrl)) };
  }

  // Vite templates keep `paths` in a referenced config such as tsconfig.app.json.
  for (const reference of parsed.projectReferences ?? []) {
    const found = readConfig(ts.resolveProjectReferencePath(reference), rootDir, seen);
    if (found) return found;
  }
  return null;
}

function applyAliases(config: AliasConfig, specifier: string): string[] {
  const candidates: string[] = [];
  const rule = config.rules.find((r) =>
    r.isExact
      ? specifier === r.prefix
      : specifier.length >= r.prefix.length + r.suffix.length &&
        specifier.startsWith(r.prefix) &&
        specifier.endsWith(r.suffix),
  );
  if (rule) {
    const matched = specifier.slice(rule.prefix.length, specifier.length - rule.suffix.length);
    candidates.push(...rule.targets.map((target) => target.replace('*', () => matched)));
  } else if (config.baseUrl !== undefined) {
    candidates.push(path.posix.join(config.baseUrl, specifier));
  }
  return candidates.map((candidate) => path.posix.normalize(candidate));
}

/** Resolves aliases using the closest tsconfig.json or jsconfig.json above each file. */
export function createAliasLookup(rootDir: string): AliasLookup {
  const root = path.resolve(rootDir);
  const byDirectory = new Map<string, AliasConfig | null>();

  function configFor(directory: string): AliasConfig | null {
    const cached = byDirectory.get(directory);
    if (cached !== undefined) return cached;

    const configPath = CONFIG_NAMES.map((name) => path.join(root, directory, name)).find(ts.sys.fileExists);
    let config: AliasConfig | null = null;
    if (configPath) config = readConfig(configPath, root);
    else if (directory !== '.') config = configFor(path.posix.dirname(directory));

    byDirectory.set(directory, config);
    return config;
  }

  return (fromRelativePath, specifier) => {
    const config = configFor(path.posix.dirname(fromRelativePath));
    return config ? applyAliases(config, specifier) : [];
  };
}
