import { SUPPORT_PHOTO_BYTES, SUPPORT_VIDEO_BYTES, isSupportVideo, supportFileError } from './support-chat.component';

/**
 * 25 Dec 2026 (the owner: «ضيف اوبشن اني اقدر ابعت فيديو في الدعم»): a reply's file is a video by its name (mp4, mov,
 * m4v, webm) up to 50 MB, else a picture up to 5 MB. The server checks the same, this only answers sooner.
 */
describe('support chat: the file of a reply (25 Dec 2026)', () => {
  it('knows a video by its name, whatever the letter case', () => {
    expect(isSupportVideo({ name: 'clip.mp4' })).toBeTrue();
    expect(isSupportVideo({ name: 'IMG_0042.MOV' })).toBeTrue();
    expect(isSupportVideo({ name: 'a.m4v' })).toBeTrue();
    expect(isSupportVideo({ name: 'screen.webm' })).toBeTrue();
    expect(isSupportVideo({ name: 'photo.jpg' })).toBeFalse();
    expect(isSupportVideo({ name: 'movie.avi' })).toBeFalse();
    expect(isSupportVideo({ name: 'mp4' })).toBeFalse();
  });

  it('lets a video of up to 50 MB go and refuses a bigger one', () => {
    expect(supportFileError({ name: 'clip.mp4', size: SUPPORT_VIDEO_BYTES }, 'video')).toBeNull();
    expect(supportFileError({ name: 'clip.mp4', size: SUPPORT_VIDEO_BYTES + 1 }, 'video')).toBe('SUPPORT.videoTooBig');
    // a video of 20 MB is not held to the picture's 5 MB, whichever button it came from
    expect(supportFileError({ name: 'clip.mov', size: 20 * 1024 * 1024 }, 'photo')).toBeNull();
  });

  it('refuses a file that is not a video on the video button', () => {
    expect(supportFileError({ name: 'movie.avi', size: 1000 }, 'video')).toBe('SUPPORT.videoType');
    expect(supportFileError({ name: 'photo.jpg', size: 1000 }, 'video')).toBe('SUPPORT.videoType');
  });

  it('keeps the picture rule: up to 5 MB', () => {
    expect(supportFileError({ name: 'photo.jpg', size: SUPPORT_PHOTO_BYTES }, 'photo')).toBeNull();
    expect(supportFileError({ name: 'photo.jpg', size: SUPPORT_PHOTO_BYTES + 1 }, 'photo')).toBe('SUPPORT.photoTooBig');
  });
});
