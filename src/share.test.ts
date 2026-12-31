import { afterEach, describe, expect, it, vi } from 'vitest';
import { nativeShare } from './share';
import { SHARE_URL } from './shareText';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 Instagram';
const ANDROID = 'Mozilla/5.0 (Linux; Android 16) Chrome/143 Mobile [FB_IAB/FB4A]';
const picture = new Blob(['x'], { type: 'image/png' });

function phone(userAgent: string, share?: (d: ShareData) => Promise<void>, canShare = true) {
  const spy = share && vi.fn(share);
  vi.stubGlobal('navigator', { userAgent, platform: '', maxTouchPoints: 5, share: spy, canShare: () => canShare });
  return spy!;
}
const fails = (name: string) => async () => {
  throw Object.assign(new Error('no'), { name });
};

describe('opening the share sheet', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('gives iPhones the message and a real link, never the picture', async () => {
    const share = phone(IPHONE, async () => {});
    expect(await nativeShare('My menu', picture)).toMatchObject({ outcome: 'shared', sent: 'link', error: null });
    expect(share).toHaveBeenCalledWith({ text: 'My menu', url: SHARE_URL });
  });

  it('gives Android the picture, with the link in the text', async () => {
    const share = phone(ANDROID, async () => {});
    expect(await nativeShare('My menu', picture)).toMatchObject({ outcome: 'shared', sent: 'picture' });
    const sent = share.mock.calls[0][0];
    expect(sent.text).toBe(`My menu\n${SHARE_URL}`);
    expect(sent.files).toHaveLength(1);
  });

  it('shares the link when there is no picture, or the browser refuses pictures', async () => {
    const link = { text: 'My menu', url: SHARE_URL };
    let share = phone(ANDROID, async () => {});
    await nativeShare('My menu', null);
    expect(share).toHaveBeenCalledWith(link);
    share = phone(ANDROID, async () => {}, false);
    await nativeShare('My menu', picture);
    expect(share).toHaveBeenCalledWith(link);
  });

  it('tells closing the sheet apart from the browser refusing', async () => {
    phone(IPHONE, fails('AbortError'));
    expect(await nativeShare('My menu', null)).toMatchObject({ outcome: 'cancelled', error: 'AbortError' });
    phone(IPHONE, fails('NotAllowedError'));
    expect(await nativeShare('My menu', null)).toMatchObject({ outcome: 'unsupported', error: 'NotAllowedError' });
    phone(ANDROID);
    expect(await nativeShare('My menu', picture)).toMatchObject({ outcome: 'unsupported', sent: null });
  });
});
