import { describe, it, expect, beforeEach } from 'vitest';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import SocialShareBar from './SocialShareBar.astro';
import { COPY_ICON_PATHS, SOCIAL_PLATFORM_ICON_PATHS } from '../../lib/social-share';

describe('SocialShareBar.astro container rendering', () => {
  let container: Awaited<ReturnType<typeof AstroContainer.create>>;

  beforeEach(async () => {
    container = await AstroContainer.create();
  });

  it('renders the 6-platform grid via OutboundLink and standalone copy buttons with direct data-copy attributes', async () => {
    const captionText = 'Concord Twp wants an Amazon returns counter! #AmazonCounterMailboxPlus';
    const result = await container.renderToString(SocialShareBar, {
      props: {
        shareUrl: 'https://mailboxplusohio.com/amazon-counter/',
        captionText,
        xText: 'Hey @amazon #AmazonCounterMailboxPlus',
        nextdoorBody: 'Concord Twp wants an Amazon returns counter!',
        nextdoorHashtag: 'AmazonCounterMailboxPlus',
        copyIds: { link: 'copy-link-btn', caption: 'copy-caption-btn' },
      },
    });

    expect(result).toContain('class="grid grid-cols-2 sm:grid-cols-3 gap-2.5 mb-4"');
    expect(result).toContain('class="flex flex-wrap justify-center gap-3"');

    // OutboundLink renders external links with target="_blank", rel="noopener noreferrer", and sr-only new-tab span
    const outboundMatches = result.match(/<a\b[^>]*class="share-btn\b[^"]*"[^>]*>/g) ?? [];
    expect(outboundMatches).toHaveLength(4);
    for (const anchorTag of outboundMatches) {
      expect(anchorTag).toContain('target="_blank"');
      expect(anchorTag).toContain('rel="noopener noreferrer"');
      expect(anchorTag).not.toContain('data-share-method=');
      expect(anchorTag).toContain('hover:shadow-md hover:-translate-y-0.5');
    }
    expect(result).toContain('<span class="sr-only">(opens in a new tab)</span>');

    // Verify all 6 platform icons and both copy icons are present
    expect(result).toContain(`d="${SOCIAL_PLATFORM_ICON_PATHS.x}"`);
    expect(result).toContain(`d="${SOCIAL_PLATFORM_ICON_PATHS.facebook}"`);
    expect(result).toContain(`d="${SOCIAL_PLATFORM_ICON_PATHS.instagram}"`);
    expect(result).toContain(`d="${SOCIAL_PLATFORM_ICON_PATHS.tiktok}"`);
    expect(result).toContain(`d="${SOCIAL_PLATFORM_ICON_PATHS.linkedin}"`);
    expect(result).toContain(`d="${SOCIAL_PLATFORM_ICON_PATHS.nextdoor}"`);
    expect(result).toContain(`d="${COPY_ICON_PATHS.link}"`);
    expect(result).toContain(`d="${COPY_ICON_PATHS.caption}"`);

    // Copy link comes before copy caption in Hero placement
    const linkIdx = result.indexOf('id="copy-link-btn"');
    const captionIdx = result.indexOf('id="copy-caption-btn"');
    expect(linkIdx).toBeGreaterThan(-1);
    expect(captionIdx).toBeGreaterThan(linkIdx);

    // Every copy-caption button (Instagram, TikTok, and #copy-caption-btn) carries data-copy directly
    const dataCopyMatches =
      result.match(
        /data-copy="Concord Twp wants an Amazon returns counter! #AmazonCounterMailboxPlus"/g
      ) ?? [];
    expect(dataCopyMatches).toHaveLength(3);
  });

  it('renders platform-only grid without bottom margin or copy row when copyActions is empty', async () => {
    const result = await container.renderToString(SocialShareBar, {
      props: {
        shareUrl: 'https://mailboxplusohio.com/amazon-counter/',
        captionText: 'Share caption',
        copyActions: [],
      },
    });

    expect(result).toContain('class="grid grid-cols-2 sm:grid-cols-3 gap-2.5"');
    expect(result).not.toContain('mb-4');
    expect(result).not.toContain('Copy link');
  });

  it('renders reversed inline copy-only buttons without hover elevation or outer wrapper for Step 2', async () => {
    const result = await container.renderToString(SocialShareBar, {
      props: {
        platforms: [],
        layout: 'inline',
        captionText: 'Step 2 caption text',
        copyActions: ['caption', 'link'],
        copyIds: { caption: 'copy-caption-btn-2', link: 'copy-link-btn-2' },
        hoverClass: '',
      },
    });

    expect(result).not.toContain('<div');
    const captionIdx = result.indexOf('id="copy-caption-btn-2"');
    const linkIdx = result.indexOf('id="copy-link-btn-2"');
    expect(captionIdx).toBeGreaterThan(-1);
    expect(linkIdx).toBeGreaterThan(captionIdx);

    expect(result).toContain('data-copy="Step 2 caption text"');
    expect(result).not.toContain('hover:shadow-md');
    expect(result).not.toContain('hover:-translate-y-0.5');
    expect(result).not.toContain('shadow-sm');
    expect(result).toContain('ml-2');
  });

  it('renders the 5-button flex strip variant with data-share-method, custom labels, and outlined copy-link button', async () => {
    const shareUrl =
      'https://mailboxplusohio.com/amazon-counter/?utm_source=share&utm_medium=social&utm_campaign=amazon-counter';
    const captionText = 'Bring the Amazon Returns Counter to Concord Township!';

    const result = await container.renderToString(SocialShareBar, {
      props: {
        shareUrl,
        captionText,
        platforms: ['facebook', 'x', 'nextdoor', 'instagram'],
        layout: 'flex',
        platformLabels: {
          facebook: 'Share on Facebook',
          x: 'Share on X',
          nextdoor: 'Share on Nextdoor',
          instagram: 'Copy caption',
        },
        copyPlatformClass: 'copy-caption-btn',
        includeShareMethod: true,
        copyActions: ['link'],
        copyLinkVariant: 'outline',
      },
    });

    expect(result).toContain('class="flex flex-wrap justify-center gap-2.5 mb-4"');
    expect(result).toContain('data-share-method="facebook"');
    expect(result).toContain('data-share-method="x"');
    expect(result).toContain('data-share-method="nextdoor"');
    expect(result).toContain('<span>Share on Facebook</span>');
    expect(result).toContain('<span>Share on X</span>');
    expect(result).toContain('<span>Share on Nextdoor</span>');
    expect(result).toContain('<span>Copy caption</span>');
    expect(result).toContain('<span>Copy link</span>');
    expect(result).toContain(
      'copy-caption-btn group flex items-center justify-center gap-2 px-4 py-2.5 bg-instagram-gradient'
    );
    expect(result).toContain(
      'copy-link-btn inline-flex items-center gap-2 px-4 py-2.5 border-2 border-[var(--color-primary)]'
    );
    expect(result).toContain(`data-copy="${captionText}"`);
  });

  it('applies default copy-link-btn and copy-caption-btn marker classes when copyIds are omitted', async () => {
    const result = await container.renderToString(SocialShareBar, {
      props: {
        platforms: ['x'],
        shareUrls: { x: 'https://twitter.com/intent/tweet?url=https%3A%2F%2Fexample.com' },
        copyLabels: { link: 'Copy page URL', caption: 'Copy post text' },
      },
    });

    expect(result).toContain('copy-link-btn inline-flex');
    expect(result).toContain('copy-caption-btn inline-flex');
    expect(result).toContain('<span>Copy page URL</span>');
    expect(result).toContain('<span>Copy post text</span>');
    expect(result).toMatch(/<button type="button" data-copy(?:="")? class="copy-caption-btn\b/);
  });
});
