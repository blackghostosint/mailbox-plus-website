import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

export type UnreferencedExportKind = 'declaration' | 're-export';

export interface UnreferencedExportFinding {
  file: string;
  symbol: string;
  line: number;
  kind: UnreferencedExportKind;
}

export interface ExportReachabilityOptions {
  /**
   * Optional set of reachable production files (relative POSIX paths).
   * When provided, only modules in this set are audited for unreferenced exports.
   */
  reachableFiles?: Set<string>;
  /**
   * Explicit allowlist of intentional test hooks or deferred symbols in
   * `"<posixRelPath>#<symbolName>"` format. Any entry that does not match an
   * unreferenced export is reported in `staleAllowlistEntries`.
   */
  allowlist?: Set<string>;
}

export interface ExportReachabilityReport {
  unreferencedExports: UnreferencedExportFinding[];
  staleAllowlistEntries: string[];
}

const IGNORED_DIRS = new Set(['node_modules', '.git', '.astro', 'dist', 'coverage']);
const SCAN_ROOTS = ['astro', 'netlify/functions', 'scripts', 'knowledge', 'shared'];
const SOURCE_FILE_RE = /\.(ts|tsx|js|jsx|mjs|cjs|astro)$/;
const MODULE_FILE_RE = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
const TEST_FILE_RE = /\.(test|spec)\.(ts|tsx|js|jsx|mjs|cjs)$/;

function toPosixRel(rootDir: string, absPath: string): string {
  return path.relative(rootDir, absPath).split(path.sep).join('/');
}

function isTestFile(relPath: string): boolean {
  return TEST_FILE_RE.test(relPath) || relPath.includes('/__tests__/');
}

function walkRepoFiles(rootDir: string, subDir: string): string[] {
  const startDir = path.join(rootDir, subDir);
  if (!fs.existsSync(startDir)) return [];

  const results: string[] = [];
  const stack = [startDir];

  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (entry.isFile()) {
        results.push(toPosixRel(rootDir, fullPath));
      }
    }
  }

  return results.sort();
}

/**
 * Extracts Astro frontmatter (`--- ... ---`) and inline `<script>` blocks
 * using lexical scanning (avoiding brittle HTML filtering regular expressions).
 */
export function extractAstroScripts(content: string): string {
  const blocks: string[] = [];

  // 1. Frontmatter fence at start of file
  if (content.startsWith('---\n') || content.startsWith('---\r\n')) {
    const openEnd = content.indexOf('\n') + 1;
    let cursor = openEnd;
    while (cursor <= content.length) {
      const nextNewline = content.indexOf('\n', cursor);
      const lineEnd = nextNewline === -1 ? content.length : nextNewline;
      const line = content.slice(cursor, lineEnd).replace(/\r$/, '');
      if (line === '---') {
        blocks.push(content.slice(openEnd, cursor));
        break;
      }
      if (nextNewline === -1) break;
      cursor = nextNewline + 1;
    }
  }

  // 2. Inline <script> blocks via case-insensitive lexical scan
  const lower = content.toLowerCase();
  let searchPos = 0;
  while (searchPos < lower.length) {
    const openIdx = lower.indexOf('<script', searchPos);
    if (openIdx === -1) break;

    const afterTagName = lower[openIdx + 7];
    if (
      afterTagName !== undefined &&
      afterTagName !== '>' &&
      afterTagName !== '/' &&
      !/\s/.test(afterTagName)
    ) {
      searchPos = openIdx + 7;
      continue;
    }

    const openTagEnd = lower.indexOf('>', openIdx + 7);
    if (openTagEnd === -1) break;

    const closeIdx = lower.indexOf('</script', openTagEnd + 1);
    if (closeIdx === -1) break;

    const body = content.slice(openTagEnd + 1, closeIdx);
    if (body.trim().length > 0) {
      blocks.push(body);
    }

    const closeTagEnd = lower.indexOf('>', closeIdx + 8);
    searchPos = closeTagEnd === -1 ? closeIdx + 8 : closeTagEnd + 1;
  }

  return blocks.join('\n;\n');
}

function resolveImportSpecifier(
  rootDir: string,
  fromRelPath: string,
  specifier: string
): string | null {
  let targetBase: string;
  if (specifier.startsWith('@/')) {
    targetBase = path.join(rootDir, 'astro/src', specifier.slice(2));
  } else if (specifier.startsWith('.')) {
    targetBase = path.resolve(rootDir, path.dirname(fromRelPath), specifier);
  } else {
    return null;
  }

  const stripped = targetBase.replace(/\.(ts|tsx|js|jsx|mjs|cjs)$/, '');
  const candidates = [
    targetBase,
    `${targetBase}.ts`,
    `${targetBase}.tsx`,
    `${targetBase}.js`,
    `${targetBase}.mjs`,
    `${targetBase}.cjs`,
    `${targetBase}.astro`,
    `${targetBase}.json`,
    `${stripped}.ts`,
    `${stripped}.tsx`,
    `${stripped}.js`,
    `${stripped}.mjs`,
    `${stripped}.cjs`,
    `${stripped}.astro`,
    path.join(targetBase, 'index.ts'),
    path.join(targetBase, 'index.tsx'),
    path.join(targetBase, 'index.js'),
    path.join(targetBase, 'index.mjs'),
    path.join(targetBase, 'index.astro'),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return toPosixRel(rootDir, candidate);
    }
  }

  return null;
}

function getScriptKind(relPath: string): ts.ScriptKind {
  if (relPath.endsWith('.tsx')) return ts.ScriptKind.TSX;
  if (relPath.endsWith('.jsx')) return ts.ScriptKind.JSX;
  if (relPath.endsWith('.js') || relPath.endsWith('.mjs') || relPath.endsWith('.cjs')) {
    return ts.ScriptKind.JS;
  }
  return ts.ScriptKind.TS;
}

function hasModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
  if (!ts.canHaveModifiers(node)) return false;
  const mods = ts.getModifiers(node);
  return mods ? mods.some((m) => m.kind === kind) : false;
}

function collectBindingIdentifiers(name: ts.BindingName, out: ts.Identifier[]): void {
  if (ts.isIdentifier(name)) {
    out.push(name);
    return;
  }
  for (const el of name.elements) {
    if (ts.isBindingElement(el)) {
      collectBindingIdentifiers(el.name, out);
    }
  }
}

interface NamedReexportEdge {
  target: string;
  exportedName: string;
  importedName: string;
}

/**
 * Audits named value exports and barrel re-exports in `astro/src/` and
 * `netlify/functions/lib/` using the TypeScript compiler AST.
 */
export function analyzeExportReachability(
  rootDir: string,
  options: ExportReachabilityOptions = {}
): ExportReachabilityReport {
  const allowlist = options.allowlist ?? new Set<string>();
  const allFiles = SCAN_ROOTS.flatMap((dir) => walkRepoFiles(rootDir, dir));

  // Direct non-test imports: targetRelPath -> Set<importedSymbolName | '*'>
  const importedByNonTest = new Map<string, Set<string>>();
  // `export * from './target'` edges: barrelRelPath -> targetRelPath[]
  const starReexports = new Map<string, string[]>();
  // `export { a as b } from './target'` / `export * as ns from './target'` edges
  const namedReexports = new Map<string, NamedReexportEdge[]>();

  const recordImport = (target: string, symbol: string): void => {
    let set = importedByNonTest.get(target);
    if (!set) {
      set = new Set<string>();
      importedByNonTest.set(target, set);
    }
    set.add(symbol);
  };

  for (const relFile of allFiles) {
    if (!SOURCE_FILE_RE.test(relFile) || isTestFile(relFile) || relFile.endsWith('.d.ts')) {
      continue;
    }

    const raw = fs.readFileSync(path.join(rootDir, relFile), 'utf8');
    const code = relFile.endsWith('.astro') ? extractAstroScripts(raw) : raw;
    const sf = ts.createSourceFile(
      relFile,
      code,
      ts.ScriptTarget.Latest,
      true,
      getScriptKind(relFile)
    );

    const visit = (node: ts.Node): void => {
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
        if (!node.importClause?.isTypeOnly && node.importClause) {
          const target = resolveImportSpecifier(rootDir, relFile, node.moduleSpecifier.text);
          if (target) {
            if (node.importClause.name) {
              recordImport(target, 'default');
            }
            const bindings = node.importClause.namedBindings;
            if (bindings) {
              if (ts.isNamespaceImport(bindings)) {
                recordImport(target, '*');
              } else if (ts.isNamedImports(bindings)) {
                for (const el of bindings.elements) {
                  if (!el.isTypeOnly) {
                    recordImport(target, (el.propertyName ?? el.name).text);
                  }
                }
              }
            }
          }
        }
      } else if (
        ts.isExportDeclaration(node) &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        if (!node.isTypeOnly) {
          const target = resolveImportSpecifier(rootDir, relFile, node.moduleSpecifier.text);
          if (target) {
            if (!node.exportClause) {
              const list = starReexports.get(relFile) ?? [];
              list.push(target);
              starReexports.set(relFile, list);
            } else if (ts.isNamespaceExport(node.exportClause)) {
              const list = namedReexports.get(relFile) ?? [];
              list.push({
                target,
                exportedName: node.exportClause.name.text,
                importedName: '*',
              });
              namedReexports.set(relFile, list);
            } else if (ts.isNamedExports(node.exportClause)) {
              const list = namedReexports.get(relFile) ?? [];
              for (const el of node.exportClause.elements) {
                if (!el.isTypeOnly) {
                  list.push({
                    target,
                    exportedName: el.name.text,
                    importedName: (el.propertyName ?? el.name).text,
                  });
                }
              }
              namedReexports.set(relFile, list);
            }
          }
        }
      } else if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        node.arguments.length === 1 &&
        ts.isStringLiteral(node.arguments[0])
      ) {
        const target = resolveImportSpecifier(rootDir, relFile, node.arguments[0].text);
        if (target) {
          let parent: ts.Node | undefined = node.parent;
          if (parent && ts.isAwaitExpression(parent)) {
            parent = parent.parent;
          }
          if (
            parent &&
            ts.isVariableDeclaration(parent) &&
            ts.isObjectBindingPattern(parent.name)
          ) {
            for (const el of parent.name.elements) {
              if (el.dotDotDotToken) {
                recordImport(target, '*');
              } else if (el.propertyName && ts.isIdentifier(el.propertyName)) {
                recordImport(target, el.propertyName.text);
              } else if (ts.isIdentifier(el.name)) {
                recordImport(target, el.name.text);
              } else {
                recordImport(target, '*');
              }
            }
          } else {
            recordImport(target, '*');
          }
        }
      }

      ts.forEachChild(node, visit);
    };

    visit(sf);
  }

  // Propagate barrel re-exports (`export *` and `export { ... } from`) to fixpoint
  let changed = true;
  while (changed) {
    changed = false;

    for (const [barrel, targets] of starReexports) {
      const barrelUsed = importedByNonTest.get(barrel);
      if (!barrelUsed) continue;
      for (const target of targets) {
        for (const sym of barrelUsed) {
          const prevSize = importedByNonTest.get(target)?.size ?? 0;
          recordImport(target, sym);
          if ((importedByNonTest.get(target)?.size ?? 0) > prevSize) {
            changed = true;
          }
        }
      }
    }

    for (const [barrel, edges] of namedReexports) {
      const barrelUsed = importedByNonTest.get(barrel);
      if (!barrelUsed) continue;
      for (const edge of edges) {
        if (barrelUsed.has('*') || barrelUsed.has(edge.exportedName)) {
          const prevSize = importedByNonTest.get(edge.target)?.size ?? 0;
          recordImport(edge.target, edge.importedName);
          if ((importedByNonTest.get(edge.target)?.size ?? 0) > prevSize) {
            changed = true;
          }
        }
      }
    }
  }

  // Audit reachable production modules under astro/src/ and netlify/functions/lib/
  const productionModules = allFiles.filter(
    (f) =>
      (f.startsWith('astro/src/') || f.startsWith('netlify/functions/lib/')) &&
      MODULE_FILE_RE.test(f) &&
      !f.endsWith('.d.ts') &&
      !isTestFile(f) &&
      (!options.reachableFiles || options.reachableFiles.has(f))
  );

  const unreferencedExports: UnreferencedExportFinding[] = [];
  const matchedAllowlist = new Set<string>();

  for (const relFile of productionModules) {
    const raw = fs.readFileSync(path.join(rootDir, relFile), 'utf8');
    const sf = ts.createSourceFile(
      relFile,
      raw,
      ts.ScriptTarget.Latest,
      true,
      getScriptKind(relFile)
    );
    const usedExternally = importedByNonTest.get(relFile) ?? new Set<string>();

    const exportedItems: Array<{
      symbol: string;
      line: number;
      kind: UnreferencedExportKind;
    }> = [];
    const declNameNodes = new Set<ts.Node>();

    for (const stmt of sf.statements) {
      if (ts.isVariableStatement(stmt) && hasModifier(stmt, ts.SyntaxKind.ExportKeyword)) {
        for (const decl of stmt.declarationList.declarations) {
          const ids: ts.Identifier[] = [];
          collectBindingIdentifiers(decl.name, ids);
          for (const id of ids) {
            declNameNodes.add(id);
            exportedItems.push({
              symbol: id.text,
              line: sf.getLineAndCharacterOfPosition(id.getStart(sf)).line + 1,
              kind: 'declaration',
            });
          }
        }
      } else if (
        (ts.isFunctionDeclaration(stmt) ||
          ts.isClassDeclaration(stmt) ||
          ts.isEnumDeclaration(stmt)) &&
        hasModifier(stmt, ts.SyntaxKind.ExportKeyword) &&
        !hasModifier(stmt, ts.SyntaxKind.DefaultKeyword) &&
        stmt.name
      ) {
        declNameNodes.add(stmt.name);
        exportedItems.push({
          symbol: stmt.name.text,
          line: sf.getLineAndCharacterOfPosition(stmt.name.getStart(sf)).line + 1,
          kind: 'declaration',
        });
      } else if (ts.isExportDeclaration(stmt) && !stmt.isTypeOnly && stmt.exportClause) {
        if (ts.isNamedExports(stmt.exportClause)) {
          for (const el of stmt.exportClause.elements) {
            if (!el.isTypeOnly) {
              exportedItems.push({
                symbol: el.name.text,
                line: sf.getLineAndCharacterOfPosition(el.getStart(sf)).line + 1,
                kind: 're-export',
              });
            }
          }
        } else if (ts.isNamespaceExport(stmt.exportClause)) {
          exportedItems.push({
            symbol: stmt.exportClause.name.text,
            line: sf.getLineAndCharacterOfPosition(stmt.exportClause.getStart(sf)).line + 1,
            kind: 're-export',
          });
        }
      }
    }

    if (exportedItems.length === 0) continue;

    // Collect internal identifier references (excluding declaration names, property names, and export specifiers)
    const internallyReferenced = new Set<string>();
    const collectInternalRefs = (node: ts.Node): void => {
      if (ts.isIdentifier(node) && !declNameNodes.has(node)) {
        const parent = node.parent;
        const isPropertyKey =
          (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
          (ts.isPropertyAssignment(parent) && parent.name === node) ||
          (ts.isMethodDeclaration(parent) && parent.name === node) ||
          (ts.isPropertyDeclaration(parent) && parent.name === node) ||
          ts.isExportSpecifier(parent);
        if (!isPropertyKey) {
          internallyReferenced.add(node.text);
        }
      }
      ts.forEachChild(node, collectInternalRefs);
    };
    collectInternalRefs(sf);

    for (const ex of exportedItems) {
      const hasExternalCaller = usedExternally.has('*') || usedExternally.has(ex.symbol);
      if (hasExternalCaller) continue;

      if (ex.kind === 'declaration' && internallyReferenced.has(ex.symbol)) {
        continue;
      }

      const allowlistKey = `${relFile}#${ex.symbol}`;
      if (allowlist.has(allowlistKey)) {
        matchedAllowlist.add(allowlistKey);
        continue;
      }

      unreferencedExports.push({
        file: relFile,
        symbol: ex.symbol,
        line: ex.line,
        kind: ex.kind,
      });
    }
  }

  unreferencedExports.sort(
    (a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.symbol.localeCompare(b.symbol)
  );

  const staleAllowlistEntries = [...allowlist]
    .filter((entry) => !matchedAllowlist.has(entry))
    .sort();

  return {
    unreferencedExports,
    staleAllowlistEntries,
  };
}
