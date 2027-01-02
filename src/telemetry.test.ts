import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** One browser: storage outlives each open(), as it does between page loads. */
let disk: Map<string, string>;
let address: string;
let replaced: string[];
let sent: { url: string; p: Record<string, any> }[];

async function open(url: string, opts: { referrer?: string; nav?: string } = {}) {
  vi.resetModules();
  address = url;
  replaced = [];
  sent = [];
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => disk.get(k) ?? null,
    setItem: (k: string, v: string) => void disk.set(k, v),
    removeItem: (k: string) => void disk.delete(k),
  });
  vi.stubGlobal('location', {
    get href() { return address; },
    get search() { return new URL(address).search; },
    protocol: 'https:',
    hostname: 'starchefmia.com',
  });
  vi.stubGlobal('history', {
    state: null,
    replaceState: (_s: unknown, _t: string, to: string) => {
      address = new URL(to, address).href;
      replaced.push(address);
    },
  });
  vi.stubGlobal('window', { setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), addEventListener: vi.fn() });
  vi.stubGlobal('document', { referrer: opts.referrer ?? '', visibilityState: 'visible', addEventListener: vi.fn() });
  vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone)', webdriver: false, maxTouchPoints: 5 });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('screen', { width: 390, height: 844 });
  vi.stubGlobal('performance', { getEntriesByType: () => [{ type: opts.nav ?? 'navigate' }] });
  vi.stubGlobal('fetch', async (u: string, init: { body: string }) => void sent.push({ url: u, p: JSON.parse(init.body).p }));
  const t = await import('./telemetry');
  t.initTelemetry();
  vi.advanceTimersByTime(1100);
  return t;
}
const arrival = () => sent.find((x) => x.url.endsWith('sc_log_load'))!.p;
const lastGame = () => sent.filter((x) => x.url.endsWith('sc_log_game')).at(-1)!.p;
const minutes = (n: number) => vi.advanceTimersByTime(n * 60_000);

const AD = 'https://starchefmia.com/?s=meta_play&utm_campaign=play&fbclid=ABC#leaderboard';
const FB = 'https://m.facebook.com/';

describe('link tags in the address bar', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-24T12:00:00Z'), toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    disk = new Map();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('records the ad, then removes only our own tags', async () => {
    const t = await open(AD, { referrer: FB });
    expect(address).toBe('https://starchefmia.com/?fbclid=ABC#leaderboard');
    expect(arrival().meta).toMatchObject({ src: 'meta_play', utm_campaign: 'play' });
    t.trackGameStart(1);
    vi.advanceTimersByTime(500);
    expect(lastGame().meta.src).toBe('meta_play');
  });

  it('leaves an untagged address alone', async () => {
    await open('https://starchefmia.com/?dev=0');
    expect(replaced).toEqual([]);
  });

  it('keeps the ad as the source when the page is reloaded mid-visit', async () => {
    await open(AD, { referrer: FB });
    const first = arrival().visit_id;
    minutes(5);
    const t = await open(address, { referrer: FB, nav: 'reload' });
    t.trackGameStart(2);
    vi.advanceTimersByTime(500);
    expect(lastGame()).toMatchObject({ visit_id: first, referrer: FB, meta: { src: 'meta_play', utm_campaign: 'play' } });
  });

  it('keeps the source of a visit that was already open when this version arrived', async () => {
    disk.set('sc.visit.v1', JSON.stringify({ id: 'old', ts: Date.now(), games: 1, src: 'meta_play' }));
    const t = await open('https://starchefmia.com/');
    t.trackGameStart(3);
    vi.advanceTimersByTime(500);
    expect(lastGame()).toMatchObject({ visit_id: 'old', meta: { src: 'meta_play' } });
  });

  it('counts a copied link as direct on the friend\'s phone', async () => {
    await open(AD, { referrer: FB });
    const copied = address;
    disk = new Map();
    await open(copied);
    expect(arrival().meta.src).toBeUndefined();
    expect(arrival().referrer).toBeNull();
  });

  it('counts an old tab reopened later as direct, not the ad or Facebook', async () => {
    await open(AD, { referrer: FB });
    minutes(60 * 24);
    await open(address, { referrer: FB, nav: 'reload' });
    expect(arrival().meta.src).toBeUndefined();
    expect(arrival().referrer).toBeNull();
  });

  it('counts a tab left open as a return, without relabelling the earlier game', async () => {
    const t = await open(AD, { referrer: FB });
    t.trackGameStart(4);
    vi.advanceTimersByTime(500);
    const first = lastGame().visit_id;
    minutes(60);
    t.trackGameEnd(400, 5000);
    vi.advanceTimersByTime(500);
    expect(lastGame()).toMatchObject({ visit_id: first, referrer: FB, meta: { src: 'meta_play' } });
    t.trackGameStart(5);
    vi.advanceTimersByTime(500);
    expect(lastGame().visit_id).not.toBe(first);
    expect(lastGame().referrer).toBeNull();
    expect(lastGame().meta.src).toBeUndefined();
  });

  it('records a share tap at once, even if the sheet never reports back', async () => {
    const t = await open(AD, { referrer: FB });
    t.trackGameStart(1);
    vi.advanceTimersByTime(500);
    const before = sent.length;
    t.trackShareTap();
    expect(sent.length).toBe(before + 1); // no waiting: timers can stop while the sheet is open
    expect(lastGame()).toMatchObject({ shared: true, share_result: null, meta: { share_tapped: true } });
    t.trackShare('shared');
    vi.advanceTimersByTime(500);
    expect(lastGame()).toMatchObject({ shared: true, share_result: 'shared', meta: { share_tapped: true } });
  });

  it('keeps a completed share when the sheet is opened again and closed', async () => {
    const t = await open(AD, { referrer: FB });
    t.trackGameStart(6);
    t.trackGameEnd(476, 5000);
    t.trackShare('cancelled');
    vi.advanceTimersByTime(500);
    expect(lastGame()).toMatchObject({ shared: true, share_result: 'cancelled' });
    t.trackShare('copied');
    t.trackShare('cancelled');
    vi.advanceTimersByTime(500);
    expect(lastGame()).toMatchObject({ share_result: 'copied', meta: { share_copied: true, share_cancelled: true } });
  });

  it('still credits a second click on the ad, and a search visit', async () => {
    await open(AD, { referrer: FB });
    minutes(60);
    await open(AD, { referrer: FB });
    expect(arrival().meta.src).toBe('meta_play');
    minutes(60);
    await open('https://starchefmia.com/', { referrer: 'https://www.google.com/' });
    expect(arrival().referrer).toBe('https://www.google.com/');
    expect(arrival().meta.src).toBeUndefined();
  });
});
