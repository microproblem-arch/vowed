/** A SAMPLE booking reference. In the real app the database creates it. */
export function demoReference(position: number): string {
  return `VWD-2026-${String(position).padStart(6, '0')}`;
}
