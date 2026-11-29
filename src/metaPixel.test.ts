import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The pixel only runs for real visitors on the real site, so stand in for a browser on
 * starchefmia.com with a spy where Meta's fbq would be.
 */
function fakeBrowser(fbq: (...a: unknown[]) => void) {
  const win = { fbq, addEventListener: vi.fn() };
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', { readyState: 'complete' });
  vi.stubGlobal('location', { protocol: 'https:', hostname: 'starchefmia.com' });
  vi.stubGlobal('localStorage', { getItem: () => null });
  vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone)', webdriver: false });
}

describe('Meta pixel game-start event', () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());

  it('sends ViewContent once per page load, however many games are started', async () => {
    const fbq = vi.fn();
    fakeBrowser(fbq);
    const px = await import('./metaPixel');
    px.initMetaPixel();
    px.metaGameStart();
    px.metaGameStart();
    px.metaGameStart();
    const starts = fbq.mock.calls.filter((c) => c[0] === 'track' && c[1] === 'ViewContent');
    expect(starts).toEqual([['track', 'ViewContent', { content_name: 'game_start', content_type: 'game' }]]);
    expect(fbq).toHaveBeenCalledWith('track', 'PageView');
  });

  it('sends nothing in our own testing browsers (?dev=1)', async () => {
    const fbq = vi.fn();
    fakeBrowser(fbq);
    vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'sc.dev' ? '1' : null) });
    const px = await import('./metaPixel');
    px.initMetaPixel();
    px.metaGameStart();
    expect(fbq).not.toHaveBeenCalled();
  });
});
