import type { AddonOption } from './addon.service';

/** One place in a list of add-ons: a service with its options, or an add-on that is sold on its own. */
export type AddonEntry =
  | { id: string; group: NonNullable<AddonOption['group']>; options: AddonOption[] }
  | { id: string; group: null; addon: AddonOption };

/** Keeps the given order. A service takes the place of its first option. */
export function addonEntries(addons: readonly AddonOption[]): AddonEntry[] {
  const entries: AddonEntry[] = [];
  for (const addon of addons) {
    const { group } = addon;
    const service = entries.find((entry) => entry.group && entry.id === group?.id);
    if (service?.group) {
      service.options.push(addon);
    } else if (group) {
      entries.push({ id: group.id, group, options: [addon] });
    } else {
      entries.push({ id: addon.id, group: null, addon });
    }
  }
  return entries;
}
