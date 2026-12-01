// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  bindSocialShareCopyHandlers,
  buildSocialShareUrls,
  COPY_ICON_PATHS,
  DEFAULT_SOCIAL_PLATFORMS,
  SOCIAL_PLATFORM_ICON_PATHS,
  SOCIAL_PLATFORM_METADATA,
  SOCIAL_SHARE_SVG_VIEWBOX,
} from '../social-share';
import * as analytics from '../analytics';
import * as announcer from '../announcer';
import * as clipboard from '../clipboard';

describe('social-share metadata and URL builders', () => {
  it('exports pure metadata and inline SVG paths for all 6 platforms and both copy icons', () => {
    expect(SOCIAL_SHARE_SVG_VIEWBOX).toBe('0 0 24 24');
    expect(DEFAULT_SOCIAL_PLATFORMS).toEqual([
      'x',
      'facebook',
      'instagram',
      'tiktok',
      'linkedin',
      'nextdoor',
    ]);

    for (const platform of DEFAULT_SOCIAL_PLATFORMS) {
      const meta = SOCIAL_PLATFORM_METADATA[platform];
      expect(meta.id).toBe(platform);
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.bgClass.length).toBeGreaterThan(0);
      expect(meta.svgPath).toBe(SOCIAL_PLATFORM_ICON_PATHS[platform]);
      expect(meta.svgPath.startsWith('M')).toBe(true);
    }

    expect(SOCIAL_PLATFORM_METADATA.x.kind).toBe('external');
    expect(SOCIAL_PLATFORM_METADATA.facebook.kind).toBe('external');
    expect(SOCIAL_PLATFORM_METADATA.linkedin.kind).toBe('external');
    expect(SOCIAL_PLATFORM_METADATA.nextdoor.kind).toBe('external');
    expect(SOCIAL_PLATFORM_METADATA.instagram.kind).toBe('copy');
    expect(SOCIAL_PLATFORM_METADATA.tiktok.kind).toBe('copy');

    expect(COPY_ICON_PATHS.link.startsWith('M')).toBe(true);
    expect(COPY_ICON_PATHS.caption.startsWith('M')).toBe(true);
  });

  it('builds encoded share URLs with platform-specific text and hashtag overrides', () => {
    const pageUrl = 'https://mailboxplusohio.com/amazon-counter/';
    const xText = 'Hey @amazon — Concord Twp needs a counter! #AmazonCounterMailboxPlus';
    const nextdoorBody = 'Concord Twp — tired of driving 20 minutes to return an Amazon box?';

    const urls = buildSocialShareUrls({
      url: pageUrl,
      xText,
      nextdoorBody,
      nextdoorHashtag: '#AmazonCounterMailboxPlus',
    });

    const encodedUrl = encodeURIComponent(pageUrl);
    expect(urls.x).toBe(
      `https://twitter.com/intent/tweet?text=${encodeURIComponent(xText)}&url=${encodedUrl}`
    );
    expect(urls.facebook).toBe(`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`);
    expect(urls.linkedin).toBe(`https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`);
    expect(urls.nextdoor).toBe(
      `https://nextdoor.com/sharekit/?source=mailboxplus&body=${encodedUrl}%0A%0A${encodeURIComponent(nextdoorBody)}&hash_tag=AmazonCounterMailboxPlus`
    );
  });

  it('falls back to shared text for X and Nextdoor and handles UTM query parameters without hashtag', () => {
    const targetUrl =
      'https://mailboxplusohio.com/tailgate-giveaway/?utm_source=share&utm_medium=social&utm_campaign=tailgate-giveaway';
    const caption = 'Win a Cleveland Browns tailgate set ($360 value):';

    const urls = buildSocialShareUrls({
      url: targetUrl,
      text: caption,
    });

    const encodedUrl = encodeURIComponent(targetUrl);
    expect(urls.facebook).toBe(`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`);
    expect(urls.x).toBe(
      `https://twitter.com/intent/tweet?text=${encodeURIComponent(caption)}&url=${encodedUrl}`
    );
    expect(urls.nextdoor).toBe(
      `https://nextdoor.com/sharekit/?source=mailboxplus&body=${encodedUrl}%0A%0A${encodeURIComponent(caption)}`
    );
  });

  it('handles bare URLs when text and hashtag options are omitted', () => {
    const pageUrl = 'https://mailboxplusohio.com/services/';
    const encodedUrl = encodeURIComponent(pageUrl);
    const urls = buildSocialShareUrls({ url: pageUrl });

    expect(urls.x).toBe(`https://twitter.com/intent/tweet?url=${encodedUrl}`);
    expect(urls.nextdoor).toBe(
      `https://nextdoor.com/sharekit/?source=mailboxplus&body=${encodedUrl}`
    );
  });
});

describe('bindSocialShareCopyHandlers', () => {
  let writeTextMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.restoreAllMocks();
    writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
      writable: true,
    });
    document.body.innerHTML = `
      <div class="sr-only" aria-hidden="false">
        <div id="live-announcer-polite" role="status" aria-live="polite" aria-atomic="true"></div>
      </div>
    `;
    announcer.resetAnnouncer();
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('copies URLs and data-copy captions, shows aria-hidden toast, announces Copied!, and sends zero analytics when unconfigured', async () => {
    const trackSpy = vi.spyOn(analytics, 'trackEvent');
    const copySpy = vi.spyOn(clipboard, 'copyToClipboard');
    const announceSpy = vi.spyOn(announcer, 'announcePolite');

    document.body.insertAdjacentHTML(
      'beforeend',
      `
        <a class="share-btn" href="https://twitter.com/intent/tweet">X</a>
        <button type="button" class="share-copy-btn" data-copy="Platform caption">Instagram</button>
        <button type="button" id="copy-link-btn">Copy link</button>
        <button type="button" id="copy-caption-btn" data-copy="Standalone caption">Copy caption</button>
        <button type="button" id="copy-caption-btn-empty" data-copy="">Empty caption</button>
      `
    );

    const cleanup = bindSocialShareCopyHandlers({
      getShareUrl: () => 'https://mailboxplusohio.com/amazon-counter/',
    });

    document.getElementById('copy-link-btn')!.click();
    await Promise.resolve();

    expect(copySpy).toHaveBeenCalledWith('https://mailboxplusohio.com/amazon-counter/');
    expect(writeTextMock).toHaveBeenCalledWith('https://mailboxplusohio.com/amazon-counter/');
    expect(announceSpy).toHaveBeenCalledWith('Copied!');
    const toast = document.querySelector('.copy-toast');
    expect(toast).not.toBeNull();
    expect(toast?.getAttribute('aria-hidden')).toBe('true');
    expect(toast?.textContent).toBe('Copied!');

    document.querySelector<HTMLButtonElement>('.share-copy-btn')!.click();
    await Promise.resolve();
    expect(copySpy).toHaveBeenCalledWith('Platform caption');

    document.getElementById('copy-caption-btn')!.click();
    await Promise.resolve();
    expect(copySpy).toHaveBeenCalledWith('Standalone caption');

    // Empty data-copy is ignored safely
    copySpy.mockClear();
    document.getElementById('copy-caption-btn-empty')!.click();
    expect(copySpy).not.toHaveBeenCalled();

    expect(trackSpy).not.toHaveBeenCalled();

    // Cleanup detaches all listeners
    cleanup();
    copySpy.mockClear();
    document.getElementById('copy-link-btn')!.click();
    document.getElementById('copy-caption-btn')!.click();
    document.querySelector<HTMLButtonElement>('.share-copy-btn')!.click();
    expect(copySpy).not.toHaveBeenCalled();
  });

  it('dispatches share, copy_link, and copy_caption analytics events when analytics config is provided and cleans up listeners', async () => {
    const trackSpy = vi.spyOn(analytics, 'trackEvent');
    const copySpy = vi.spyOn(clipboard, 'copyToClipboard');

    const container = document.createElement('div');
    container.innerHTML = `
      <a class="share-btn" data-share-method="facebook" href="#fb">Share on Facebook</a>
      <a class="share-btn" data-share-method="" href="#unknown">Unknown</a>
      <button type="button" class="copy-caption-btn" data-copy="Giveaway caption">Copy caption</button>
      <button type="button" class="copy-link-btn">Copy link</button>
    `;
    document.body.appendChild(container);

    const cleanup = bindSocialShareCopyHandlers({
      root: container,
      analytics: {
        contentType: 'giveaway',
        itemId: 'tailgate-giveaway',
      },
    });

    const shareBtns = container.querySelectorAll<HTMLAnchorElement>('.share-btn');
    shareBtns[0].addEventListener('click', (e) => e.preventDefault());
    shareBtns[1].addEventListener('click', (e) => e.preventDefault());

    shareBtns[0].click();
    expect(trackSpy).toHaveBeenCalledWith('share', {
      method: 'facebook',
      content_type: 'giveaway',
      item_id: 'tailgate-giveaway',
    });

    shareBtns[1].click();
    expect(trackSpy).toHaveBeenCalledWith('share', {
      method: 'unknown',
      content_type: 'giveaway',
      item_id: 'tailgate-giveaway',
    });

    container.querySelector<HTMLButtonElement>('.copy-link-btn')!.click();
    await Promise.resolve();
    expect(trackSpy).toHaveBeenCalledWith('share', {
      method: 'copy_link',
      content_type: 'giveaway',
      item_id: 'tailgate-giveaway',
    });
    expect(copySpy).toHaveBeenCalledWith(window.location.href);

    container.querySelector<HTMLButtonElement>('.copy-caption-btn')!.click();
    await Promise.resolve();
    expect(trackSpy).toHaveBeenCalledWith('share', {
      method: 'copy_caption',
      content_type: 'giveaway',
      item_id: 'tailgate-giveaway',
    });
    expect(copySpy).toHaveBeenCalledWith('Giveaway caption');

    // Cleanup removes share + copy listeners
    cleanup();
    trackSpy.mockClear();
    copySpy.mockClear();
    shareBtns[0].click();
    container.querySelector<HTMLButtonElement>('.copy-link-btn')!.click();
    container.querySelector<HTMLButtonElement>('.copy-caption-btn')!.click();
    expect(trackSpy).not.toHaveBeenCalled();
    expect(copySpy).not.toHaveBeenCalled();
  });

  it('handles empty getShareUrl and SSR missing document gracefully', () => {
    const copySpy = vi.spyOn(clipboard, 'copyToClipboard');
    const container = document.createElement('div');
    container.innerHTML = `<button type="button" class="copy-link-btn">Copy link</button>`;

    const cleanup = bindSocialShareCopyHandlers({
      root: container,
      getShareUrl: () => '',
    });
    container.querySelector<HTMLButtonElement>('.copy-link-btn')!.click();
    expect(copySpy).not.toHaveBeenCalled();
    cleanup();

    const originalDoc = globalThis.document;
    // @ts-expect-error simulating SSR environment without document
    delete globalThis.document;
    try {
      const ssrCleanup = bindSocialShareCopyHandlers();
      expect(typeof ssrCleanup).toBe('function');
      expect(() => ssrCleanup()).not.toThrow();
    } finally {
      globalThis.document = originalDoc;
    }
  });
});
