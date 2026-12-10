import { getViteConfig } from 'astro/config';
import { createSharedVitestConfig } from './scripts/lib/vitest-shared.ts';

export default getViteConfig(
  createSharedVitestConfig({
    scope: 'root',
    extraProjects: [
      {
        extends: true,
        test: {
          name: 'retrieval',
          environment: 'node',
          globals: true,
          include: ['knowledge/**/*.{test,spec}.{ts,tsx}'],
          exclude: ['**/node_modules/**', '**/dist/**'],
        },
      },
      {
        extends: true,
        test: {
          name: 'seo',
          environment: 'node',
          globals: true,
          include: ['scripts/seo/**/*.{test,spec}.{ts,tsx}'],
          exclude: ['**/node_modules/**', '**/dist/**'],
        },
      },
      {
        extends: true,
        test: {
          name: 'a11y',
          environment: 'node',
          globals: true,
          include: ['scripts/__tests__/audit-a11y.test.ts'],
          exclude: ['**/node_modules/**', '**/dist/**'],
        },
      },
    ],
  })
);
