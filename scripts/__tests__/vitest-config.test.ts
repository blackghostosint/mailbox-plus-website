import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');

const VITEST_CONFIG_PATHS = ['vitest.config.ts', 'astro/vitest.config.ts'] as const;

interface ParsedProject {
  extendsValue?: boolean;
  name?: string;
  environment?: string;
  globals?: boolean;
  include: string[];
  exclude: string[];
}

interface ParsedVitestConfig {
  propertyNames: Set<string>;
  testTimeout?: number;
  projects: ParsedProject[];
}

function getPropertyName(nameNode: ts.PropertyName): string | null {
  if (ts.isIdentifier(nameNode) || ts.isStringLiteral(nameNode) || ts.isNumericLiteral(nameNode)) {
    return nameNode.text;
  }
  return null;
}

function getObjectProperty(
  obj: ts.ObjectLiteralExpression,
  propName: string
): ts.Expression | undefined {
  for (const prop of obj.properties) {
    if (ts.isPropertyAssignment(prop) && getPropertyName(prop.name) === propName) {
      return prop.initializer;
    }
  }
  return undefined;
}

function readStringArray(expr: ts.Expression | undefined): string[] {
  if (!expr || !ts.isArrayLiteralExpression(expr)) return [];
  return expr.elements.filter(ts.isStringLiteral).map((el) => el.text);
}

function readBooleanLiteral(expr: ts.Expression | undefined): boolean | undefined {
  if (!expr) return undefined;
  if (expr.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (expr.kind === ts.SyntaxKind.FalseKeyword) return false;
  return undefined;
}

function parseVitestConfig(relPath: string): { raw: string; parsed: ParsedVitestConfig } {
  const absPath = path.join(REPO_ROOT, relPath);
  const raw = fs.readFileSync(absPath, 'utf8');
  const sourceFile = ts.createSourceFile(
    relPath,
    raw,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );

  const propertyNames = new Set<string>();
  let rootConfigObj: ts.ObjectLiteralExpression | undefined;

  function visit(node: ts.Node): void {
    if (ts.isPropertyAssignment(node)) {
      const name = getPropertyName(node.name);
      if (name) propertyNames.add(name);
    }
    if (
      ts.isExportAssignment(node) &&
      ts.isCallExpression(node.expression) &&
      node.expression.arguments.length > 0 &&
      ts.isObjectLiteralExpression(node.expression.arguments[0])
    ) {
      rootConfigObj = node.expression.arguments[0];
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);

  if (!rootConfigObj) {
    throw new Error(`Expected default export getViteConfig({ ... }) in ${relPath}`);
  }

  const testExpr = getObjectProperty(rootConfigObj, 'test');
  if (!testExpr || !ts.isObjectLiteralExpression(testExpr)) {
    throw new Error(`Expected top-level test object in ${relPath}`);
  }

  const timeoutExpr = getObjectProperty(testExpr, 'testTimeout');
  const testTimeout =
    timeoutExpr && ts.isNumericLiteral(timeoutExpr) ? Number(timeoutExpr.text) : undefined;

  const projectsExpr = getObjectProperty(testExpr, 'projects');
  const projects: ParsedProject[] = [];

  if (projectsExpr && ts.isArrayLiteralExpression(projectsExpr)) {
    for (const elem of projectsExpr.elements) {
      if (!ts.isObjectLiteralExpression(elem)) continue;
      const extendsValue = readBooleanLiteral(getObjectProperty(elem, 'extends'));
      const projectTestExpr = getObjectProperty(elem, 'test');
      if (!projectTestExpr || !ts.isObjectLiteralExpression(projectTestExpr)) continue;

      const nameExpr = getObjectProperty(projectTestExpr, 'name');
      const envExpr = getObjectProperty(projectTestExpr, 'environment');

      projects.push({
        extendsValue,
        name: nameExpr && ts.isStringLiteral(nameExpr) ? nameExpr.text : undefined,
        environment: envExpr && ts.isStringLiteral(envExpr) ? envExpr.text : undefined,
        globals: readBooleanLiteral(getObjectProperty(projectTestExpr, 'globals')),
        include: readStringArray(getObjectProperty(projectTestExpr, 'include')),
        exclude: readStringArray(getObjectProperty(projectTestExpr, 'exclude')),
      });
    }
  }

  return {
    raw,
    parsed: {
      propertyNames,
      testTimeout,
      projects,
    },
  };
}

function collectTsxTestFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsxTestFiles(fullPath));
    } else if (/\.(test|spec)\.tsx$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

describe('vitest-config', () => {
  it.each(VITEST_CONFIG_PATHS)(
    '%s removes Vitest 3 environmentMatchGlobs and splits unit (.ts) and unit-dom (.tsx) projects',
    (relPath) => {
      const { raw, parsed } = parseVitestConfig(relPath);

      expect(raw).not.toContain('environmentMatchGlobs');
      expect(parsed.propertyNames.has('environmentMatchGlobs')).toBe(false);
      expect(parsed.testTimeout).toBe(20000);

      const unit = parsed.projects.find((p) => p.name === 'unit');
      const unitDom = parsed.projects.find((p) => p.name === 'unit-dom');

      expect(unit).toBeDefined();
      expect(unitDom).toBeDefined();

      expect(unit!.extendsValue).toBe(true);
      expect(unit!.environment).toBe('node');
      expect(unit!.globals).toBe(true);
      expect(unit!.include.length).toBeGreaterThan(0);
      for (const pattern of unit!.include) {
        expect(pattern.endsWith('.ts')).toBe(true);
        expect(pattern).not.toContain('tsx');
      }

      expect(unitDom!.extendsValue).toBe(true);
      expect(unitDom!.environment).toBe('happy-dom');
      expect(unitDom!.globals).toBe(true);
      expect(unitDom!.include).toEqual(
        unit!.include.map((pattern) => pattern.replace(/\.ts$/, '.tsx'))
      );
      expect(unitDom!.exclude).toEqual(unit!.exclude);
    }
  );

  it('routes existing .test.tsx suites through unit-dom without inline happy-dom pragmas', () => {
    const tsxTests = collectTsxTestFiles(path.join(REPO_ROOT, 'astro/src'));
    expect(tsxTests.length).toBeGreaterThanOrEqual(4);

    for (const absFile of tsxTests) {
      const content = fs.readFileSync(absFile, 'utf8');
      expect(
        content,
        `${path.relative(REPO_ROOT, absFile)} should rely on unit-dom instead of an inline happy-dom pragma`
      ).not.toMatch(/@vitest-environment\s+happy-dom/);
    }
  });
});
