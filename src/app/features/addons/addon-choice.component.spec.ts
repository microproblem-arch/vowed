import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AddonChoiceComponent } from './addon-choice.component';
import type { AddonOption } from './addon.service';
import type { AddonQuantities } from './addon-validation';

const booth = { id: 'g1', name: 'Ice cream booth', description: 'At your venue' };
const option = (id: string, name: string, changes: Partial<AddonOption> = {}): AddonOption => ({
  id,
  name,
  description: '',
  unitPriceSen: 30000,
  maxQuantity: 1,
  group: booth,
  lineName: `Ice cream booth: ${name}`,
  ...changes,
});
const loose = { group: null, lineName: '' };

@Component({
  imports: [AddonChoiceComponent],
  template: '<app-addon-choice [addons]="addons" [(quantities)]="quantities" />',
})
class HostComponent {
  readonly addons = [
    option('a50', '50 servings'),
    option('a100', '100 servings'),
    option('sign', 'Acrylic sign', loose),
    option('cards', 'Extra printed card', { ...loose, maxQuantity: 500, unitPriceSen: 300 }),
  ];
  readonly quantities = signal<AddonQuantities>({});
}

describe('AddonChoiceComponent', () => {
  async function open(chosen: AddonQuantities = {}) {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.quantities.set(chosen);
    await fixture.whenStable();
    const view = fixture.nativeElement as HTMLElement;
    const radios = () => [...view.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    return {
      view,
      radios,
      checked: () =>
        radios()
          .filter((radio) => radio.checked)
          .map((radio) => radio.closest('label')!.querySelector('b')!.textContent),
      chosen: () => fixture.componentInstance.quantities(),
      async pick(name: string) {
        const label = [...view.querySelectorAll('label')].find(
          (item) => item.querySelector('b')?.textContent === name,
        )!;
        label.querySelector('input')!.click();
        await fixture.whenStable();
      },
    };
  }

  it('shows a service once, with its options and None', async () => {
    const page = await open();
    expect(page.view.querySelectorAll('fieldset')).toHaveLength(1);
    expect(page.view.querySelector('legend')?.textContent).toContain('Ice cream booth');
    expect(page.radios()).toHaveLength(3);
    expect(new Set(page.radios().map((radio) => radio.name)).size).toBe(1);
    expect(page.checked()).toEqual(['None']);
  });

  it('keeps one option of a service, or none', async () => {
    const page = await open({ sign: 1 });
    await page.pick('50 servings');
    await page.pick('100 servings');
    expect(page.checked()).toEqual(['100 servings']);
    expect(page.chosen()).toEqual({ sign: 1, a50: 0, a100: 1 });
    await page.pick('None');
    expect(page.checked()).toEqual(['None']);
    expect(page.chosen()).toEqual({ sign: 1, a50: 0, a100: 0 });
  });

  it('keeps a tick box and a quantity for add-ons that are sold on their own', async () => {
    const page = await open();
    await page.pick('Acrylic sign');
    expect(page.chosen()).toEqual({ sign: 1 });
    expect(page.view.querySelectorAll('input[type="checkbox"]')).toHaveLength(1);
    expect(page.view.querySelector('input[name="quantity-cards"]')).not.toBeNull();
  });
});
