import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { Language, LanguageService } from '../../../core/i18n/language.service';
import { GUEST_API } from '../guest-api';
import { GuestSessionService } from '../guest-session.service';
import { PhotoUploadService } from '../photo-upload.service';
import { SampleGuestApi } from '../sample-guest-api.service';
import { GuestGalleryComponent } from './guest-gallery.component';

describe('GuestGalleryComponent', () => {
  const uploads = { add: vi.fn() };
  let fixture: ComponentFixture<GuestGalleryComponent>;

  beforeEach(async () => {
    uploads.add.mockReset();
    localStorage.clear();
    // jsdom has no object URLs.
    let lastUrl = 0;
    URL.createObjectURL = vi.fn(() => `blob:fixture-${++lastUrl}`);
    URL.revokeObjectURL = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: GUEST_API, useExisting: SampleGuestApi },
        { provide: PhotoUploadService, useValue: uploads },
      ],
    });
    await TestBed.inject(GuestSessionService).open('najwa-farhan');
    fixture = TestBed.createComponent(GuestGalleryComponent);
  });

  const pageText = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const notice = () =>
    (fixture.nativeElement as HTMLElement).querySelector('.notice')?.textContent?.trim();

  /** Chooses photos in the phone's own picker. */
  const choose = (count: number) => {
    const input = (fixture.nativeElement as HTMLElement).querySelector('input')!;
    const files = Array.from(
      { length: count },
      (_, index) => new File(['x'], `${index}.jpg`, { type: 'image/jpeg' }),
    );
    Object.defineProperty(input, 'files', { value: files, configurable: true });
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  };

  const useLanguage = (language: Language) => {
    TestBed.inject(LanguageService).choose(language);
    fixture.detectChanges();
  };

  it.each([
    [
      'en',
      '30 of 75 photos added, 45 not added. Upload these first, then select the remaining photos.',
    ],
    [
      'ms',
      '30 daripada 75 gambar ditambah, 45 tidak ditambah. Muat naik gambar ini dahulu, kemudian pilih gambar yang selebihnya.',
    ],
  ] as const)('says how many photos were left out (%s)', (language, message) => {
    useLanguage(language);
    choose(75);
    expect(notice()).toBe(message);
  });

  it('says nothing when every photo was added', () => {
    useLanguage('en');
    choose(30);
    expect(notice()).toBeUndefined();
    expect(pageText()).toContain('30 selected');
  });

  it('sends gallery photos unchanged, without a style or frame', () => {
    choose(1);
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.foot button')!.click();
    expect(uploads.add.mock.lastCall?.[0]).toEqual([
      { file: expect.any(File), source: 'gallery', filter: 'original' },
    ]);
  });

  it('accepts the remaining photos as further batches', () => {
    for (const [chosen, sent, hasNotice] of [
      [75, 30, true],
      [45, 30, true],
      [15, 15, false],
    ] as const) {
      choose(chosen);
      expect(notice() !== undefined).toBe(hasNotice);
      (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.foot button')!.click();
      expect(uploads.add.mock.lastCall?.[0]).toHaveLength(sent);

      // The guest comes back to the page for the next batch.
      fixture.destroy();
      fixture = TestBed.createComponent(GuestGalleryComponent);
      fixture.detectChanges();
      expect(notice()).toBeUndefined();
    }
  });
});
