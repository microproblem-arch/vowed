import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AdminSettingsComponent } from './admin-settings.component';
import { SettingsService } from './settings.service';

describe('Admin settings', () => {
  const service = {
    getWhatsappNumber: vi.fn<SettingsService['getWhatsappNumber']>(),
    saveWhatsappNumber: vi.fn<SettingsService['saveWhatsappNumber']>(),
  };

  beforeEach(() => {
    service.getWhatsappNumber.mockReset().mockResolvedValue({ ok: true, value: '60123456789' });
    service.saveWhatsappNumber.mockReset().mockResolvedValue({ ok: true, value: undefined });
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

  it('never shows an empty field when loading failed', async () => {
    service.getWhatsappNumber.mockResolvedValue({ ok: false, error: 'unavailable' });
    const page = await open();
    expect(page.field()).toBeNull();
    expect(page.text()).toContain('Try again');
  });
});
