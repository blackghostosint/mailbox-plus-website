// @vitest-environment happy-dom
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('shipping-partners.astro semantic list accessibility (WCAG 1.3.1)', () => {
  const pagePath = path.resolve(__dirname, '../pages/shipping-partners.astro');
  const distPagePath = path.resolve(__dirname, '../../../dist/shipping-partners/index.html');

  function getRenderedDocument(): HTMLElement {
    const source = fs.readFileSync(pagePath, 'utf-8');
    // Strip Astro frontmatter block and JSX comments before parsing HTML markup.
    const markup = source.replace(/^---[\s\S]*?---\s*/, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
    const container = document.createElement('div');
    container.innerHTML = markup;
    return container;
  }

  function assertCarrierLists(root: ParentNode) {
    const sections = Array.from(root.querySelectorAll('section'));

    expect(sections).toHaveLength(4);

    const expectedHeadings = [
      'FedEx Shipping',
      'UPS Shipping',
      'USPS Postal Services',
      'DHL Express',
    ];

    sections.forEach((section, index) => {
      const heading = section.querySelector('h2');
      expect(heading?.textContent?.trim()).toBe(expectedHeadings[index]);

      const lists = Array.from(section.querySelectorAll('ul'));
      expect(lists).toHaveLength(1);

      const list = lists[0];
      expect(list.getAttribute('role')).toBe('list');
      expect(list.classList.contains('space-y-3')).toBe(true);

      const items = Array.from(list.querySelectorAll(':scope > li'));
      expect(items).toHaveLength(3);

      items.forEach((item) => {
        const dot = item.querySelector('.rounded-full');
        expect(dot).not.toBeNull();
        expect(dot?.getAttribute('aria-hidden')).toBe('true');

        const label = item.querySelector('span');
        expect(label?.textContent?.trim().length).toBeGreaterThan(0);
      });
    });
  }

  it('renders a semantic ul[role="list"] with three li items in every carrier section', () => {
    const root = getRenderedDocument();
    assertCarrierLists(root);
  });

  it('does not use generic div.space-y-3 containers for carrier service lists', () => {
    const root = getRenderedDocument();
    const divLists = root.querySelectorAll('section div.space-y-3');
    expect(divLists).toHaveLength(0);
  });

  it('verifies rendered dist HTML carrier lists when dist exists', () => {
    if (fs.existsSync(distPagePath)) {
      const html = fs.readFileSync(distPagePath, 'utf-8');
      const container = document.createElement('div');
      container.innerHTML = html;
      const main = container.querySelector('main') ?? container;
      assertCarrierLists(main);
      expect(main.querySelectorAll('section div.space-y-3')).toHaveLength(0);
    }
  });
});
