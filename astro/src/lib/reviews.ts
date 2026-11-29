// Shared client-side Google reviews loader and card builder.
import { apiFetch } from './api-client';
import { ReviewsSuccessSchema, type ReviewsSuccess, type ReviewDto } from './contracts';
import { compareDatesDesc } from '../utils/dateUtils';
import { announcePolite } from './announcer';
import {
  getActiveStarCount,
  MAX_STAR_COUNT,
  normalizeStarRating,
  STAR_SVG_PATH,
  STAR_SVG_VIEWBOX,
} from './star-rating';

export type ReviewItem = ReviewDto;
export type ReviewsApiData = ReviewsSuccess;

let cachedReviewsPromise: Promise<ReviewsSuccess> | null = null;
let cachedFetchRef: typeof fetch | undefined;

export function resetReviewsCache(): void {
  cachedReviewsPromise = null;
  cachedFetchRef = undefined;
}

export async function fetchReviews(): Promise<ReviewsSuccess> {
  const data = await apiFetch<unknown>('/api/reviews');
  return ReviewsSuccessSchema.parse(data);
}

function getSessionReviews(): Promise<ReviewsSuccess> {
  const currentFetch = typeof fetch !== 'undefined' ? fetch : undefined;
  if (cachedReviewsPromise && cachedFetchRef === currentFetch) {
    return cachedReviewsPromise;
  }
  cachedFetchRef = currentFetch;
  cachedReviewsPromise = fetchReviews().catch((err: unknown) => {
    cachedReviewsPromise = null;
    throw err;
  });
  return cachedReviewsPromise;
}

export function buildReviewCard(r: ReviewItem): HTMLElement {
  const article = document.createElement('article');
  article.className =
    'bg-white rounded-2xl shadow-sm border border-[var(--color-border)] p-6 flex flex-col';

  // Stars
  const normalizedRating = normalizeStarRating(r.rating);
  const activeStars = getActiveStarCount(normalizedRating);
  const stars = document.createElement('div');
  stars.className = 'flex gap-0.5 mb-3';
  const srLabel = document.createElement('span');
  srLabel.className = 'sr-only';
  srLabel.textContent = `${normalizedRating} out of ${MAX_STAR_COUNT} stars`;
  stars.appendChild(srLabel);

  for (let i = 0; i < MAX_STAR_COUNT; i++) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute(
      'class',
      `w-4 h-4 ${i < activeStars ? 'fill-yellow-400 text-yellow-400' : 'fill-[var(--color-border)] text-[var(--color-border)]'}`
    );
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('viewBox', STAR_SVG_VIEWBOX);
    svg.setAttribute('fill', 'currentColor');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', STAR_SVG_PATH);
    svg.appendChild(p);
    stars.appendChild(svg);
  }
  article.appendChild(stars);

  // Quote
  const blockquote = document.createElement('blockquote');
  blockquote.className = 'text-[var(--color-text-primary)] leading-relaxed flex-1';
  const quote = document.createElement('p');
  quote.className = 'line-clamp-5';
  quote.textContent = `“${r.text || ''}”`;
  blockquote.appendChild(quote);
  article.appendChild(blockquote);

  // Footer / author
  const footer = document.createElement('footer');
  footer.className = 'mt-4 pt-4 border-t border-[var(--color-border)]';
  const isSafeUri = Boolean(r.authorUri && /^https?:\/\//i.test(r.authorUri.trim()));
  if (isSafeUri && r.authorUri) {
    const a = document.createElement('a');
    a.href = r.authorUri;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.className = 'text-sm font-semibold text-[var(--color-accent-warm)] hover:underline';
    a.textContent = r.author || 'Google User';
    const sr = document.createElement('span');
    sr.className = 'sr-only';
    sr.textContent = ' (opens in a new tab)';
    a.appendChild(sr);
    footer.appendChild(a);
  } else {
    const author = document.createElement('p');
    author.className = 'text-sm font-semibold text-[var(--color-accent-warm)]';
    author.textContent = r.author || 'Google User';
    footer.appendChild(author);
  }
  if (r.relativeTime) {
    const when = document.createElement('p');
    when.className = 'text-xs text-[var(--color-text-secondary)] mt-0.5';
    when.textContent = r.relativeTime;
    footer.appendChild(when);
  }
  article.appendChild(footer);
  return article;
}

export async function initReviewSection(): Promise<void> {
  const hasReviewTargets = Boolean(
    document.getElementById('reviews-count') ||
    document.getElementById('reviews-rating') ||
    document.getElementById('reviews-rating-sr') ||
    document.getElementById('hero-reviews-count') ||
    document.getElementById('hero-reviews-rating') ||
    document.getElementById('hero-reviews-rating-sr') ||
    document.getElementById('reviews-list')
  );
  if (!hasReviewTargets) return;

  try {
    const res = await getSessionReviews();
    const data = res?.data;
    if (!data || !Array.isArray(data.reviews) || data.reviews.length === 0) return;

    const countEl = document.getElementById('reviews-count');
    const ratingEl = document.getElementById('reviews-rating');
    const ratingSrEl = document.getElementById('reviews-rating-sr');
    const heroCountEl = document.getElementById('hero-reviews-count');
    const heroRatingEl = document.getElementById('hero-reviews-rating');
    const heroRatingSrEl = document.getElementById('hero-reviews-rating-sr');

    if (typeof data.userRatingCount === 'number') {
      const countText = String(data.userRatingCount);
      if (countEl) countEl.textContent = countText;
      if (heroCountEl) heroCountEl.textContent = countText;
    }
    if (typeof data.rating === 'number') {
      const ratingText = String(data.rating);
      const srText = `${data.rating} out of 5 stars`;
      if (ratingEl) ratingEl.textContent = ratingText;
      if (heroRatingEl) heroRatingEl.textContent = ratingText;
      if (ratingSrEl) ratingSrEl.textContent = srText;
      if (heroRatingSrEl) heroRatingSrEl.textContent = srText;
    }

    const listEl = document.getElementById('reviews-list');
    if (!listEl) return;

    const newest = data.reviews
      .slice()
      .sort((a, b) => compareDatesDesc(a.publishTime, b.publishTime))
      .slice(0, 3);

    if (!newest.length) return;
    listEl.replaceChildren(...newest.map((r) => buildReviewCard(r)));
    announcePolite('Updated customer reviews loaded');
  } catch (err: unknown) {
    console.warn('Reviews refresh failed, displaying static reviews', err);
  }
}
