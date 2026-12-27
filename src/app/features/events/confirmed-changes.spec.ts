import { confirmedChanges } from './confirmed-changes';
import type { FieldChange, HistoryEntry } from './event.service';

const entry = (
  id: number,
  action: string,
  changes: FieldChange[] = [],
  customerInformed = false,
): HistoryEntry => ({
  id,
  action,
  changes,
  customerInformed,
  actorName: 'Aina',
  reason: null,
  createdAt: '2026-12-22T08:00:00Z',
});
const addons = (before: string, after: string) => ({ field: 'addons', before, after });
const total = (before: number, after: number) => ({ field: 'total_sen', before, after });

describe('confirmedChanges', () => {
  it('combines the corrections since the last confirmation', () => {
    // Newest first, as the database returns them.
    const entries = [
      entry(6, 'event_booked', [], true),
      entry(5, 'request_addons_corrected', [addons('C', 'D')]),
      entry(4, 'request_reapproved', [total(100, 300)], true),
      entry(3, 'request_addons_corrected', [addons('B', 'C'), total(200, 300)]),
      entry(2, 'request_corrected', [{ field: 'venue_name', before: 'X', after: 'Y' }]),
      entry(1, 'request_addons_corrected', [addons('A', 'B'), total(100, 200)]),
    ];
    expect(confirmedChanges(entries[2], entries)).toEqual([addons('A', 'C'), total(100, 300)]);
    expect(confirmedChanges(entries[0], entries)).toEqual([addons('C', 'D')]);
  });

  it('leaves out what is back to what it was', () => {
    const entries = [
      entry(3, 'request_reapproved', [], true),
      entry(2, 'request_addons_corrected', [addons('B', 'A'), total(200, 100)]),
      entry(1, 'request_addons_corrected', [addons('A', 'B'), total(100, 200)]),
    ];
    expect(confirmedChanges(entries[0], entries)).toEqual([]);
  });
});
