import type { FieldChange, HistoryEntry } from './event.service';

/** The corrections that a customer has to hear about. */
const CORRECTIONS = ['request_package_corrected', 'request_addons_corrected'];

/**
 * What a customer was told with a confirmation: the difference that all corrections since the previous
 * confirmation made together. The entries are newest first.
 */
export function confirmedChanges(
  confirmation: HistoryEntry,
  entries: readonly HistoryEntry[],
): FieldChange[] {
  const earlier = entries.slice(entries.indexOf(confirmation) + 1);
  const previous = earlier.findIndex((entry) => entry.customerInformed);
  const corrections = earlier
    .slice(0, previous === -1 ? undefined : previous)
    .filter((entry) => CORRECTIONS.includes(entry.action));

  const combined = new Map<string, FieldChange>();
  for (const { changes } of corrections.reverse()) {
    for (const change of changes) {
      const first = combined.get(change.field) ?? change;
      combined.set(change.field, { ...change, before: first.before });
    }
  }
  return [...combined.values()].filter(({ before, after }) => before !== after);
}
