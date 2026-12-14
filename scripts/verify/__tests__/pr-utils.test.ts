import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  readFilesList,
  readPRBody,
  sanitizePRBody,
  extractPRSection,
  resolveAuthor,
  parsePRCliArgs,
  detectLocalBodyFile,
  detectLocalChangedFiles,
  getPRContext,
} from '../pr-utils.mjs';

describe('pr-utils.mjs', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = join(tmpdir(), `pr-utils-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    mkdirSync(tempDir, { recursive: true });
  });

  afterEach(() => {
    try {
      rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup failure
    }
  });

  describe('readFilesList', () => {
    it('returns empty array for empty inputs', () => {
      expect(readFilesList()).toEqual([]);
      expect(readFilesList('')).toEqual([]);
      expect(readFilesList(null as any)).toEqual([]);
    });

    it('returns formatted array when given an array', () => {
      expect(readFilesList([' file1.js ', 'file2.js\n', ''])).toEqual(['file1.js', 'file2.js']);
    });

    it('reads files list from a file path', () => {
      const filePath = join(tempDir, 'files.txt');
      writeFileSync(filePath, 'file1.ts\nnetlify/functions/api.ts\n\nfile2.ts');
      expect(readFilesList(filePath)).toEqual(['file1.ts', 'netlify/functions/api.ts', 'file2.ts']);
    });

    it('parses multiline text string when file does not exist', () => {
      const rawText = 'content/articles/a1.md\ncontent/articles/a2.md';
      expect(readFilesList(rawText)).toEqual(['content/articles/a1.md', 'content/articles/a2.md']);
    });
  });

  describe('readPRBody', () => {
    it('returns body from direct string input', () => {
      expect(readPRBody('Direct PR body content')).toBe('Direct PR body content');
    });

    it('reads PR body from file path', () => {
      const bodyPath = join(tempDir, 'body.txt');
      writeFileSync(bodyPath, '## Endpoint Authentication Models\nSome details');
      expect(readPRBody(bodyPath)).toBe('## Endpoint Authentication Models\nSome details');
    });

    it('reads PR body from PR_BODY_FILE environment variable', () => {
      const bodyPath = join(tempDir, 'env-body.txt');
      writeFileSync(bodyPath, 'Body from env file');
      expect(readPRBody(undefined, { PR_BODY_FILE: bodyPath })).toBe('Body from env file');
    });

    it('reads PR body from GITHUB_EVENT_PATH payload', () => {
      const eventPath = join(tempDir, 'event.json');
      writeFileSync(
        eventPath,
        JSON.stringify({ pull_request: { body: 'Body from event payload' } })
      );
      expect(readPRBody(undefined, { GITHUB_EVENT_PATH: eventPath })).toBe(
        'Body from event payload'
      );
    });

    it('falls back to git log message when no explicit body file, env, or event is supplied', () => {
      const body = readPRBody(undefined, {});
      expect(typeof body).toBe('string');
      // Should not throw ReferenceError and returns non-empty commit message in a git repo
      expect(body.length).toBeGreaterThan(0);
    });
  });

  describe('resolveAuthor', () => {
    it('prioritizes CLI author argument', () => {
      expect(resolveAuthor('cli-user', { PR_AUTHOR: 'env-user' })).toBe('cli-user');
    });

    it('uses PR_AUTHOR environment variable if CLI author absent', () => {
      expect(resolveAuthor('', { PR_AUTHOR: 'env-user' })).toBe('env-user');
    });

    it('falls back to GITHUB_EVENT_PATH payload', () => {
      const eventPath = join(tempDir, 'event.json');
      writeFileSync(
        eventPath,
        JSON.stringify({ pull_request: { user: { login: 'event-author' } } })
      );
      expect(resolveAuthor('', { GITHUB_EVENT_PATH: eventPath })).toBe('event-author');
    });

    it('returns empty string if no author source found', () => {
      expect(resolveAuthor('', {})).toBe('');
    });
  });

  describe('parsePRCliArgs', () => {
    it('parses --author=val and positional args', () => {
      const args = ['node', 'script.js', 'body.txt', 'files.txt', '--author=jules', '--local'];
      const parsed = parsePRCliArgs(args);
      expect(parsed.author).toBe('jules');
      expect(parsed.isLocalBypass).toBe(true);
      expect(parsed.positional).toEqual(['body.txt', 'files.txt']);
    });

    it('parses --author val flag', () => {
      const args = ['node', 'script.js', '--author', 'hermes', 'body.txt'];
      const parsed = parsePRCliArgs(args);
      expect(parsed.author).toBe('hermes');
      expect(parsed.positional).toEqual(['body.txt']);
    });
  });

  describe('detectLocalBodyFile', () => {
    it('detects .pr-body.md in root directory', () => {
      const prBodyPath = join(tempDir, '.pr-body.md');
      writeFileSync(prBodyPath, '## Endpoint Authentication Models\nContent');
      const found = detectLocalBodyFile(tempDir, {});
      expect(found).toBe(prBodyPath);
    });

    it('returns null when no candidate body files exist', () => {
      const found = detectLocalBodyFile(tempDir, {});
      expect(found).toBeNull();
    });
  });

  describe('detectLocalChangedFiles', () => {
    it('returns array of changed files without throwing', () => {
      const result = detectLocalChangedFiles(tempDir);
      expect(Array.isArray(result)).toBe(true);
    });
  });

  describe('getPRContext', () => {
    it('returns unified PR context', () => {
      const bodyPath = join(tempDir, 'body.txt');
      writeFileSync(bodyPath, 'PR body content');
      const filesPath = join(tempDir, 'files.txt');
      writeFileSync(filesPath, 'file1.ts\nfile2.ts');

      const ctx = getPRContext({
        args: ['node', 'script.mjs', bodyPath, filesPath, '--author=jules'],
        env: {},
        root: tempDir,
      });

      expect(ctx.body).toBe('PR body content');
      expect(ctx.changedFiles).toEqual(['file1.ts', 'file2.ts']);
      expect(ctx.author).toBe('jules');
      expect(ctx.isLocal).toBe(false);
    });

    it('auto-detects local PR body file when no explicit body source is provided', () => {
      const prBodyPath = join(tempDir, '.pr-body.md');
      writeFileSync(prBodyPath, 'Auto-detected PR body content');

      const filesPath = join(tempDir, 'files.txt');
      writeFileSync(filesPath, 'netlify/functions/sendEmail.ts');

      const ctx = getPRContext({
        args: ['node', 'script.mjs'],
        filesFile: filesPath,
        env: {},
        root: tempDir,
      });

      expect(ctx.body).toBe('Auto-detected PR body content');
    });
  });

  describe('sanitizePRBody', () => {
    it('returns empty string for empty or nullish input', () => {
      expect(sanitizePRBody()).toBe('');
      expect(sanitizePRBody('')).toBe('');
      expect(sanitizePRBody(null as any)).toBe('');
    });

    it('strips paired single-line and multiline HTML comments', () => {
      const raw =
        'Before <!-- hidden single --> middle\n<!-- hidden\nmultiline\ncomment -->\nAfter';
      expect(sanitizePRBody(raw)).toBe('Before  middle\n\nAfter');
    });

    it('strips unclosed HTML comment openers through end-of-string', () => {
      const raw = 'Visible text <!-- unclosed comment with ## Heading and secret';
      expect(sanitizePRBody(raw)).toBe('Visible text ');
    });

    it('strips bare angle brackets and HTML tags in the same pass', () => {
      const raw = 'Check <script>alert(1)</script> and a < b > c <!-- comment -->';
      const cleaned = sanitizePRBody(raw);
      expect(cleaned).not.toContain('<');
      expect(cleaned).not.toContain('>');
      expect(cleaned).toBe('Check scriptalert(1)/script and a  b  c ');
    });
  });

  describe('extractPRSection', () => {
    const HEADING = /#{2,4}\s*endpoint\s+authentication\s+models[^\n]*/i;

    it('returns null when heading is missing or body is empty', () => {
      expect(extractPRSection('', HEADING)).toBeNull();
      expect(extractPRSection('## Summary\nJust a summary.', HEADING)).toBeNull();
    });

    it('returns null when heading exists only inside an HTML comment', () => {
      const body = `## Summary\nDetails\n\n<!-- ## Endpoint Authentication Models\nReal-looking text\n-->\nTrailing text`;
      expect(extractPRSection(body, HEADING)).toBeNull();
    });

    it('returns empty string when live heading contains only commented text', () => {
      const body = `## Endpoint Authentication Models\n\n<!-- placeholder guidance -->\n\n## Next Section\nOther text`;
      expect(extractPRSection(body, HEADING)).toBe('');
    });

    it('slices content up to the next level 1-3 heading boundary', () => {
      const body = [
        '## Summary',
        'Intro.',
        '',
        '## Endpoint Authentication Models',
        'Line one.',
        '#### Sub-detail',
        'Line two with <b>bold</b> <!-- ignored -->.',
        '### Next Heading',
        'Should not be included.',
      ].join('\n');

      expect(extractPRSection(body, HEADING)).toBe(
        'Line one.\n#### Sub-detail\nLine two with bbold/b .'
      );
    });

    it('extracts through end-of-body when no subsequent heading exists', () => {
      const body = '## Endpoint Authentication Models\n\n  Token auth verified server-side.  \n';
      expect(extractPRSection(body, HEADING)).toBe('Token auth verified server-side.');
    });
  });
});
