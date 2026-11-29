// Shared SVG star geometry and rating normalization helpers.

export const STAR_SVG_PATH =
  'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z';

export const STAR_SVG_VIEWBOX = '0 0 24 24';

export const DEFAULT_STAR_RATING = 5;

export const MAX_STAR_COUNT = 5;

/**
 * Normalizes a star rating value, defaulting missing or non-finite values safely to 5
 * and clamping finite values to [0, 5].
 */
export function normalizeStarRating(rating?: number | null): number {
  if (typeof rating === 'number' && Number.isFinite(rating)) {
    return Math.min(Math.max(rating, 0), MAX_STAR_COUNT);
  }
  return DEFAULT_STAR_RATING;
}

/**
 * Computes the integer number of active (filled) stars out of 5 using standard rounding.
 */
export function getActiveStarCount(rating?: number | null): number {
  return Math.round(normalizeStarRating(rating));
}
