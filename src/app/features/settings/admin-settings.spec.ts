import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AdminSettingsComponent } from './admin-settings.component';
import { SettingsService } from './settings.service';

describe('Admin settings', () => {
  const service = {
    getWhatsappNumber: vi.fn<SettingsService['getWhatsappNumber']>(),
    saveWhatsappNumber: vi.fn<SettingsService['saveWhatsappNumber']>(),
    isPublishingEnabled: vi.fn<SettingsService['isPublishingEnabled']>(),
    savePublishingEnabled: vi.fn<SettingsService['savePublishingEnabled']>(),
  };

  beforeEach(() => {
    service.getWhatsappNumber.mockReset().mockResolvedValue({ ok: true, value: '60123456789' });
    service.saveWhatsappNumber.mockReset().mockResolvedValue({ ok: true, value: undefined });
    service.isPublishingEnabled.mockReset().mockResolvedValue({ ok: true, value: false });
    service.savePublishingEnabled.mockReset().mockResolvedValue({ ok: true, value: undefined });
    TestBed.configureTestingModule({
      providers: [{ provide: SettingsService, useValue: service }],
    });
  });

  async function open() {
    const fixture = TestBed.createComponent(AdminSettingsComponent);
    await fixture.whenStable();
    const view = fixture.nativeElement as HTMLElement;
    return {
      text: () => view.textContent ?? '',
      field: () => view.querySelector<HTMLInputElement>('[name="whatsappNumber"]'),
      async click(label: string) {
        const buttons = [...view.querySelectorAll('button')];
        buttons.find((button) => button.textContent?.trim() === label)!.click();
        await fixture.whenStable();
      },
      async save(value: string) {
        this.field()!.value = value;
        this.field()!.dispatchEvent(new Event('input'));
        view.querySelector<HTMLButtonElement>('[type="submit"]')!.click();
        await fixture.whenStable();
      },
    };
  }

  it('shows the number and saves a new one with its country code', async () => {
    const page = await open();
    expect(page.field()?.value).toBe('+60123456789');
    await page.save('019-876 5432');
    expect(service.saveWhatsappNumber).toHaveBeenCalledExactlyOnceWith('60198765432');
    expect(page.text()).toContain('WhatsApp number saved.');
  });

  it('refuses text that is not a phone number, and explains a failure', async () => {
    const page = await open();
    await page.save('call me');
    expect(page.text()).toContain('Enter a valid phone number.');
    expect(service.saveWhatsappNumber).not.toHaveBeenCalled();
    service.saveWhatsappNumber.mockResolvedValue({ ok: false, error: 'unavailable' });
    await page.save('0198765432');
    expect(page.text()).toContain('unavailable right now');
    expect(page.text()).not.toContain('number saved');
  });

  it('turns publishing on and pauses it again', async () => {
    const page = await open();
    expect(page.text()).toContain('Paused.');
    await page.click('Turn publishing on');
    expect(service.savePublishingEnabled).toHaveBeenLastCalledWith(true);
    expect(page.text()).toContain('Publishing is on.');
    await page.click('Pause publishing');
    expect(service.savePublishingEnabled).toHaveBeenLastCalledWith(false);
    expect(page.text()).toContain('Publishing is paused.');
    expect(service.saveWhatsappNumber).not.toHaveBeenCalled();
  });

  it('keeps showing the stored state when changing publishing fails', async () => {
    service.savePublishingEnabled.mockResolvedValue({ ok: false, error: 'forbidden' });
    const page = await open();
    await page.click('Turn publishing on');
    expect(page.text()).toContain('does not have administrator access');
    expect(page.text()).toContain('Paused.');
  });

  it.each(['getWhatsappNumber', 'isPublishingEnabled'] as const)(
    'never shows a guess when %s fails',
    async (method) => {
      service[method].mockResolvedValue({ ok: false, error: 'unavailable' });
      const page = await open();
      expect(page.field()).toBeNull();
      expect(page.text()).not.toContain('Invitation publishing');
      expect(page.text()).toContain('Try again');
    },
  );
});
