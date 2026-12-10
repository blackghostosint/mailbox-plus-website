import { getViteConfig } from 'astro/config';
import { createSharedVitestConfig } from '../scripts/lib/vitest-shared.ts';

export default getViteConfig(createSharedVitestConfig({ scope: 'astro' }));
