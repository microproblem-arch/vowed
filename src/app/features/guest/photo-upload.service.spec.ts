import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import type { GuestProblem, GuestResult } from './guest-api';
import { GuestSessionService } from './guest-session.service';
import { PhotoProcessor, UnreadablePhotoError } from './photo-processor.service';
import { NewPhoto, PhotoUploadService } from './photo-upload.service';

const DONE: GuestResult = { ok: true, value: undefined };
const failure = (problem: GuestProblem): GuestResult => ({ ok: false, problem });
const FRAME = { bride: 'Sofea', groom: 'Irfan', city: 'Ipoh', date: new Date(2027, 0, 9) };
const PHOTO: NewPhoto = {
  file: new Blob(['raw']),
  source: 'camera',
  filter: 'cinema',
  frame: FRAME,
};
const FILES = { image: new Blob(['image']), thumbnail: new Blob(['tn']) };
const ALL_RETRIES_MS = 22_000;

describe('PhotoUploadService', () => {
  const event = signal({ slug: 'first' });
  const uploadPhoto = vi.fn<GuestSessionService['uploadPhoto']>();
  const process = vi.fn<PhotoProcessor['process']>();
  let uploads: PhotoUploadService;

  beforeEach(() => {
    vi.useFakeTimers();
    event.set({ slug: 'first' });
    uploadPhoto.mockReset().mockResolvedValue(DONE);
    process.mockReset().mockResolvedValue(FILES);
    TestBed.configureTestingModule({
      providers: [
        { provide: GuestSessionService, useValue: { event, uploadPhoto } },
        { provide: PhotoProcessor, useValue: { process } },
      ],
    });
    uploads = TestBed.inject(PhotoUploadService);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const settle = (milliseconds = 0) => vi.advanceTimersByTimeAsync(milliseconds);
  const states = () => uploads.current().map((upload) => upload.state);
  const isLeavingQuestioned = () => {
    const leaving = new Event('beforeunload', { cancelable: true });
    dispatchEvent(leaving);
    return leaving.defaultPrevented;
  };

  it('sends photos one at a time with their style and frame, and reports progress', async () => {
    let finishFirst: (result: GuestResult) => void = () => undefined;
    uploadPhoto.mockImplementationOnce((_slug, _photo, onProgress) => {
      onProgress(0.5);
      return new Promise((resolve) => (finishFirst = resolve));
    });
    uploads.add([PHOTO, PHOTO]);
    await settle();

    expect(process).toHaveBeenCalledTimes(1);
    expect(process).toHaveBeenCalledWith(PHOTO.file, 'cinema', FRAME);
    expect(uploads.current().map(({ state, percent }) => [state, percent])).toEqual([
      ['uploading', 50],
      ['waiting', 0],
    ]);
    expect(uploads.unfinishedCount()).toBe(2);
    expect(isLeavingQuestioned()).toBe(true);

    finishFirst(DONE);
    await settle();
    expect(states()).toEqual(['done', 'done']);
    expect(isLeavingQuestioned()).toBe(false);
    const ids = uploadPhoto.mock.calls.map(([, photo]) => photo.id);
    expect(new Set(ids).size).toBe(2);
  });

  it('retries a lost connection with the same ID and files', async () => {
    uploadPhoto.mockResolvedValueOnce(failure('connection'));
    uploadPhoto.mockResolvedValueOnce(failure('connection'));
    uploads.add([PHOTO]);
    await settle(ALL_RETRIES_MS);

    expect(states()).toEqual(['done']);
    expect(uploadPhoto).toHaveBeenCalledTimes(3);
    expect(new Set(uploadPhoto.mock.calls.map(([, photo]) => photo)).size).toBe(1);
    expect(process).toHaveBeenCalledTimes(1);
  });

  it('stops after the last retry until the guest or the connection resumes it', async () => {
    uploadPhoto.mockResolvedValue(failure('connection'));
    uploads.add([PHOTO, PHOTO]);
    await settle(2 * ALL_RETRIES_MS);
    expect(states()).toEqual(['failed', 'failed']);
    expect(uploadPhoto).toHaveBeenCalledTimes(8);

    uploadPhoto.mockResolvedValue(DONE);
    uploads.retry(uploads.current()[0].id);
    await settle();
    expect(states()).toEqual(['done', 'failed']);

    dispatchEvent(new Event('online'));
    await settle();
    expect(states()).toEqual(['done', 'done']);
  });

  it('waits while the phone is offline', async () => {
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    uploads.add([PHOTO]);
    await settle(ALL_RETRIES_MS);
    expect(uploadPhoto).not.toHaveBeenCalled();

    onLine.mockReturnValue(true);
    dispatchEvent(new Event('online'));
    await settle();
    expect(states()).toEqual(['done']);
  });

  it('skips a photo the browser cannot open, and continues with the next', async () => {
    process.mockRejectedValueOnce(new UnreadablePhotoError());
    uploads.add([PHOTO, PHOTO]);
    await settle();
    expect(uploads.current()[0].problem).toBe('photo-unreadable');
    expect(states()).toEqual(['failed', 'done']);

    uploads.retry(uploads.current()[0].id);
    await settle();
    expect(process).toHaveBeenCalledTimes(2);
  });

  it('does not repeat a try the backend refused', async () => {
    uploadPhoto.mockResolvedValue(failure('album-full'));
    uploads.add([PHOTO]);
    await settle(ALL_RETRIES_MS);
    expect(uploadPhoto).toHaveBeenCalledTimes(1);
    expect(uploads.current()[0].problem).toBe('album-full');
  });

  it('keeps each event’s uploads apart, and drops finished ones from the list', async () => {
    uploads.add([PHOTO]);
    event.set({ slug: 'second' });
    expect(uploads.current()).toEqual([]);
    await settle();
    expect(uploadPhoto.mock.calls[0][0]).toBe('first');

    event.set({ slug: 'first' });
    uploads.add([PHOTO]);
    expect(uploads.current()).toHaveLength(1);
  });
});
