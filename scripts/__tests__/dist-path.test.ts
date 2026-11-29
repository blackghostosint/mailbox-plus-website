import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import path from 'path';
import fs from 'fs';
import {
  getHtmlFiles,
  resolveDistDir,
  ROOT_DIR,
  GetHtmlFilesInputSchema,
  GetHtmlFilesOutputSchema,
} from '../lib/dist-path.mjs';

describe('dist-path module', () => {
  const tmpDir = path.resolve(process.cwd(), '../scripts/__test_dist_path_tmp__');

  beforeEach(() => {
    if (fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
    fs.mkdirSync(tmpDir, { recursive: true });
  });

  afterEach(() => {
    if (fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  describe('getHtmlFiles', () => {
    it('recursively discovers all .html files in directory structure', () => {
      const subDir = path.join(tmpDir, 'nested', 'deep');
      fs.mkdirSync(subDir, { recursive: true });

      const file1 = path.join(tmpDir, 'index.html');
      const file2 = path.join(tmpDir, 'about.html');
      const file3 = path.join(subDir, 'page.html');
      const file4 = path.join(tmpDir, 'styles.css');
      const file5 = path.join(subDir, 'app.js');

      fs.writeFileSync(file1, '<html>Index</html>');
      fs.writeFileSync(file2, '<html>About</html>');
      fs.writeFileSync(file3, '<html>Page</html>');
      fs.writeFileSync(file4, 'body { color: red; }');
      fs.writeFileSync(file5, 'console.log("hello");');

      const results = getHtmlFiles(tmpDir);

      expect(results.length).toBe(3);
      expect(results).toContain(file1);
      expect(results).toContain(file2);
      expect(results).toContain(file3);
      expect(results).not.toContain(file4);
      expect(results).not.toContain(file5);
    });

    it('returns empty array when target directory does not exist or is a regular file (preventing ENOTDIR)', () => {
      const nonExistentDir = path.join(tmpDir, 'does-not-exist');
      const results1 = getHtmlFiles(nonExistentDir);
      expect(results1).toEqual([]);

      const regularFile = path.join(tmpDir, 'some-file.html');
      fs.writeFileSync(regularFile, '<html>Hello</html>');
      // Must return empty array and not attempt readdirSync on a regular file (which would throw ENOTDIR)
      const results2 = getHtmlFiles(regularFile);
      expect(results2).toEqual([]);

      // Broken symlink passed as root path
      const brokenRootSymlink = path.join(tmpDir, 'broken-root-link');
      try {
        fs.symlinkSync(path.join(tmpDir, 'non-existent-target'), brokenRootSymlink, 'file');
        const results3 = getHtmlFiles(brokenRootSymlink);
        expect(results3).toEqual([]);
      } catch {
        // Symlink creation skipped if lacking privileges
      }
    });

    it('ignores FIFOs / special non-file entities safely', () => {
      const fifoPath = path.join(tmpDir, 'pipe.html');
      try {
        const { execSync } = require('child_process');
        execSync(`mkfifo "${fifoPath}"`);
      } catch {
        // mkfifo not supported on this platform, skip
        return;
      }

      const results = getHtmlFiles(tmpDir);
      expect(results).not.toContain(fifoPath);
    });

    it('traverses symlinks to directories and handles symlink html files, broken symlinks, and cycles', () => {
      const realDir = path.join(tmpDir, 'real-folder');
      fs.mkdirSync(realDir, { recursive: true });

      const htmlFileInReal = path.join(realDir, 'inside.html');
      fs.writeFileSync(htmlFileInReal, '<html>Real Folder</html>');

      // 1. Symlink pointing to realDir, even if named with .html suffix
      const symlinkDir = path.join(tmpDir, 'symlink-dir.html');
      try {
        fs.symlinkSync(realDir, symlinkDir, 'dir');
      } catch {
        // Skip symlink test if environment lacks symlink privileges
        return;
      }

      // 2. Symlink pointing to file
      const symlinkFile = path.join(tmpDir, 'alias.html');
      fs.symlinkSync(htmlFileInReal, symlinkFile, 'file');

      // 3. Broken symlink
      const brokenSymlink = path.join(tmpDir, 'broken.html');
      fs.symlinkSync(path.join(tmpDir, 'nonexistent.html'), brokenSymlink, 'file');

      // 4. Circular symlink inside realDir pointing to realDir itself
      const cycleSymlink = path.join(realDir, 'cycle');
      fs.symlinkSync(realDir, cycleSymlink, 'dir');

      const results = getHtmlFiles(tmpDir);

      // Must find htmlFileInReal, inside.html via symlinkDir, and alias.html via symlinkFile
      expect(results).toContain(htmlFileInReal);
      expect(results).toContain(path.join(symlinkDir, 'inside.html'));
      expect(results).toContain(symlinkFile);
      expect(results).not.toContain(brokenSymlink);
      expect(results).not.toContain(symlinkDir); // Should NOT treat directory symlink as a file
    });

    it('enforces input Zod schema validation on non-string inputs', () => {
      expect(() => {
        // @ts-expect-error - Testing runtime schema validation with invalid type
        getHtmlFiles(12345);
      }).toThrow();

      expect(() => {
        // @ts-expect-error - Testing runtime schema validation with invalid type
        getHtmlFiles(null);
      }).toThrow();
    });

    it('exposes Zod schemas for input and output validation', () => {
      expect(GetHtmlFilesInputSchema.safeParse('/valid/path').success).toBe(true);
      expect(GetHtmlFilesInputSchema.safeParse(123).success).toBe(false);

      expect(GetHtmlFilesOutputSchema.safeParse(['/path1.html', '/path2.html']).success).toBe(true);
      expect(GetHtmlFilesOutputSchema.safeParse('not-an-array').success).toBe(false);
    });
  });

  describe('resolveDistDir', () => {
    const originalEnv = process.env.DIST_DIR;

    beforeEach(() => {
      delete process.env.DIST_DIR;
    });

    afterEach(() => {
      if (originalEnv !== undefined) {
        process.env.DIST_DIR = originalEnv;
      } else {
        delete process.env.DIST_DIR;
      }
      vi.restoreAllMocks();
    });

    it('returns a string directory path', () => {
      const distDir = resolveDistDir();
      expect(typeof distDir).toBe('string');
      expect(distDir.length).toBeGreaterThan(0);
    });

    it('returns valid directory path when DIST_DIR environment variable is set to existing directory', () => {
      const validDir = path.resolve(ROOT_DIR, 'scripts');
      process.env.DIST_DIR = validDir;

      const result = resolveDistDir();
      expect(result).toBe(validDir);
    });

    it('logs error and calls process.exit(1) when DIST_DIR environment variable points to non-existent directory', () => {
      const invalidDir = path.resolve(ROOT_DIR, 'non-existent-dist-dir-12345');
      process.env.DIST_DIR = invalidDir;

      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const exitSpy = vi
        .spyOn(process, 'exit')
        .mockImplementation((() => {}) as unknown as () => never);

      resolveDistDir();

      expect(consoleSpy).toHaveBeenCalledWith(
        `Error: dist directory "${invalidDir}" specified by DIST_DIR does not exist. Please run "npm run build" first.`
      );
      expect(exitSpy).toHaveBeenCalledWith(1);
    });

    it('resolves root dist or astro/dist or default primary dist when DIST_DIR is not set', () => {
      const rootDist = path.resolve(ROOT_DIR, 'dist');
      const astroDist = path.resolve(ROOT_DIR, 'astro', 'dist');

      const result = resolveDistDir();
      if (fs.existsSync(rootDist) && fs.statSync(rootDist).isDirectory()) {
        expect(result).toBe(rootDist);
      } else if (fs.existsSync(astroDist) && fs.statSync(astroDist).isDirectory()) {
        expect(result).toBe(astroDist);
      } else {
        expect(result).toBe(rootDist);
      }
    });
  });
});
