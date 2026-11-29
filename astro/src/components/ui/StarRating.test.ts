import { describe, it, expect, beforeEach } from 'vitest';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import StarRating from './StarRating.astro';
import { STAR_SVG_PATH, normalizeStarRating, getActiveStarCount } from '../../lib/star-rating';

describe('star-rating helpers', () => {
  it('defaults missing, undefined, null, or NaN ratings safely to 5', () => {
    expect(normalizeStarRating()).toBe(5);
    expect(normalizeStarRating(undefined)).toBe(5);
    expect(normalizeStarRating(null)).toBe(5);
    expect(normalizeStarRating(Number.NaN)).toBe(5);
    expect(normalizeStarRating(Number.POSITIVE_INFINITY)).toBe(5);
  });

  it('clamps out-of-bounds ratings to [0, 5] and rounds active star counts accurately', () => {
    expect(normalizeStarRating(-2)).toBe(0);
    expect(normalizeStarRating(7)).toBe(5);
    expect(getActiveStarCount(4.6)).toBe(5);
    expect(getActiveStarCount(4.4)).toBe(4);
    expect(getActiveStarCount(3.5)).toBe(4);
    expect(getActiveStarCount(0)).toBe(0);
  });
});

describe('StarRating.astro container rendering', () => {
  let container: Awaited<ReturnType<typeof AstroContainer.create>>;

  beforeEach(async () => {
    container = await AstroContainer.create();
  });

  it('renders 5 active vector SVG stars and default screen reader text when rating is omitted', async () => {
    const result = await container.renderToString(StarRating);

    expect(result).toContain('<span class="sr-only">5 out of 5 stars</span>');
    const svgMatches = result.match(/<svg\b[^>]*>/g) ?? [];
    expect(svgMatches).toHaveLength(5);
    for (const svgTag of svgMatches) {
      expect(svgTag).toContain('aria-hidden="true"');
      expect(svgTag).toContain('focusable="false"');
      expect(svgTag).toContain('w-4 h-4');
      expect(svgTag).toContain('fill-yellow-400 text-yellow-400');
    }
    expect(result).toContain(`d="${STAR_SVG_PATH}"`);
  });

  it('handles undefined and fractional ratings accurately without runtime errors', async () => {
    const undefinedResult = await container.renderToString(StarRating, {
      props: { rating: undefined },
    });
    expect(undefinedResult).toContain('5 out of 5 stars');

    const fractionalDown = await container.renderToString(StarRating, {
      props: { rating: 4.3 },
    });
    expect(fractionalDown).toContain('4.3 out of 5 stars');
    const activeDown = fractionalDown.match(/fill-yellow-400 text-yellow-400/g) ?? [];
    const inactiveDown =
      fractionalDown.match(/fill-\[var\(--color-border\)\] text-\[var\(--color-border\)\]/g) ?? [];
    expect(activeDown).toHaveLength(4);
    expect(inactiveDown).toHaveLength(1);

    const fractionalUp = await container.renderToString(StarRating, {
      props: { rating: 4.7 },
    });
    expect(fractionalUp).toContain('4.7 out of 5 stars');
    const activeUp = fractionalUp.match(/fill-yellow-400 text-yellow-400/g) ?? [];
    expect(activeUp).toHaveLength(5);
  });

  it('applies configurable size presets, custom colors, classes, and DOM identifiers', async () => {
    const result = await container.renderToString(StarRating, {
      props: {
        rating: 3,
        size: 'lg',
        activeColor: 'fill-[var(--color-accent-gold)] text-[var(--color-accent-gold)]',
        inactiveColor: 'fill-white/25 text-white/25',
        id: 'reviews-stars',
        srId: 'reviews-rating-sr',
        class: 'mb-3',
      },
    });

    expect(result).toContain('id="reviews-stars"');
    expect(result).toContain('class="inline-flex items-center gap-0.5 mb-3"');
    expect(result).toContain(
      '<span class="sr-only" id="reviews-rating-sr">3 out of 5 stars</span>'
    );

    const activeMatches =
      result.match(
        /w-6 h-6 fill-\[var\(--color-accent-gold\)\] text-\[var\(--color-accent-gold\)\]/g
      ) ?? [];
    const inactiveMatches = result.match(/w-6 h-6 fill-white\/25 text-white\/25/g) ?? [];
    expect(activeMatches).toHaveLength(3);
    expect(inactiveMatches).toHaveLength(2);
  });

  it('supports custom srLabel and custom Tailwind size classes', async () => {
    const result = await container.renderToString(StarRating, {
      props: {
        rating: 5,
        size: 'w-5 h-5',
        srLabel: 'Rated 5 out of 5 stars on Google',
      },
    });

    expect(result).toContain('<span class="sr-only">Rated 5 out of 5 stars on Google</span>');
    expect(result).toContain('w-5 h-5');
  });
});
